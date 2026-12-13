"""수집 CLI.

    python -m backend.collector                 전국 주거용 공고 전체 (상가·토지·가정어린이집 제외)
    python -m backend.collector --limit 1       공고 1건만 (0-3 수직 관통 검증용)
    python -m backend.collector --dry-run       DB·Storage 쓰기 없이 조회만
    python -m backend.collector --status-only   공고 메타(상태·마감일)만 갱신하고 첨부는 건드리지 않는다
"""

from __future__ import annotations

import argparse
import datetime
import sys

from backend.collector import attachments, ingest, lh_api, repository, storage


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="backend.collector", description="LH 공고 수집기")
    parser.add_argument("--days", type=int, default=90, help="조회 기간 (일)")
    parser.add_argument("--limit", type=int, default=0, help="처리할 공고 수 (0이면 전체)")
    parser.add_argument("--dry-run", action="store_true", help="DB·Storage에 쓰지 않는다")
    parser.add_argument("--run-type", default="manual", choices=["manual", "scheduled"])
    parser.add_argument("--status-only", action="store_true", help="공고 메타만 갱신한다 (첨부 수집 없음)")
    return parser.parse_args(argv)


def collect(*, days: int, limit: int, dry_run: bool, run_type: str, status_only: bool = False) -> int:
    """공고를 수집한다. 실패한 공고 수를 반환한다."""
    date_from = lh_api.default_date_from(days)
    print(f"[1] LH API 조회: {date_from} ~ 현재")

    all_notices = lh_api.fetch_notices(date_from)
    targets = lh_api.filter_residential(all_notices)
    print(f"    전체 {len(all_notices)}건 → 주거용 {len(targets)}건")

    if limit:
        targets = targets[:limit]
        print(f"    --limit {limit} 적용")

    if dry_run:
        for n in targets:
            print(f"    - [{n['PAN_ID']}] ({n.get('CNP_CD_NM')}/{n.get('AIS_TP_CD_NM')}) {n.get('PAN_NM')}")
        print("[dry-run] DB·Storage 쓰기 생략")
        return 0

    run_id = repository.start_run(run_type)
    storage.ensure_bucket()

    errors: list[dict] = []
    counters = {
        "notices_found": len(targets),
        "files_downloaded": 0,
        "files_parsed": 0,
        "units_created": 0,
    }

    for notice in targets:
        pan_id = notice["PAN_ID"]
        print(f"\n[2] {notice.get('PAN_NM')} ({pan_id})")
        try:
            if status_only:
                repository.upsert_notice(notice)
            else:
                _collect_one(notice, counters)
        except Exception as exc:
            print(f"    실패: {exc}")
            errors.append({"stage": "collect", "notice_id": pan_id, "message": str(exc)})

    # 조회 기간 밖으로 밀려난 공고는 목록에 없어 '공고중'으로 남는다. 마감일이 지난 것만 닫는다.
    # --limit으로 일부만 본 실행에서는 목록이 온전하지 않으므로 건너뛴다.
    if not limit:
        try:
            seen = {n["PAN_ID"] for n in all_notices}
            closed = repository.close_expired_missing(seen, datetime.date.today())
            print(f"\n[3] 목록에 없고 마감일이 지난 공고 {closed}건을 접수마감으로 변경")
        except Exception as exc:
            print(f"    마감 처리 실패: {exc}")
            errors.append({"stage": "close_expired", "notice_id": None, "message": str(exc)})

    status = "완료" if not errors else ("실패" if len(errors) == len(targets) else "부분실패")
    summary = (
        f"공고 {len(targets)}건, 첨부 {counters['files_downloaded']}건, "
        f"주택 {counters['units_created']}건, 실패 {len(errors)}건"
    )
    repository.finish_run(run_id, status=status, summary=summary, errors=errors, **counters)

    print(f"\n[결과] {status} — {summary}")
    return len(errors)


def _collect_one(notice: dict, counters: dict[str, int]) -> None:
    """공고 1건의 메타와 공급주택목록 첨부를 저장한다."""
    notice_id = repository.upsert_notice(notice)

    # 매입임대 말고는 호별 목록 양식을 검증하지 않았다. 공고 메타만 남기고 목록·원문 링크로 보여준다.
    if not lh_api.has_unit_list(notice):
        return

    dtl_url = notice.get("DTL_URL")
    if not dtl_url:
        raise ValueError("상세 URL 없음")

    html = attachments.fetch_html(dtl_url)
    files = attachments.extract_supply_list_files(html)

    if not files:
        # 공동생활가정처럼 주택목록이 없는 공고가 정상적으로 존재한다.
        # 추출 로직이 깨진 것인지 구분하려면 실제 첨부 구성을 봐야 한다.
        found = [f.filename for f in attachments.list_all_attachments(html)]
        print(f"    공급주택목록 없음 (첨부 {len(found)}건: {', '.join(found[:5])})")
        return

    all_parsed = True
    for att in files:
        existing = repository.get_notice_file(notice_id, att.file_id)
        result = attachments.download_attachment(att.file_id)

        if not result.is_xlsx:
            raise ValueError(f"xlsx가 아님: {att.filename} ({result.content_type})")

        unchanged = bool(existing) and existing.get("file_hash") == result.sha256
        if unchanged and existing.get("parse_status") == "파싱완료":
            print(f"    변경 없음, 건너뜀: {att.filename}")
            continue

        if unchanged:
            # 내용은 같은데 파싱만 남았다. 다시 올릴 필요 없이 파싱만 한다.
            print(f"    변경 없음, 파싱만 재시도: {att.filename}")
            all_parsed &= _parse_one(
                result.content,
                notice_id=notice_id,
                file_row_id=existing["id"],
                counters=counters,
            )
            continue

        path = storage.build_storage_path(notice["PAN_ID"], att.file_id, att.filename)
        storage.upload_attachment(path, result.content)
        file_row_id = repository.upsert_notice_file(
            notice_id=notice_id,
            file_id=att.file_id,
            filename=att.filename,
            file_type="공급주택목록",
            file_hash=result.sha256,
            file_size=result.size,
            storage_path=path,
        )
        counters["files_downloaded"] += 1
        print(f"    저장: {att.filename} ({result.size:,} bytes) → {path}")

        all_parsed &= _parse_one(
            result.content, notice_id=notice_id, file_row_id=file_row_id, counters=counters
        )

    # 새 파일을 전부 읽은 뒤에만 옛 파일을 내린다. 정정본 파싱이 실패하면 마지막 정상 데이터를 둔다.
    if all_parsed:
        retired = repository.retire_stale_files(notice_id, {att.file_id for att in files})
        if retired:
            print(f"    첨부 목록에서 빠진 파일 {retired}건의 주택을 내렸다")


def _parse_one(content: bytes, *, notice_id: int, file_row_id: int, counters: dict[str, int]) -> bool:
    """첨부 1건을 파싱해 주택·임대조건에 반영하고 성공 여부를 반환한다.

    파싱에 실패해도 첨부 수집 자체는 성공으로 남긴다. 실패 사유는
    notice_files에 적어 두고 admin에서 재시도한다.
    """
    try:
        parsed = ingest.ingest_xlsx(content, notice_id=notice_id, file_id=file_row_id)
    except ingest.ReviewRequired as exc:
        repository.mark_file_parsed(file_row_id, status="검토필요", error=str(exc))
        print(f"    검토필요: {exc}")
        return False
    except Exception as exc:
        repository.mark_file_parsed(file_row_id, status="파싱실패", error=str(exc))
        print(f"    파싱실패: {exc}")
        return False

    repository.mark_file_parsed(file_row_id, status="파싱완료")
    counters["files_parsed"] += 1
    counters["units_created"] += parsed.units
    print(f"    파싱: 주택 {parsed.units}건, 임대조건 {parsed.options}건 ({parsed.price_sets}조합)")
    return True


def main() -> int:
    args = parse_args()
    return 1 if collect(
        days=args.days,
        limit=args.limit,
        dry_run=args.dry_run,
        run_type=args.run_type,
        status_only=args.status_only,
    ) else 0


if __name__ == "__main__":
    sys.exit(main())

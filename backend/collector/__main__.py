"""수집 CLI.

    python -m backend.collector                 서울+매입임대 전체
    python -m backend.collector --limit 1       공고 1건만 (0-3 수직 관통 검증용)
    python -m backend.collector --dry-run       DB·Storage 쓰기 없이 조회만
"""

from __future__ import annotations

import argparse
import sys

from backend.collector import attachments, lh_api, repository, storage


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="backend.collector", description="LH 공고 수집기")
    parser.add_argument("--days", type=int, default=90, help="조회 기간 (일)")
    parser.add_argument("--limit", type=int, default=0, help="처리할 공고 수 (0이면 전체)")
    parser.add_argument("--dry-run", action="store_true", help="DB·Storage에 쓰지 않는다")
    parser.add_argument("--run-type", default="manual", choices=["manual", "scheduled"])
    return parser.parse_args(argv)


def collect(*, days: int, limit: int, dry_run: bool, run_type: str) -> int:
    """공고를 수집한다. 실패한 공고 수를 반환한다."""
    date_from = lh_api.default_date_from(days)
    print(f"[1] LH API 조회: {date_from} ~ 현재")

    all_notices = lh_api.fetch_notices(date_from)
    targets = lh_api.filter_seoul_maeipimdae(all_notices)
    print(f"    전체 {len(all_notices)}건 → 서울+매입임대 {len(targets)}건")

    if limit:
        targets = targets[:limit]
        print(f"    --limit {limit} 적용")

    if dry_run:
        for n in targets:
            print(f"    - [{n['PAN_ID']}] {n.get('PAN_NM')}")
        print("[dry-run] DB·Storage 쓰기 생략")
        return 0

    run_id = repository.start_run(run_type)
    storage.ensure_bucket()

    errors: list[dict] = []
    counters = {"notices_found": len(targets), "files_downloaded": 0}

    for notice in targets:
        pan_id = notice["PAN_ID"]
        print(f"\n[2] {notice.get('PAN_NM')} ({pan_id})")
        try:
            _collect_one(notice, counters)
        except Exception as exc:
            print(f"    실패: {exc}")
            errors.append({"stage": "collect", "notice_id": pan_id, "message": str(exc)})

    status = "완료" if not errors else ("실패" if len(errors) == len(targets) else "부분실패")
    summary = f"공고 {len(targets)}건, 첨부 {counters['files_downloaded']}건, 실패 {len(errors)}건"
    repository.finish_run(run_id, status=status, summary=summary, errors=errors, **counters)

    print(f"\n[결과] {status} — {summary}")
    return len(errors)


def _collect_one(notice: dict, counters: dict[str, int]) -> None:
    """공고 1건의 메타와 공급주택목록 첨부를 저장한다."""
    notice_id = repository.upsert_notice(notice)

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

    for att in files:
        existing = repository.get_notice_file(notice_id, att.file_id)
        result = attachments.download_attachment(att.file_id)

        if not result.is_xlsx:
            raise ValueError(f"xlsx가 아님: {att.filename} ({result.content_type})")

        if existing and existing.get("file_hash") == result.sha256:
            print(f"    변경 없음, 건너뜀: {att.filename}")
            continue

        path = storage.build_storage_path(notice["PAN_ID"], att.file_id, att.filename)
        storage.upload_attachment(path, result.content)
        repository.upsert_notice_file(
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


def main() -> int:
    args = parse_args()
    return 1 if collect(
        days=args.days, limit=args.limit, dry_run=args.dry_run, run_type=args.run_type
    ) else 0


if __name__ == "__main__":
    sys.exit(main())

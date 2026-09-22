"""수집 결과를 DB에 반영한다.

모든 쓰기는 upsert라서 같은 수집을 재실행해도 행이 늘지 않는다
(notices.pan_id unique, notice_files(notice_id, file_id) unique).
"""

from __future__ import annotations

from datetime import datetime, timezone

from backend.database import get_supabase_admin


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def upsert_notice(notice: dict) -> int:
    """LH API 공고 1건을 notices에 반영하고 id를 반환한다."""
    row = {
        "pan_id": notice["PAN_ID"],
        "name": notice.get("PAN_NM", ""),
        "region": notice.get("CNP_CD_NM"),
        "notice_type": notice.get("AIS_TP_CD_NM"),
        "parent_type": notice.get("UPP_AIS_TP_NM"),
        "start_date": notice.get("PAN_NT_ST_DT"),
        "end_date": notice.get("CLSG_DT"),
        # PAN_SS는 '공고중' 등 LH 표기를 그대로 쓴다. 임의 매핑하면 원본 의미가 흐려진다.
        "status": notice.get("PAN_SS") or "확인필요",
        "dtl_url": notice.get("DTL_URL"),
        "dtl_url_mob": notice.get("DTL_URL_MOB"),
        "raw_data": notice,
    }
    result = (
        get_supabase_admin()
        .table("notices")
        .upsert(row, on_conflict="pan_id")
        .execute()
    )
    return result.data[0]["id"]


def get_notice_file(notice_id: int, file_id: str) -> dict | None:
    """이미 수집한 첨부파일 행을 가져온다. 해시 비교로 재처리를 건너뛸 때 쓴다."""
    result = (
        get_supabase_admin()
        .table("notice_files")
        .select("*")
        .eq("notice_id", notice_id)
        .eq("file_id", file_id)
        .limit(1)
        .execute()
    )
    return result.data[0] if result.data else None


def upsert_notice_file(
    *,
    notice_id: int,
    file_id: str,
    filename: str,
    file_type: str,
    file_hash: str,
    file_size: int,
    storage_path: str,
) -> int:
    """첨부파일 메타를 notice_files에 반영하고 id를 반환한다."""
    row = {
        "notice_id": notice_id,
        "file_id": file_id,
        "filename": filename,
        "file_type": file_type,
        "file_hash": file_hash,
        "file_size": file_size,
        "storage_path": storage_path,
        "downloaded_at": _now(),
    }
    result = (
        get_supabase_admin()
        .table("notice_files")
        .upsert(row, on_conflict="notice_id,file_id")
        .execute()
    )
    return result.data[0]["id"]


def start_run(run_type: str) -> int:
    """수집 실행 이력을 열고 id를 반환한다."""
    result = (
        get_supabase_admin()
        .table("collection_runs")
        .insert({"run_type": run_type, "status": "진행중"})
        .execute()
    )
    return result.data[0]["id"]


def finish_run(run_id: int, *, status: str, summary: str, errors: list[dict], **counters: int) -> None:
    """수집 실행 이력을 닫는다."""
    get_supabase_admin().table("collection_runs").update(
        {
            "status": status,
            "finished_at": _now(),
            "summary": summary,
            "errors": errors,
            **counters,
        }
    ).eq("id", run_id).execute()

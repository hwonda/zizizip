"""수집 결과를 DB에 반영한다.

모든 쓰기는 upsert라서 같은 수집을 재실행해도 행이 늘지 않는다
(notices.pan_id unique, notice_files(notice_id, file_id) unique).
"""

from __future__ import annotations

from datetime import date, datetime, timezone

from backend.collector.mapper import HousingUnit
from backend.database import get_supabase_admin

#: PostgREST가 한 번에 돌려주는 행 수 상한.
_PAGE = 1000
#: 정정 공고로 첨부 목록에서 빠진 파일의 parse_status.
FILE_RETIRED = "대체됨"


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


#: LH가 접수 끝난 공고에 쓰는 상태 표기.
STATUS_CLOSED = "접수마감"


def is_past(end_date: str | None, today: date) -> bool:
    """마감일('2026.09.30')이 오늘보다 앞인지. 날짜를 못 읽으면 지났다고 보지 않는다."""
    if not end_date:
        return False
    try:
        return datetime.strptime(end_date.strip(), "%Y.%m.%d").date() < today
    except ValueError:
        return False


def close_expired_missing(seen_pan_ids: set[str], today: date) -> int:
    """이번 조회 목록에 없고 마감일도 지난 공고를 접수마감으로 바꾼다. 바꾼 건수를 반환한다.

    조회 기간보다 오래된 공고는 목록에 나오지 않아 마지막으로 본 상태('공고중')로 남는다.
    목록에 없다는 것만으로는 마감이라 단정하지 않고, 마감일이 지난 것만 닫는다.
    """
    rows = _select_all(
        "notices",
        "id,pan_id,end_date,status",
        apply=lambda q: q.neq("status", STATUS_CLOSED),
    )
    stale = [
        row["id"]
        for row in rows
        if row["pan_id"] not in seen_pan_ids and is_past(row["end_date"], today)
    ]
    for start in range(0, len(stale), 100):
        (
            get_supabase_admin()
            .table("notices")
            .update({"status": STATUS_CLOSED, "updated_at": _now()})
            .in_("id", stale[start:start + 100])
            .execute()
        )
    return len(stale)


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


def replace_housing_units(
    *,
    notice_id: int,
    file_id: int,
    units: list[HousingUnit],
) -> tuple[int, int]:
    """파일 1건에서 읽은 주택을 통째로 갈아끼우고 (주택 수, 임대조건 수)를 반환한다.

    정정 공고로 행이 줄어드는 경우가 있어 병합하지 않고 지우고 다시 넣는다.
    지우기와 넣기가 나뉘면 중간 실패에 기존 데이터를 잃으므로 DB 함수 하나로 처리한다
    (backend/sql/002_replace_housing_units.sql). 실패하면 기존 데이터가 그대로 남는다.

    Args:
        notice_id: notices.id
        file_id: notice_files.id (housing_units.source_file_id)
    """
    payload = [
        {
            **unit.fields,
            "source_row": unit.source_row,
            "options": [
                {
                    "eligibility_group": option.eligibility_group,
                    "eligibility_label_raw": option.eligibility_label_raw,
                    "option_type": option.option_type,
                    "deposit": option.deposit,
                    "monthly_rent": option.monthly_rent,
                }
                for option in unit.options
            ],
        }
        for unit in units
    ]
    result = (
        get_supabase_admin()
        .rpc(
            "replace_housing_units",
            {"p_notice_id": notice_id, "p_file_id": file_id, "p_units": payload},
        )
        .execute()
    )
    return result.data["units"], result.data["options"]


def retire_stale_files(notice_id: int, current_file_ids: set[str]) -> int:
    """첨부 목록에서 빠진 파일의 주택을 지우고 지운 파일 수를 반환한다.

    정정 공고는 새 fileId로 올라오기도 한다. 파일 단위로만 교체하면 옛 파일의 주택이
    새 파일의 주택과 함께 남아 중복된다. 파일 행은 이력으로 남기고 상태만 바꾼다.
    """
    client = get_supabase_admin()
    rows = (
        client.table("notice_files")
        .select("id,file_id")
        .eq("notice_id", notice_id)
        .neq("parse_status", FILE_RETIRED)
        .execute()
        .data
    )
    stale = [row["id"] for row in rows if row["file_id"] not in current_file_ids]
    for file_row_id in stale:
        client.table("housing_units").delete().eq("source_file_id", file_row_id).execute()
        mark_file_parsed(file_row_id, status=FILE_RETIRED)
    return len(stale)


def mark_file_parsed(file_id: int, *, status: str, error: str | None = None) -> None:
    """첨부파일의 파싱 상태를 남긴다. 실패해도 기존 주택 데이터는 건드리지 않는다."""
    get_supabase_admin().table("notice_files").update(
        {"parse_status": status, "parse_error": error, "parsed_at": _now()}
    ).eq("id", file_id).execute()


def _select_all(table: str, columns: str, *, apply=lambda q: q) -> list[dict]:
    """PostgREST 기본 상한이 1000행이라 페이지로 나눠 받는다."""
    rows: list[dict] = []
    start = 0
    while True:
        page = apply(
            get_supabase_admin().table(table).select(columns)
        ).range(start, start + _PAGE - 1).execute().data
        rows.extend(page)
        if len(page) < _PAGE:
            return rows
        start += _PAGE


def pending_addresses() -> list[str]:
    """좌표가 아직 없는 주택의 고유 주소. 같은 건물의 여러 호실이 하나로 접힌다."""
    rows = _select_all(
        "housing_units",
        "address_raw",
        apply=lambda q: q.eq("geocode_status", "미처리").not_.is_("address_raw", "null"),
    )
    return sorted({row["address_raw"] for row in rows})


def get_geocode_cache(addresses: list[str]) -> dict[str, dict]:
    """이미 지오코딩한 주소를 가져온다. VWorld 호출을 아끼는 지점이다.

    주소로 좁혀 조회하지 않고 캐시를 통째로 읽는다. 한글 주소는 URL 인코딩되면
    글자당 9바이트라 in_ 필터에 수십 건만 넣어도 URL 길이 제한에 걸린다.
    """
    wanted = set(addresses)
    rows = _select_all("geocode_cache", "address_raw,address_refined,lat,lon,status")
    return {row["address_raw"]: row for row in rows if row["address_raw"] in wanted}


def save_geocode(result) -> None:
    """지오코딩 결과를 캐시에 남긴다. 실패도 남겨야 같은 주소를 또 부르지 않는다."""
    get_supabase_admin().table("geocode_cache").upsert(
        {
            "address_raw": result.address_raw,
            "address_refined": result.address_refined,
            "lat": result.lat,
            "lon": result.lon,
            "status": result.status,
            "error_message": result.error_message,
            "updated_at": _now(),
        },
        on_conflict="address_raw",
    ).execute()


def requeue_failed_geocodes() -> int:
    """좌표를 찾지 못한 주택을 다시 미처리로 돌리고 그 수를 반환한다."""
    result = (
        get_supabase_admin()
        .table("housing_units")
        .update({"geocode_status": "미처리"})
        .eq("geocode_status", "실패")
        .execute()
    )
    return len(result.data)


def apply_coords(coords: dict[str, tuple[float | None, float | None, str]]) -> int:
    """주소별 좌표를 housing_units에 반영하고 갱신된 주택 수를 반환한다."""
    client = get_supabase_admin()
    updated = 0
    for address, (lat, lon, status) in coords.items():
        result = (
            client.table("housing_units")
            .update({"lat": lat, "lon": lon, "geocode_status": status})
            .eq("address_raw", address)
            .eq("geocode_status", "미처리")
            .execute()
        )
        updated += len(result.data)
    return updated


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

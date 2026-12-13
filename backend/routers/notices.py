"""공고 조회 API.

읽기 전용이라 anon 키를 쓴다. RLS가 공고·주택·임대조건에만 select를 열어
두었으므로 geocode_cache나 collection_runs는 이 경로로 새어나가지 않는다.
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from backend.database import get_supabase
from backend.notice_targets import derive_targets
from backend.schemas import (
    HousingDetailResponse,
    HousingUnitResponse,
    NoticeDetailResponse,
    NoticeListResponse,
    NoticeResponse,
    RentalOptionResponse,
)

router = APIRouter(prefix="/notices", tags=["notices"])

_NOTICE_COLUMNS = (
    "id,pan_id,name,region,notice_type,parent_type,start_date,end_date,status,dtl_url"
)
#: LH가 접수가 끝난 공고에 붙이는 상태 (PAN_SS).
CLOSED_STATUS = "접수마감"
_UNIT_COLUMNS = (
    "id,notice_id,address,address_raw,building,unit_number,housing_group,"
    "exclusive_area,living_area,total_area,rooms,floor,elevator,housing_type,"
    "lat,lon,supply_type,gender_usage"
)
_OPTION_COLUMNS = (
    "id,housing_unit_id,eligibility_group,eligibility_label_raw,option_type,deposit,monthly_rent"
)


def _to_notice(row: dict, unit_count: int = 0) -> NoticeResponse:
    return NoticeResponse(
        pan_id=row["pan_id"],
        name=row["name"],
        region=row.get("region"),
        start_date=row.get("start_date"),
        end_date=row.get("end_date"),
        status=row.get("status"),
        notice_type=row.get("notice_type"),
        parent_type=row.get("parent_type"),
        dtl_url=row.get("dtl_url"),
        unit_count=unit_count,
        # 저장하지 않고 읽을 때 계산한다. 규칙을 고쳐도 다시 수집할 필요가 없다.
        targets=derive_targets(row["name"]),
    )


@router.get("", response_model=NoticeListResponse)
async def list_notices(
    region: str | None = Query(None, description="지역 필터 (notices.region 정확히 일치)"),
    status: str | None = Query(None, description="공고 상태 필터 (공고중, 접수마감 등)"),
    notice_type: str | None = Query(None, description="공고 유형 필터 (매입임대, 국민임대 등)"),
    open_only: bool = Query(False, description="접수마감 공고를 뺀다"),
    has_units: bool = Query(False, description="주택이 파싱된 공고만"),
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=100),
) -> NoticeListResponse:
    """공고 목록을 필터·페이지네이션과 함께 조회한다."""
    client = get_supabase()
    # 주택 수를 공고마다 따로 세면 페이지당 100번 왕복한다. 임베드로 한 번에 받는다.
    query = (
        client.table("notices")
        .select(f"{_NOTICE_COLUMNS},housing_units(count)", count="exact")
        .eq("housing_units.is_active", True)
    )

    if region:
        query = query.eq("region", region)
    if status:
        query = query.eq("status", status)
    if notice_type:
        query = query.eq("notice_type", notice_type)
    if open_only:
        query = query.neq("status", CLOSED_STATUS)

    start = (page - 1) * size
    # 게시일이 같은 공고가 많아 pan_id로 순서를 고정한다. 안 그러면 페이지 사이에 공고가 겹치거나 빠진다.
    result = (
        query.order("start_date", desc=True)
        .order("pan_id", desc=True)
        .range(start, start + size - 1)
        .execute()
    )

    items = [_to_notice(row, _embedded_count(row)) for row in result.data]
    if has_units:
        items = [item for item in items if item.unit_count > 0]

    return NoticeListResponse(items=items, total=result.count or 0, page=page, size=size)


def _embedded_count(row: dict) -> int:
    embedded = row.get("housing_units") or []
    return embedded[0].get("count", 0) if embedded else 0


def _count_units(client, notice_id: int) -> int:
    return (
        client.table("housing_units")
        .select("id", count="exact")
        .eq("notice_id", notice_id)
        .eq("is_active", True)
        .execute()
        .count
        or 0
    )


@router.get("/{pan_id}", response_model=NoticeDetailResponse)
async def get_notice_detail(
    pan_id: str,
    page: int = Query(1, ge=1),
    # 지도에 한 공고를 통째로 띄우려면 큰 묶음이 필요하다. 청년 양식이 420건이다.
    size: int = Query(500, ge=1, le=1000),
) -> NoticeDetailResponse:
    """공고 상세와 주택 목록(임대조건 포함)을 조회한다."""
    client = get_supabase()

    found = client.table("notices").select(_NOTICE_COLUMNS).eq("pan_id", pan_id).limit(1).execute()
    if not found.data:
        raise HTTPException(status_code=404, detail=f"공고를 찾을 수 없다: {pan_id}")

    notice_row = found.data[0]
    total = _count_units(client, notice_row["id"])

    start = (page - 1) * size
    units = (
        client.table("housing_units")
        .select(_UNIT_COLUMNS)
        .eq("notice_id", notice_row["id"])
        .eq("is_active", True)
        .order("source_row")
        .range(start, start + size - 1)
        .execute()
        .data
    )

    options_by_unit = _options_for(client, [unit["id"] for unit in units])

    housing = [
        HousingDetailResponse(
            unit=HousingUnitResponse(**unit),
            rental_options=[
                RentalOptionResponse(**option) for option in options_by_unit.get(unit["id"], [])
            ],
        )
        for unit in units
    ]

    return NoticeDetailResponse(
        notice=_to_notice(notice_row, total),
        housing=housing,
        total_housing=total,
        page=page,
        size=size,
    )


def _options_for(client, unit_ids: list[int]) -> dict[int, list[dict]]:
    """주택 묶음의 임대조건을 한 번에 가져와 주택별로 모은다.

    주택마다 따로 부르면 420번 왕복하게 되므로 in_ 으로 묶는다.
    숫자 id라서 URL 길이는 문제되지 않는다.
    """
    grouped: dict[int, list[dict]] = {}
    if not unit_ids:
        return grouped

    step = 200
    for index in range(0, len(unit_ids), step):
        chunk = unit_ids[index : index + step]
        rows = (
            client.table("rental_options")
            .select(_OPTION_COLUMNS)
            .in_("housing_unit_id", chunk)
            .order("id")
            .execute()
            .data
        )
        for row in rows:
            grouped.setdefault(row["housing_unit_id"], []).append(row)

    return grouped

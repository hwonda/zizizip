"""LH 임대공고 OpenAPI 조회."""

from __future__ import annotations

import datetime
import time

import httpx

from backend.config import settings

LH_API_BASE = "http://apis.data.go.kr/B552555/lhLeaseNoticeInfo1/lhLeaseNoticeInfo1"
PAGE_SIZE_MAX = 100


def fetch_notices(date_from: str, page_size: int = PAGE_SIZE_MAX) -> list[dict]:
    """공고 목록을 페이지 순회하며 전체 수집한다.

    Args:
        date_from: 조회 시작일 (YYYY.MM.DD)
        page_size: 페이지당 건수 (최대 100)
    """
    if not settings.LH_API_KEY:
        raise RuntimeError("NEXT_PUBLIC_LH_API_KEY must be set in environment variables.")

    all_notices: list[dict] = []
    page = 1

    with httpx.Client(timeout=30) as client:
        while True:
            resp = client.get(
                LH_API_BASE,
                params={
                    "ServiceKey": settings.LH_API_KEY,
                    "PG_SZ": str(page_size),
                    "PAGE": str(page),
                    "PAN_NT_ST_DT": date_from,
                },
            )
            resp.raise_for_status()
            notices = _extract_ds_list(resp.json())

            if not notices:
                break

            all_notices.extend(notices)

            if len(notices) < page_size:
                break
            page += 1
            time.sleep(0.3)

    return all_notices


def _extract_ds_list(data: object) -> list[dict]:
    """LH API 응답에서 공고 배열을 꺼낸다.

    응답이 [metadata, {dsList: [...]}] 배열이거나 {dsList: [...]} 객체로 온다.
    """
    if isinstance(data, list) and len(data) > 1 and isinstance(data[1], dict):
        return data[1].get("dsList", [])
    if isinstance(data, dict):
        return data.get("dsList", [])
    return []


#: 주거용이 아닌 상위 유형 (UPP_AIS_TP_NM). 지역은 거르지 않는다. 지역·상태 필터는 화면에서 한다.
EXCLUDED_PARENT_TYPES = frozenset({"상가", "토지"})
#: 상위 유형은 임대주택이지만 입주자가 아니라 운영자를 모집하는 유형 (AIS_TP_CD_NM).
EXCLUDED_NOTICE_TYPES = frozenset({"가정어린이집"})
#: 공급주택목록 Excel을 주택 단위로 파싱할 수 있는 유형. 나머지는 공고 메타만 저장한다.
UNIT_LIST_NOTICE_TYPES = frozenset({"매입임대"})


def filter_residential(notices: list[dict]) -> list[dict]:
    """전국의 주거용 공고(분양·임대)만 남긴다. 상가·토지·가정어린이집은 뺀다."""
    return [
        n
        for n in notices
        if n.get("UPP_AIS_TP_NM") not in EXCLUDED_PARENT_TYPES
        and n.get("AIS_TP_CD_NM") not in EXCLUDED_NOTICE_TYPES
    ]


def has_unit_list(notice: dict) -> bool:
    """공급주택목록 첨부를 찾아볼 공고인지."""
    return notice.get("AIS_TP_CD_NM") in UNIT_LIST_NOTICE_TYPES


def default_date_from(days: int = 90) -> str:
    """오늘로부터 days일 전 날짜를 LH API 형식으로 반환한다."""
    return (datetime.date.today() - datetime.timedelta(days=days)).strftime("%Y.%m.%d")

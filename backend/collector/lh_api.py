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


def filter_seoul_maeipimdae(notices: list[dict]) -> list[dict]:
    """서울 + 매입임대 공고만 남긴다."""
    return [
        n
        for n in notices
        if "매입임대" in n.get("PAN_NM", "")
        and ("서울" in n.get("PAN_NM", "") or n.get("CNP_CD_NM") == "서울특별시")
    ]


def default_date_from(days: int = 90) -> str:
    """오늘로부터 days일 전 날짜를 LH API 형식으로 반환한다."""
    return (datetime.date.today() - datetime.timedelta(days=days)).strftime("%Y.%m.%d")

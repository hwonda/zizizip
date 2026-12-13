"""수집 대상 공고를 고르는 기준을 확인한다."""

from __future__ import annotations

from backend.collector import lh_api


def notice(parent: str, kind: str, region: str = "경기도") -> dict:
    return {"UPP_AIS_TP_NM": parent, "AIS_TP_CD_NM": kind, "CNP_CD_NM": region}


def test_주거용이_아닌_공고는_뺀다():
    notices = [
        notice("임대주택", "국민임대"),
        notice("주거복지", "매입임대", "부산광역시"),
        notice("분양주택", "분양주택"),
        notice("공공분양(신혼희망)", "행복주택(신혼희망)"),
        notice("상가", "임대상가(추첨)"),
        notice("토지", "토지"),
        notice("임대주택", "가정어린이집"),
    ]

    kept = [n["AIS_TP_CD_NM"] for n in lh_api.filter_residential(notices)]

    assert kept == ["국민임대", "매입임대", "분양주택", "행복주택(신혼희망)"]


def test_지역으로는_거르지_않는다():
    notices = [notice("임대주택", "행복주택", region) for region in ("서울특별시", "제주특별자치도", "전국")]

    assert len(lh_api.filter_residential(notices)) == 3


def test_주택목록은_매입임대에서만_찾는다():
    assert lh_api.has_unit_list(notice("주거복지", "매입임대"))
    assert not lh_api.has_unit_list(notice("임대주택", "국민임대"))

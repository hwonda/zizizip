"""마감된 공고가 '공고중'으로 남지 않게 하는 두 장치를 검증한다."""

from datetime import date

from backend.collector import lh_api, repository


def test_목록_조회는_게시일_범위를_PAN_ST_DT와_PAN_ED_DT로_보낸다():
    params = lh_api.build_list_params("2026.09.14", "2026.12.13", page=2, page_size=100)

    assert params["PAN_ST_DT"] == "20260914"
    assert params["PAN_ED_DT"] == "20261213"
    assert params["PAGE"] == "2"
    # 응답 필드 이름을 요청에 넣으면 LH가 무시하고 최근 두 달치만 돌려준다.
    assert "PAN_NT_ST_DT" not in params


def test_날짜는_숫자만_남긴다():
    assert lh_api.to_api_date("2026.09.17") == "20260917"
    assert lh_api.to_api_date("2026-09-17") == "20260917"


def test_마감일이_지났는지():
    today = date(2026, 12, 13)

    assert repository.is_past("2026.09.30", today)
    assert not repository.is_past("2026.12.13", today)  # 마감 당일은 아직 접수 중
    assert not repository.is_past("2026.12.16", today)
    assert not repository.is_past(None, today)
    assert not repository.is_past("상시", today)  # 못 읽는 값은 닫지 않는다


def test_목록에_없고_마감일이_지난_공고만_닫는다(monkeypatch):
    rows = [
        {"id": 1, "pan_id": "A", "end_date": "2026.09.30", "status": "공고중"},  # 목록에 없고 지남 → 닫음
        {"id": 2, "pan_id": "B", "end_date": "2026.09.30", "status": "공고중"},  # 목록에 있음 → LH 상태를 따름
        {"id": 3, "pan_id": "C", "end_date": "2026.12.20", "status": "공고중"},  # 목록에 없지만 아직 안 지남
        {"id": 4, "pan_id": "D", "end_date": None, "status": "정정공고중"},  # 마감일 모름
    ]
    monkeypatch.setattr(repository, "_select_all", lambda table, columns, apply=None: rows)
    updated: list[list[int]] = []

    class FakeQuery:
        def update(self, values):
            assert values["status"] == "접수마감"
            return self

        def in_(self, column, ids):
            updated.append(list(ids))
            return self

        def execute(self):
            return None

    class FakeClient:
        def table(self, name):
            assert name == "notices"
            return FakeQuery()

    monkeypatch.setattr(repository, "get_supabase_admin", lambda: FakeClient())

    closed = repository.close_expired_missing({"B"}, date(2026, 12, 13))

    assert closed == 1
    assert updated == [[1]]

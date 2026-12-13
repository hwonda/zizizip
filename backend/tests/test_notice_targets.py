"""공고명에서 대상 태그를 뽑는 규칙을 실제 공고명으로 확인한다."""

from __future__ import annotations

import pytest

from backend.notice_targets import derive_targets


@pytest.mark.parametrize(
    ("name", "expected"),
    [
        ("[서울지역본부] 26년 4차 청년 매입임대주택 예비입주자 모집공고", ["청년"]),
        ("[경기북부] 2026년 기숙사형 청년주택 예비입주자 모집공고 (구리시, 남성전용)", ["청년"]),
        ("[서울지역본부] 26년 4차 신혼·신생아매입임대주택Ⅱ(전세형) 예비입주자 모집공고", ["신혼·신생아"]),
        ("영암남풍 고령자복지주택(영구임대) 소득기준완화 예비입주자 모집", ["고령자"]),
        ("청주시 다자녀 매입임대주택 예비입주자 모집(261029공고)", ["다자녀"]),
        ("[서울지역본부] 일반 매입임대주택 예비입주자 모집공고", []),
        ("하남풍산3단지 국민임대 예비입주자 모집", []),
    ],
)
def test_공고명으로_대상을_추정한다(name: str, expected: list[str]):
    assert derive_targets(name) == expected


def test_대상이_여럿이면_모두_붙인다():
    assert derive_targets("청년·신혼부부 매입임대주택 및 다자녀 공고") == ["청년", "신혼·신생아", "다자녀"]


def test_이름이_없으면_빈_목록():
    assert derive_targets(None) == []
    assert derive_targets("") == []

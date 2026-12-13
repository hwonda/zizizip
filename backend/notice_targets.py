"""공고명에서 지원 대상 태그를 뽑는다.

LH API에는 대상 필드가 없어 공고명에 박힌 단어로 추정한다. 저장하지 않고 응답 때마다 계산하므로
규칙을 바꿔도 다시 수집할 필요가 없다. 태그는 '대상일 수 있다'는 신호일 뿐 자격 판정이 아니다.
"""

from __future__ import annotations

#: (태그, 공고명에 들어 있으면 붙이는 단어들). 순서가 응답 순서다.
_RULES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("청년", ("청년",)),
    ("신혼·신생아", ("신혼", "신생아")),
    ("고령자", ("고령자",)),
    ("다자녀", ("다자녀",)),
)


def derive_targets(name: str | None) -> list[str]:
    """공고명에 대상 단어가 있으면 해당 태그를 돌려준다. 여러 개일 수 있고, 없으면 빈 목록."""
    if not name:
        return []
    return [tag for tag, words in _RULES if any(word in name for word in words)]

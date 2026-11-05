"""공급주택목록 xlsx 한 개를 읽어 DB에 반영한다.

수집기 CLI와 admin 업로드가 같은 경로를 타야 결과가 갈리지 않으므로
파일 바이트를 받는 함수 하나로 둔다.

구조를 조금이라도 못 읽으면 저장하지 않는다. 일부만 들어간 데이터는
비어 있는 것보다 나쁘다 — 사용자는 그게 전부라고 믿게 된다.
"""

from __future__ import annotations

import io
from dataclasses import dataclass

import openpyxl

from backend.collector import mapper, repository
from backend.collector.excel_parser import HeaderError, read_layout

#: parse_error에 남길 문제 수. 양식이 깨지면 수백 건이 나와 앞부분만 있어도 충분하다.
_MAX_PROBLEMS_SHOWN = 5


class ReviewRequired(Exception):
    """아는 구조가 아니다. 저장하지 않고 사람이 봐야 한다."""


@dataclass(frozen=True)
class IngestResult:
    units: int
    options: int
    price_sets: int


def ingest_xlsx(content: bytes, *, notice_id: int, file_id: int) -> IngestResult:
    """xlsx 바이트를 housing_units·rental_options에 반영한다.

    Args:
        notice_id: notices.id
        file_id: notice_files.id

    Raises:
        ReviewRequired: 헤더를 해석하지 못했거나, 모르는 컬럼이 있거나, 값이 빠져 있다.
    """
    # 청년 양식의 최대전환 금액은 수식이라 캐시된 계산값을 읽어야 한다.
    workbook = openpyxl.load_workbook(io.BytesIO(content), data_only=True)
    worksheet = workbook.active

    try:
        layout = read_layout(worksheet)
    except HeaderError as exc:
        raise ReviewRequired(str(exc)) from exc

    unknown = [c.letter for c in layout.unknown_columns]
    unmapped = [f"{c.letter}({c.leaf})" for c in mapper.unmapped_columns(layout)]
    if unknown or unmapped:
        raise ReviewRequired(
            f"해석하지 못한 컬럼 — 임대조건: {unknown or '없음'}, 주택정보: {unmapped or '없음'}"
        )

    problems = mapper.find_problems(worksheet, layout)
    if problems:
        shown = "; ".join(problems[:_MAX_PROBLEMS_SHOWN])
        raise ReviewRequired(f"값 검증 실패 {len(problems)}건 — {shown}")

    units = mapper.parse_sheet(worksheet, layout)
    unit_count, option_count = repository.replace_housing_units(
        notice_id=notice_id, file_id=file_id, units=units
    )

    return IngestResult(
        units=unit_count,
        options=option_count,
        price_sets=len(layout.price_columns),
    )

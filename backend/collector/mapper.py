"""공급주택목록 시트의 행을 housing_units / rental_options 모양으로 옮긴다.

excel_parser가 '어느 컬럼이 무엇인지'를 알려주면, 여기서는 그 컬럼의 값을
DB 타입으로 바꾼다. leaf 헤더 문구는 양식이 달라도 동일해서 문구 하나당
필드 하나로 대응된다.

원본을 해치지 않는 것을 우선한다:
- 빈 문자열은 0이 아니라 NULL이다
- 층수는 '2층'처럼 단위가 붙어 있고, 숫자로 바꾸면 지하층 표기를 잃을 수
  있어 원문 그대로 둔다
- 보증금·월세가 둘 다 빈 조합은 저장하지 않는다. 한쪽만 비었거나 금액을 읽을 수
  없으면 find_problems가 파일 전체를 검토 대상으로 돌린다
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable

from openpyxl.utils import get_column_letter
from openpyxl.worksheet.worksheet import Worksheet

from backend.collector.excel_parser import Column, SheetLayout


def _text(value: object) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def _number(value: object) -> float | None:
    if isinstance(value, (int, float)):
        return float(value)
    text = _text(value)
    if text is None:
        return None
    try:
        return float(text.replace(",", ""))
    except ValueError:
        return None


def _int(value: object) -> int | None:
    number = _number(value)
    # 방수가 '1.5'나 '원룸'처럼 정수가 아닌 값으로 오면 추측하지 않고 비워 둔다.
    if number is None or number != int(number):
        return None
    return int(number)


def _yes_no(value: object) -> bool | None:
    text = _text(value)
    if text is None:
        return None
    # 'Y'/'N' 외의 표기가 나오면 참/거짓을 단정하지 않는다.
    return {"Y": True, "N": False}.get(text.upper())


#: leaf 헤더 문구 → (housing_units 컬럼, 변환 함수)
FIELD_MAP: dict[str, tuple[str, Callable[[object], object]]] = {
    "주소": ("address_raw", _text),
    "동": ("building", _text),
    "호": ("unit_number", _text),
    "주택군": ("housing_group", _text),
    "주택군 이름": ("housing_group", _text),
    "주택열람일정": ("viewing_info", _text),
    "공급형": ("supply_type", _text),
    "성별용도 구분": ("gender_usage", _text),
    "전용 면적": ("exclusive_area", _number),
    "주거공용 면적": ("living_area", _number),
    "면적계": ("total_area", _number),
    "방수": ("rooms", _int),
    "층수": ("floor", _text),
    "승강기 유무": ("elevator", _yes_no),
    "주택유형": ("housing_type", _text),
}

#: 저장하지 않는 컬럼. 공고 단위로 이미 아는 값이거나 행 번호와 중복된다.
IGNORED_LEAVES = {"순번", "지역본부", "지역", "명"}

#: 없으면 주택을 특정하거나 비교할 수 없는 컬럼. housing_units 컬럼 → 헤더 문구
REQUIRED_FIELDS = {
    "address_raw": "주소",
    "unit_number": "호",
    "exclusive_area": "전용 면적",
}


@dataclass(frozen=True)
class RentalOption:
    """주택 하나에 걸린 (적용 계층, 세트) 가격 한 조합."""

    eligibility_group: str
    eligibility_label_raw: str
    option_type: str
    deposit: int
    monthly_rent: int


@dataclass
class HousingUnit:
    """Excel 한 행에서 읽어낸 주택 하나."""

    source_row: int
    fields: dict[str, object]
    options: list[RentalOption] = field(default_factory=list)


def unmapped_columns(layout: SheetLayout) -> list[Column]:
    """뜻을 모르는 주택정보 컬럼을 찾는다.

    양식이 바뀌어 새 컬럼이 생기면 조용히 버리지 않고 검토 대상으로 올린다.
    """
    return [
        column
        for column in layout.info_columns
        if column.leaf not in FIELD_MAP and column.leaf not in IGNORED_LEAVES
    ]


def _is_blank(value: object) -> bool:
    return value is None or (isinstance(value, str) and not value.strip())


def _sequence_problems(ws: Worksheet, layout: SheetLayout) -> list[str]:
    """A열 순번이 1부터 빠짐없이 이어지는지 본다."""
    expected = 1
    for row in range(layout.data_start, layout.data_end + 1):
        value = ws.cell(row, 1).value
        if value != expected:
            return [f"A{row}: 순번이 {expected}이어야 하는데 {value!r}"]
        expected += 1
    return []


def _address_problems(ws: Worksheet, layout: SheetLayout, address_col: int) -> list[str]:
    """주소가 없는 행과, 순번 구간 밖에 남은 주택 행을 찾는다."""
    problems = [
        f"{get_column_letter(address_col)}{row}: 주소 없음"
        for row in range(layout.data_start, layout.data_end + 1)
        if _is_blank(ws.cell(row, address_col).value)
    ]
    # 마지막 행의 순번만 비어 있으면 구간에서 빠지므로 주소로 알아챈다.
    problems += [
        f"{get_column_letter(address_col)}{row}: 순번 없이 주소만 있음"
        for row in range(layout.data_end + 1, ws.max_row + 1)
        if not _is_blank(ws.cell(row, address_col).value)
    ]
    return problems


def _price_problems(ws: Worksheet, layout: SheetLayout) -> list[str]:
    """저장하면 가격이 조용히 사라질 칸을 찾는다.

    보증금·월세가 둘 다 빈 칸은 그 주택에 해당 조합이 없다는 뜻일 수 있어 허용한다.
    다만 컬럼 전체가 비었다면(수식의 캐시값이 없는 파일 등) 값을 읽지 못한 것이다.
    """
    problems: list[str] = []
    filled_by_price = {price: False for price in layout.price_columns}

    for row in range(layout.data_start, layout.data_end + 1):
        has_option = False
        for price in layout.price_columns:
            cells = [(price.deposit_col, ws.cell(row, price.deposit_col).value),
                     (price.rent_col, ws.cell(row, price.rent_col).value)]
            blanks = [_is_blank(value) for _, value in cells]
            if all(blanks):
                continue
            filled_by_price[price] = True
            for (col, value), blank in zip(cells, blanks):
                where = f"{get_column_letter(col)}{row}"
                if blank:
                    problems.append(f"{where}: 보증금·월세 중 한쪽만 비어 있음")
                elif _int(value) is None:
                    problems.append(f"{where}: 정수 금액이 아님 ({value!r})")
            has_option = True
        if not has_option:
            problems.append(f"{row}행: 임대조건이 하나도 없음")

    empty = [
        f"{price.label_raw}: 컬럼 전체가 비어 있음"
        for price, filled in filled_by_price.items()
        if not filled
    ]
    return empty + problems


def find_problems(ws: Worksheet, layout: SheetLayout) -> list[str]:
    """저장하면 안 되는 이유를 모은다. 비어 있어야 저장할 수 있다.

    헤더를 읽는 데 성공해도 행이 누락되거나 가격이 비는 일은 생긴다. 일부만 들어간
    데이터를 '파싱완료'로 남기지 않으려고 쓰기 전에 값까지 확인한다.
    """
    columns_by_field = {
        FIELD_MAP[column.leaf][0]: column.index
        for column in layout.info_columns
        if column.leaf in FIELD_MAP
    }
    problems = [
        f"필수 컬럼 없음: {label}"
        for field_name, label in REQUIRED_FIELDS.items()
        if field_name not in columns_by_field
    ]
    if not layout.price_columns:
        problems.append("임대조건 컬럼 없음")
    if problems:
        return problems

    return (
        _sequence_problems(ws, layout)
        + _address_problems(ws, layout, columns_by_field["address_raw"])
        + _price_problems(ws, layout)
    )


def parse_sheet(ws: Worksheet, layout: SheetLayout) -> list[HousingUnit]:
    """데이터 구간 전체를 주택 목록으로 바꾼다."""
    targets = [
        (column.index, *FIELD_MAP[column.leaf])
        for column in layout.info_columns
        if column.leaf in FIELD_MAP
    ]

    units: list[HousingUnit] = []
    for row in range(layout.data_start, layout.data_end + 1):
        fields = {name: convert(ws.cell(row, index).value) for index, name, convert in targets}
        unit = HousingUnit(source_row=row, fields=fields)

        for price in layout.price_columns:
            deposit = _int(ws.cell(row, price.deposit_col).value)
            rent = _int(ws.cell(row, price.rent_col).value)
            # 둘 다 빈 조합만 여기까지 온다. 나머지는 find_problems가 이미 걸렀다.
            if deposit is None or rent is None:
                continue
            unit.options.append(
                RentalOption(
                    eligibility_group=price.group,
                    eligibility_label_raw=price.label_raw,
                    option_type=price.option_type,
                    deposit=deposit,
                    monthly_rent=rent,
                )
            )

        units.append(unit)

    return units

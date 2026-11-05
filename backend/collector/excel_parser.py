"""공급주택목록 Excel의 병합 헤더를 해석한다.

양식(청년 / 신혼Ⅰ / 신혼Ⅱ)마다 분기하지 않는다.
병합 범위가 곧 헤더 계층이므로, leaf 컬럼에서 위로 올라가며
그 컬럼을 덮는 병합 셀의 값을 모으면 경로가 나온다:

    청년 U열   → 청년1순위 > 임대료→보증금 최대전환시 > 임대보증금
    신혼Ⅱ Q열  → 신혼·신생아2(전세형) 소득80%이하 > 임대보증금

계층 라벨은 공고마다 달라지므로 정규화하지 않고 원문을 보존한다.
아는 어휘는 leaf 2개와 세트 2개뿐이고, 모르는 라벨이 나오면
값을 저장하지 않고 검토 대상으로 넘긴다.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from openpyxl.utils import get_column_letter
from openpyxl.worksheet.worksheet import Worksheet

DEPOSIT_LEAF = "임대보증금"
RENT_LEAF = "월임대료"
RENT_LEAVES = {DEPOSIT_LEAF, RENT_LEAF}

# 세트 라벨 → option_type. 이 단이 아예 없는 양식(신혼Ⅱ)은 '기본'으로 본다.
OPTION_LABELS = {
    "기본 임대조건": "기본",
    "임대료→보증금 최대전환시": "최대전환",
}

SEQ_HEADER = "순번"

_WS = re.compile(r"\s+")


class HeaderError(Exception):
    """헤더 구조를 해석하지 못했다. 이 경우 저장하지 않고 검토필요로 분류한다."""


def normalize(value: object) -> str:
    """헤더 라벨의 줄바꿈·중복 공백을 정리한다. 의미는 바꾸지 않는다."""
    return _WS.sub(" ", str(value)).strip()


@dataclass(frozen=True)
class Column:
    """헤더 경로가 붙은 컬럼 하나."""

    index: int
    path: tuple[str, ...]

    @property
    def letter(self) -> str:
        return get_column_letter(self.index)

    @property
    def leaf(self) -> str:
        return self.path[-1] if self.path else ""


@dataclass(frozen=True)
class PriceColumn:
    """임대조건 컬럼. deposit/rent 컬럼이 같은 (계층, 세트)로 짝지어진다."""

    group: str
    option_type: str
    label_raw: str
    deposit_col: int
    rent_col: int


@dataclass
class SheetLayout:
    """시트 1장에서 읽어낸 구조."""

    header_start: int
    data_start: int
    data_end: int
    info_columns: list[Column]
    price_columns: list[PriceColumn]
    unknown_columns: list[Column]


def _merged_value_map(ws: Worksheet) -> dict[tuple[int, int], object]:
    """병합 범위에 속한 모든 좌표를 좌상단 값으로 채운 맵."""
    lookup: dict[tuple[int, int], object] = {}
    for rng in ws.merged_cells.ranges:
        value = ws.cell(rng.min_row, rng.min_col).value
        if value is None:
            continue
        for row in range(rng.min_row, rng.max_row + 1):
            for col in range(rng.min_col, rng.max_col + 1):
                lookup[(row, col)] = value
    return lookup


def find_header_start(ws: Worksheet) -> int:
    """A열에서 '순번' 헤더가 있는 행을 찾는다."""
    for row in range(1, min(ws.max_row, 30) + 1):
        if normalize(ws.cell(row, 1).value or "") == SEQ_HEADER:
            return row
    raise HeaderError(f"'{SEQ_HEADER}' 헤더를 찾지 못했다")


def find_data_start(ws: Worksheet, header_start: int) -> int:
    """헤더 아래에서 A열이 숫자(순번)가 되는 첫 행."""
    for row in range(header_start + 1, ws.max_row + 1):
        if isinstance(ws.cell(row, 1).value, (int, float)):
            return row
    raise HeaderError("데이터 시작 행을 찾지 못했다")


def find_data_end(ws: Worksheet, data_start: int) -> int:
    """A열에 숫자가 있는 마지막 행을 데이터의 끝으로 본다.

    처음 끊기는 곳에서 멈추면 순번 한 칸이 비었을 때 뒤의 행을 통째로 잃는다.
    구간 안의 순번이 연속하는지는 mapper.find_problems가 검사한다.
    """
    last = data_start - 1
    for row in range(data_start, ws.max_row + 1):
        if isinstance(ws.cell(row, 1).value, (int, float)):
            last = row
    return last


def build_columns(ws: Worksheet, header_start: int, data_start: int) -> list[Column]:
    """각 컬럼의 헤더 경로를 만든다."""
    merged = _merged_value_map(ws)
    columns: list[Column] = []

    for col in range(1, ws.max_column + 1):
        path: list[str] = []
        for row in range(header_start, data_start):
            value = merged.get((row, col), ws.cell(row, col).value)
            if value is None:
                continue
            label = normalize(value)
            # 세로 병합('순번' A6:A8)은 같은 값이 반복되므로 접는다.
            if label and (not path or path[-1] != label):
                path.append(label)
        if path:
            columns.append(Column(index=col, path=tuple(path)))

    return columns


def pair_price_columns(columns: list[Column]) -> tuple[list[PriceColumn], list[Column]]:
    """임대조건 컬럼을 (계층, 세트) 단위로 묶는다.

    Returns:
        (짝지어진 임대조건 컬럼, 해석 실패한 컬럼)
    """
    buckets: dict[tuple[str, str, str], dict[str, int]] = {}
    unknown: list[Column] = []

    for column in columns:
        if column.leaf not in RENT_LEAVES:
            continue

        ancestors = column.path[:-1]
        options = [OPTION_LABELS[a] for a in ancestors if a in OPTION_LABELS]
        groups = [a for a in ancestors if a not in OPTION_LABELS]

        # 계층이 정확히 하나가 아니면 구조를 잘못 읽은 것이다.
        if len(groups) != 1 or len(options) > 1:
            unknown.append(column)
            continue

        key = (groups[0], options[0] if options else "기본", " > ".join(ancestors))
        slot = "deposit" if column.leaf == DEPOSIT_LEAF else "rent"
        buckets.setdefault(key, {})[slot] = column.index

    price_columns: list[PriceColumn] = []
    for (group, option_type, label_raw), slots in buckets.items():
        if "deposit" not in slots or "rent" not in slots:
            unknown.extend(Column(index=i, path=(label_raw,)) for i in slots.values())
            continue
        price_columns.append(
            PriceColumn(
                group=group,
                option_type=option_type,
                label_raw=label_raw,
                deposit_col=slots["deposit"],
                rent_col=slots["rent"],
            )
        )

    price_columns.sort(key=lambda p: p.deposit_col)
    return price_columns, unknown


def read_layout(ws: Worksheet) -> SheetLayout:
    """시트의 헤더 구조와 데이터 범위를 읽는다."""
    header_start = find_header_start(ws)
    data_start = find_data_start(ws, header_start)
    data_end = find_data_end(ws, data_start)

    columns = build_columns(ws, header_start, data_start)
    price_columns, unknown = pair_price_columns(columns)
    price_indexes = {c for p in price_columns for c in (p.deposit_col, p.rent_col)}
    unknown_indexes = {c.index for c in unknown}

    info_columns = [
        c
        for c in columns
        if c.index not in price_indexes
        and c.index not in unknown_indexes
        and c.leaf not in RENT_LEAVES
    ]

    return SheetLayout(
        header_start=header_start,
        data_start=data_start,
        data_end=data_end,
        info_columns=info_columns,
        price_columns=price_columns,
        unknown_columns=unknown,
    )

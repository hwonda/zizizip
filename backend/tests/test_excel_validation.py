"""값이 빠진 Excel이 저장되지 않고 검토 대상으로 가는지 확인한다."""

from __future__ import annotations

from pathlib import Path

import openpyxl
import pytest

from backend.collector import mapper
from backend.collector.excel_parser import read_layout

ROOT = Path(__file__).resolve().parents[2]
SAMPLE_25 = ROOT / "samples" / "25년3차_신혼·신생아매입임대Ⅰ_공급주택목록(서울지역본부).xlsx"

ADDRESS_COL = 2
DEPOSIT_COL, RENT_COL = 5, 6
DATA_START = 4
ROWS = 5


def make_sheet():
    """병합 헤더 3단, 주택 5건, 임대조건 1조합짜리 시트."""
    ws = openpyxl.Workbook().active
    for col, label in enumerate(["순번", "주소", "호", "전용 면적"], start=1):
        ws.cell(1, col).value = label
        ws.merge_cells(start_row=1, end_row=3, start_column=col, end_column=col)
    ws.cell(1, DEPOSIT_COL).value = "청년1순위"
    ws.merge_cells(start_row=1, end_row=1, start_column=DEPOSIT_COL, end_column=RENT_COL)
    ws.cell(2, DEPOSIT_COL).value = "기본 임대조건"
    ws.merge_cells(start_row=2, end_row=2, start_column=DEPOSIT_COL, end_column=RENT_COL)
    ws.cell(3, DEPOSIT_COL).value = "임대보증금"
    ws.cell(3, RENT_COL).value = "월임대료"

    for index in range(ROWS):
        row = DATA_START + index
        values = [index + 1, f"서울특별시 강남구 논현로 {index}", 101 + index, 28.5, 1000000, 500000]
        for col, value in enumerate(values, start=1):
            ws.cell(row, col).value = value
    return ws


def problems_of(ws) -> list[str]:
    return mapper.find_problems(ws, read_layout(ws))


def test_clean_sheet_has_no_problems():
    ws = make_sheet()
    assert problems_of(ws) == []
    assert len(mapper.parse_sheet(ws, read_layout(ws))) == ROWS


@pytest.mark.parametrize("value", [None, "3번"], ids=["blank", "text"])
def test_gap_in_sequence_is_caught_and_later_rows_stay_in_range(value):
    ws = make_sheet()
    ws.cell(DATA_START + 2, 1).value = value
    layout = read_layout(ws)
    assert layout.data_end == DATA_START + ROWS - 1
    assert any("순번" in problem for problem in mapper.find_problems(ws, layout))


def test_jump_in_sequence_is_caught():
    ws = make_sheet()
    ws.cell(DATA_START + 2, 1).value = 9999
    assert any("순번" in problem for problem in problems_of(ws))


def test_last_row_without_sequence_is_caught():
    ws = make_sheet()
    ws.cell(DATA_START + ROWS - 1, 1).value = None
    assert any("순번 없이 주소만" in problem for problem in problems_of(ws))


def test_footnote_after_data_is_allowed():
    ws = make_sheet()
    ws.cell(DATA_START + ROWS + 1, 1).value = "※ 공급 일정은 변경될 수 있습니다"
    assert problems_of(ws) == []


def test_blank_address_is_caught():
    ws = make_sheet()
    ws.cell(DATA_START, ADDRESS_COL).value = "  "
    assert any("주소 없음" in problem for problem in problems_of(ws))


def test_missing_required_column_is_caught():
    ws = openpyxl.Workbook().active
    for col, label in enumerate(["순번", "호", "방수"], start=1):
        ws.cell(1, col).value = label
    ws.cell(2, 1).value = 1
    problems = problems_of(ws)
    assert "필수 컬럼 없음: 주소" in problems
    assert "임대조건 컬럼 없음" in problems


def test_one_sided_price_is_caught():
    ws = make_sheet()
    ws.cell(DATA_START, DEPOSIT_COL).value = None
    assert any("한쪽만" in problem for problem in problems_of(ws))


@pytest.mark.parametrize("value", [1000000.5, "문의"], ids=["fraction", "text"])
def test_unreadable_price_is_caught(value):
    ws = make_sheet()
    ws.cell(DATA_START, DEPOSIT_COL).value = value
    assert any("정수 금액이 아님" in problem for problem in problems_of(ws))


def test_entirely_empty_price_column_is_caught():
    """수식의 캐시값이 없는 파일은 이렇게 읽힌다."""
    ws = make_sheet()
    for index in range(ROWS):
        ws.cell(DATA_START + index, DEPOSIT_COL).value = None
        ws.cell(DATA_START + index, RENT_COL).value = None
    assert any("컬럼 전체가 비어" in problem for problem in problems_of(ws))


def test_zero_price_is_a_value_not_a_blank():
    ws = make_sheet()
    ws.cell(DATA_START, RENT_COL).value = 0
    assert problems_of(ws) == []
    assert mapper.parse_sheet(ws, read_layout(ws))[0].options[0].monthly_rent == 0


@pytest.mark.skipif(not SAMPLE_25.exists(), reason="샘플 파일 없음")
def test_real_2025_form_passes():
    ws = openpyxl.load_workbook(SAMPLE_25, data_only=True).active
    layout = read_layout(ws)
    assert mapper.find_problems(ws, layout) == []
    units = mapper.parse_sheet(ws, layout)
    assert len(units) == 166
    assert sum(len(unit.options) for unit in units) == 664

"""헤더 구조 해석 결과를 눈으로 확인하기 위한 덤프.

    python -m backend.collector.dump_layout poc/downloads/*.xlsx
"""

from __future__ import annotations

import sys
from pathlib import Path

import openpyxl

from backend.collector.excel_parser import HeaderError, read_layout


def dump(path: Path) -> None:
    # 청년 양식의 최대전환 값은 수식이라 캐시된 계산값을 읽어야 한다.
    wb = openpyxl.load_workbook(path, data_only=True)
    ws = wb.active

    print("=" * 78)
    print(f"파일: {path.name}")
    print(f"시트: {ws.title}  |  크기: {ws.max_row}행 x {ws.max_column}열")

    try:
        layout = read_layout(ws)
    except HeaderError as exc:
        print(f"  [검토필요] {exc}")
        return

    rows = layout.data_end - layout.data_start + 1
    print(f"헤더 시작: {layout.header_start}행  |  데이터: {layout.data_start}~{layout.data_end}행 ({rows}행)")

    print(f"\n[주택정보 컬럼 {len(layout.info_columns)}개]")
    for col in layout.info_columns:
        print(f"  {col.letter:>2}  {' > '.join(col.path)}")

    print(f"\n[임대조건 {len(layout.price_columns)}조합]")
    for price in layout.price_columns:
        deposit = f"{price.deposit_col}"
        print(
            f"  계층={price.group}\n"
            f"      세트={price.option_type}  "
            f"보증금열={openpyxl.utils.get_column_letter(price.deposit_col)}({deposit}) "
            f"월세열={openpyxl.utils.get_column_letter(price.rent_col)}\n"
            f"      원문={price.label_raw}"
        )

    if layout.unknown_columns:
        print(f"\n[검토필요 컬럼 {len(layout.unknown_columns)}개]")
        for col in layout.unknown_columns:
            print(f"  {col.letter:>2}  {' > '.join(col.path)}")

    print(f"\n[첫 데이터 행 {layout.data_start} 해석 결과]")
    row = layout.data_start
    for col in layout.info_columns:
        value = ws.cell(row, col.index).value
        print(f"  {col.path[-1]:<12} = {value!r}")
    for price in layout.price_columns:
        deposit = ws.cell(row, price.deposit_col).value
        rent = ws.cell(row, price.rent_col).value
        flag = "" if deposit is not None and rent is not None else "   <= 빈 값, 저장 금지"
        print(f"  [{price.group} / {price.option_type}] 보증금={deposit!r} 월세={rent!r}{flag}")


def main(argv: list[str]) -> int:
    if not argv:
        print(__doc__)
        return 1
    for arg in argv:
        dump(Path(arg))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

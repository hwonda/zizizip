/** 선택 요약 문구. 패널 요약과 '선택한 공고' 합계가 같은 단위를 쓰도록 한곳에 둔다. */
export function formatSelectionSummary(selectedCount: number, mapCount: number): string {
  return `선택 ${ selectedCount }건 · 지도 ${ mapCount }호`;
}

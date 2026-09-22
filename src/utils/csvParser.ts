/**
 * CSV/Excel 파일의 헤더 row를 찾아주는 유틸리티
 */

/**
 * 주어진 데이터에서 유효한 헤더 row 인덱스를 찾습니다.
 * 'name'과 'address' 컬럼이 모두 존재하는 첫 번째 row를 반환합니다.
 *
 * @param rows - 파싱된 전체 row 데이터
 * @returns 헤더 row 인덱스 (0-based), 찾지 못하면 -1
 */
export function findHeaderRowIndex(rows: string[][]): number {
  // name 컬럼 매핑 값들
  const nameColumns = ['이름', '명칭', '물건명', '주택군', '주택군 이름'];
  // address 컬럼 매핑 값들
  const addressColumns = ['주소', '소재지', '위치'];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];

    // 현재 row에 name과 address 컬럼이 모두 있는지 확인
    const hasNameColumn = row.some((cell) => {
      const trimmed = cell?.toString().trim();
      return trimmed && nameColumns.some((nameCol) => trimmed.includes(nameCol));
    });
    const hasAddressColumn = row.some((cell) => {
      const trimmed = cell?.toString().trim();
      return trimmed && addressColumns.some((addrCol) => trimmed.includes(addrCol));
    });

    if (hasNameColumn && hasAddressColumn) {
      return i;
    }
  }

  return -1; // 헤더를 찾지 못함
}

/**
 * 헤더 row 이후의 데이터만 반환합니다.
 *
 * @param rows - 파싱된 전체 row 데이터
 * @returns { headerIndex: number, dataRows: string[][] } 헤더 인덱스와 데이터 rows
 * @throws Error 헤더를 찾지 못한 경우
 */
export function extractDataFromHeaderRow(rows: string[][]): {
  headerIndex: number;
  headerRow: string[];
  dataRows: string[][]
} {
  const headerIndex = findHeaderRowIndex(rows);

  if (headerIndex === -1) {
    throw new Error('유효한 헤더를 찾을 수 없습니다. \'이름\'과 \'주소\' 컬럼이 포함된 행이 필요합니다.');
  }

  return {
    headerIndex,
    headerRow: rows[headerIndex],
    dataRows: rows.slice(headerIndex + 1), // 헤더 이후의 데이터만
  };
}

/** 가격 세트 라벨에서 '기본 / 최대전환'을 구분하는 상위 헤더 문구 */
const OPTION_LABELS: Array<{ match: string; name: string }> = [
  { match: '최대전환', name: '최대전환' },
  { match: '기본 임대조건', name: '기본' },
];

/** 순번 컬럼 헤더. 헤더 블록의 시작점을 잡는 기준이 된다. */
const SEQUENCE_HEADER = '순번';

function normalizeLabel(value: string | undefined): string {
  return (value ?? '').toString().replace(/\s+/g, ' ').trim();
}

/**
 * 병합 헤더가 위쪽 행에 남긴 라벨을 오른쪽으로 채웁니다.
 *
 * 병합 셀은 좌상단에만 값이 있고 나머지는 비어 있습니다. 병합 구간은 서로 붙어
 * 있으므로, 다음 라벨이 나올 때까지 이어 칠하면 원래 구간이 복원됩니다.
 * CSV로 내보낸 파일도 같은 형태라 XLSX와 동일하게 처리됩니다.
 */
function fillForward(row: string[], width: number): string[] {
  const filled: string[] = new Array(width).fill('');
  let current = '';

  for (let i = 0; i < width; i++) {
    const value = normalizeLabel(row?.[i]);
    if (value) current = value;
    filled[i] = current;
  }

  return filled;
}

/**
 * 각 컬럼의 상위 헤더 경로를 복원합니다.
 *
 * 예) 청년 U열 -> ['청년1순위', '임대료→보증금 최대전환시']
 *     신혼Ⅱ Q열 -> ['신혼·신생아2(전세형) 소득80%이하']
 *
 * @param rows - 파싱된 전체 row 데이터
 * @param headerIndex - leaf 헤더('임대보증금' 등)가 있는 행 인덱스
 * @returns 컬럼별 상위 헤더 경로. 상위 헤더가 없으면 빈 배열
 */
export function resolveColumnLabelPaths(rows: string[][], headerIndex: number): string[][] {
  const width = Math.max(...rows.map((row) => row.length));
  const empty = (): string[][] => new Array(width).fill(null).map(() => []);

  // '순번' 행부터 leaf 헤더 직전까지가 헤더 블록이다.
  // 그 위쪽 제목·안내 문구는 전체 너비로 병합돼 있어 포함하면 안 된다.
  let blockStart = -1;
  for (let i = headerIndex - 1; i >= 0; i--) {
    if (rows[i].some((cell) => normalizeLabel(cell) === SEQUENCE_HEADER)) {
      blockStart = i;
      break;
    }
  }

  if (blockStart === -1) return empty();

  const filledRows = rows.slice(blockStart, headerIndex).map((row) => fillForward(row, width));
  const paths = empty();

  for (let col = 0; col < width; col++) {
    for (const row of filledRows) {
      const label = row[col];
      // 세로 병합된 헤더는 같은 값이 반복되므로 접는다.
      if (label && paths[col][paths[col].length - 1] !== label) {
        paths[col].push(label);
      }
    }
  }

  return paths;
}

/**
 * 가격 세트 라벨을 만듭니다. 적용 계층이 다른 가격을 구분 없이 나열하지 않기 위한 것입니다.
 *
 * 예) ['청년1순위', '임대료→보증금 최대전환시'] -> '청년1순위 (최대전환)'
 *
 * @param path - resolveColumnLabelPaths가 돌려준 해당 컬럼의 상위 헤더 경로
 * @param fallbackIndex - 경로를 복원하지 못했을 때 쓸 0-based 순번
 */
export function buildPriceSetLabel(path: string[] | undefined, fallbackIndex: number): string {
  const ancestors = (path ?? []).filter((label) => label && label !== SEQUENCE_HEADER);

  const option = OPTION_LABELS.find(({ match }) => ancestors.some((a) => a.includes(match)));
  const groups = ancestors.filter((a) => !OPTION_LABELS.some(({ match }) => a.includes(match)));
  const group = groups[groups.length - 1];

  if (!group) return `임대조건 ${ fallbackIndex + 1 }`;

  return option ? `${ group } (${ option.name })` : group;
}

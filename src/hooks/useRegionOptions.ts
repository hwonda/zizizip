import { useMemo } from 'react';
import { useNoticeRegionNamesQuery, useNoticesQuery } from '@/hooks/queries/useNoticesQuery';

// 시·도 표시 순서. 이 목록은 순서만 정하고, 실제 선택지는 데이터에 나오는 이름으로 만든다.
const STANDARD_ORDER = [
  '서울특별시',
  '경기도',
  '인천광역시',
  '부산광역시',
  '대구광역시',
  '광주광역시',
  '전남광주통합특별시',
  '대전광역시',
  '울산광역시',
  '세종특별자치시',
  '강원특별자치도',
  '충청북도',
  '충청남도',
  '전북특별자치도',
  '전라남도',
  '경상북도',
  '경상남도',
  '제주특별자치도',
];

/** '대전광역시 외' → '대전광역시'. 전국 공고는 시·도가 아니라 뺀다. */
function toProvince(region: string | null): string | null {
  if (!region || region === '전국') return null;
  return region.replace(/\s*외$/, '').trim();
}

/**
 * 희망 지역 선택지 [시·도, 모집 중 공고 수].
 * LH 데이터에 실제로 나오는 이름만 쓴다(예: 광주·전남 공고는 '전남광주통합특별시'로 온다).
 * 표준 시·도 이름을 그대로 쓰면 데이터와 한 번도 맞지 않는 선택지가 생긴다.
 */
export function useRegionOptions(): [string, number][] {
  const { data: names } = useNoticeRegionNamesQuery();
  const { data: open } = useNoticesQuery();

  return useMemo(() => {
    const counts = new Map<string, number>();
    (names ?? []).forEach((name) => {
      const province = toProvince(name);
      if (province) counts.set(province, 0);
    });
    (open?.items ?? []).forEach((notice) => {
      const province = toProvince(notice.region);
      if (province) counts.set(province, (counts.get(province) ?? 0) + 1);
    });
    const rank = (name: string) => {
      const index = STANDARD_ORDER.indexOf(name);
      return index >= 0 ? index : STANDARD_ORDER.length;
    };
    return [...counts.entries()].sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]));
  }, [names, open]);
}

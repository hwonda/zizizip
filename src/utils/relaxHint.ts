import { ExtendedLocationData } from '@/types';
import { FilterState, SLIDER_DEFAULTS } from '@/stores/useFilterStore';
import { filterLocations } from '@/utils/filterLocations';

/** 하나씩 빼 볼 수 있는 주택 조건 */
export type RelaxKey = 'region' | 'deposit' | 'monthly' | 'rooms' | 'elevator';

export const RELAX_LABELS: Record<RelaxKey, string> = {
  region: '희망 지역',
  deposit: '보증금',
  monthly: '월세',
  rooms: '방 수',
  elevator: '승강기',
};

/** 해당 조건을 뺀 필터 상태 */
export function withoutConstraint(state: FilterState, key: RelaxKey): Partial<FilterState> {
  switch (key) {
    case 'region': return { regions: [] };
    case 'deposit': return { deposit: { ...SLIDER_DEFAULTS.deposit } };
    case 'monthly': return { monthly: { ...SLIDER_DEFAULTS.monthly } };
    case 'rooms': return { rooms: new Set(['원룸', '투룸', '쓰리룸+'] as const) };
    case 'elevator': return { elevator: 'all' };
    default: return {};
  }
}

function isActive(state: FilterState, key: RelaxKey): boolean {
  switch (key) {
    case 'region': return state.regions.length > 0;
    case 'deposit': return state.deposit.min > SLIDER_DEFAULTS.deposit.min || state.deposit.max < SLIDER_DEFAULTS.deposit.max;
    case 'monthly': return state.monthly.min > SLIDER_DEFAULTS.monthly.min || state.monthly.max < SLIDER_DEFAULTS.monthly.max;
    case 'rooms': return state.rooms.size < 3;
    case 'elevator': return state.elevator !== 'all';
    default: return false;
  }
}

/**
 * 결과가 0호일 때, 켜진 조건을 하나씩 빼 보고 가장 많이 보이게 되는 조건을 고른다.
 * 어떤 조건을 빼도 0호면 null.
 */
export function bestRelaxation(
  locations: ExtendedLocationData[],
  state: FilterState,
): { key: RelaxKey; count: number } | null {
  let best: { key: RelaxKey; count: number } | null = null;
  (Object.keys(RELAX_LABELS) as RelaxKey[]).forEach((key) => {
    if (!isActive(state, key)) return;
    const count = filterLocations(locations, { ...state, ...withoutConstraint(state, key) }).length;
    if (count > 0 && (!best || count > best.count)) best = { key, count };
  });
  return best;
}

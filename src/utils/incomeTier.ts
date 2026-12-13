import { PriceSet } from '@/types';

/** 설문의 소득 구간. 수급자·한부모·차상위 / 소득 70% 이하 / 80% 이하 / 80% 초과 */
export type IncomeTier = 'basic' | 'le70' | 'le80' | 'gt80';

export const INCOME_TIERS: { value: IncomeTier; label: string }[] = [
  { value: 'basic', label: '수급자·한부모·차상위' },
  { value: 'le70', label: '소득 70% 이하' },
  { value: 'le80', label: '소득 80% 이하' },
  { value: 'gt80', label: '소득 80% 초과' },
];

/** 임대조건 라벨이 가리키는 계층 */
export type PriceLabelClass = 'tier1' | 'tier23' | 'basic' | 'le70' | 'le80' | 'gt80';

/**
 * 임대조건 라벨을 계층으로 분류한다.
 *
 * 공고 양식마다 라벨 표기가 달라 정해진 코드가 없다. 지금 데이터에 있는 표기를 글자 패턴으로만 맞추므로
 * 새 표기가 나오면 null(모름)이 되고, 호출하는 쪽은 그 주택의 가격을 전부 보여 준다.
 * 예: '청년1순위', '청년 2·3순위 임대조건', '수급자, 지원대상 한부모가족, 차상위계층', '그 외(소득70%이하)',
 *     '신혼·신생아2(전세형) 소득80%이하', '신혼·신생아2(전세형) 소득80%초과'
 */
export function classifyPriceLabel(label: string | undefined): PriceLabelClass | null {
  if (!label) return null;
  const text = label.replace(/\s+/g, '');
  if (/80%초과/.test(text)) return 'gt80';
  if (/80%이하/.test(text)) return 'le80';
  if (/70%이하/.test(text)) return 'le70';
  if (/수급자|한부모|차상위/.test(text)) return 'basic';
  if (/청년2[·,.]?(3)?순위|청년2순위/.test(text)) return 'tier23';
  if (/청년1순위/.test(text)) return 'tier1';
  return null;
}

// 소득 구간별로 볼 라벨 계층
const KEEP: Record<IncomeTier, PriceLabelClass[]> = {
  basic: ['tier1', 'basic', 'le80'],
  le70: ['tier23', 'le70', 'le80'],
  le80: ['tier23', 'le80'],
  gt80: ['tier23', 'gt80'],
};

// 이 구간들은 해당 라벨이 없는 주택(예: 수급자·70% 라벨만 있는 주택)이 있어, 남는 게 없으면 전부 보여 준다.
const FALLBACK_WHEN_EMPTY: IncomeTier[] = ['le80', 'gt80'];

/**
 * 소득 구간에 해당하는 가격 세트만 고른다. 구간이 없으면 전부.
 * 라벨을 하나도 알아보지 못한 주택은 전부 돌려준다(판단 근거가 없으므로 숨기지 않는다).
 */
export function applicablePriceSets(sets: PriceSet[] | undefined, tier: IncomeTier | null): PriceSet[] {
  const all = sets ?? [];
  if (!tier || all.length === 0) return all;

  const classes = all.map((set) => classifyPriceLabel(set.label));
  if (classes.every((value) => value === null)) return all;

  const kept = all.filter((_, index) => {
    const value = classes[index];
    return value !== null && KEEP[tier].includes(value);
  });
  if (kept.length === 0 && FALLBACK_WHEN_EMPTY.includes(tier)) return all;
  return kept;
}

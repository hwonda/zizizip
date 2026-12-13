import { LocationData, PriceSet } from '@/types';
import { applicablePriceSets, IncomeTier } from '@/utils/incomeTier';
import { formatPriceLabel } from '@/utils/formatters';

/** 지도 라벨 모드: 가격 / 주택명 / 없음 */
export type LabelMode = 'price' | 'name' | 'none';

/** 주택 한 곳의 가격 세트. 세트가 없고 단일 가격만 있으면 그것을 세트 하나로 본다. */
function unitPriceSets(unit: LocationData, tier: IncomeTier | null): PriceSet[] {
  if (unit.priceSets && unit.priceSets.length > 0) return applicablePriceSets(unit.priceSets, tier);
  if (unit.price && (unit.price.deposit !== undefined || unit.price.monthly !== undefined)) {
    return [{ deposit: unit.price.deposit, monthly: unit.price.monthly }];
  }
  return [];
}

/**
 * 마커에 띄울 가장 싼 가격(월세 우선, 같으면 보증금)을 '보증금/월세' 만원 단위로 만든다.
 * 여러 호가 겹친 마커는 '부터'라는 뜻으로 '~'를 붙인다. 가격이 없으면 null.
 */
export function cheapestPriceLabel(units: LocationData[], tier: IncomeTier | null): string | null {
  const sets = units.flatMap((unit) => unitPriceSets(unit, tier));
  if (sets.length === 0) return null;
  const cheapest = sets.reduce((best, set) => {
    const monthly = set.monthly ?? 0;
    const bestMonthly = best.monthly ?? 0;
    if (monthly !== bestMonthly) return monthly < bestMonthly ? set : best;
    return (set.deposit ?? 0) < (best.deposit ?? 0) ? set : best;
  });
  const label = formatPriceLabel(cheapest.deposit, cheapest.monthly);
  return units.length > 1 ? `${ label }~` : label;
}

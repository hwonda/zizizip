import { ExtendedLocationData } from '@/types';
import { formatPrice } from '@/utils/formatters';
import { useFilterStore } from '@/stores/useFilterStore';
import { applicablePriceSets } from '@/utils/incomeTier';
import { ACCENT_SOLID, SELECTED_TINT } from '@/constants/styles';
import { cn } from '@/lib/utils';

interface PriceSectionProps {
  unit: ExtendedLocationData;
}

export default function PriceSection({ unit }: PriceSectionProps) {
  const incomeTier = useFilterStore((state) => state.incomeTier);

  // 소득 구간을 정했으면 해당 가격에 '내 구간'을 단다. 다른 가격도 숨기지 않는다.
  // 라벨을 못 알아봐 전부가 돌아온 경우는 표시하지 않는다(어느 것이 내 구간인지 모르므로).
  const sets = unit.priceSets ?? [];
  const mine = incomeTier ? applicablePriceSets(sets, incomeTier) : [];
  const mySets = new Set(mine.length < sets.length ? mine : []);

  return (
    <div className="flex flex-col gap-1">
      {/* 여러 가격 세트가 있는 경우 */}
      {unit.priceSets && unit.priceSets.length > 0 && (
        <div className="grid grid-cols-2 gap-1">
          {unit.priceSets.map((priceSet, index) => (
            <div
              key={index}
              data-mine={mySets.has(priceSet) ? 'true' : undefined}
              className={cn(
                'group flex flex-col gap-0.5 border hover:border-secondary hover:bg-secondary/5 rounded-md px-2 py-1 text-sm',
                mySets.has(priceSet) ? cn(SELECTED_TINT, 'text-main') : 'border-gray-8',
              )}
            >
              {mySets.has(priceSet) && (
                <span data-testid="price-mine-badge" className={cn('self-center rounded-full px-1.5 text-xs font-semibold', ACCENT_SOLID)}>
                  {'내 구간'}
                </span>
              )}
              {priceSet.label && (
                <div className="text-xs text-gray-2 text-center font-medium pb-0.5">
                  {priceSet.label}
                </div>
              )}
              {priceSet.deposit && (
                <div className="flex justify-between gap-1">
                  <span className="text-sub">{'보증금'}</span>
                  <span className="text-accent-text font-medium">{formatPrice(priceSet.deposit)}</span>
                </div>
              )}
              {priceSet.monthly && (
                <div className="flex justify-between gap-1">
                  <span className="text-sub">{'월임대료'}</span>
                  <span className="text-accent-text font-medium">{formatPrice(priceSet.monthly)}</span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* 단일 가격 정보 */}
      {(!unit.priceSets || unit.priceSets.length === 0) && unit.price && (
        <div className="flex flex-col gap-0.5 border border-gray-8 hover:border-secondary hover:bg-secondary/5 rounded-md px-2 py-1 text-sm">
          {unit.price.deposit && (
            <div className="flex justify-between gap-1">
              <span className="text-sub">{'보증금'}</span>
              <span className="text-accent-text font-medium">{formatPrice(unit.price.deposit)}</span>
            </div>
          )}
          {unit.price.monthly && (
            <div className="flex justify-between gap-1">
              <span className="text-sub">{'월임대료'}</span>
              <span className="text-accent-text font-medium">{formatPrice(unit.price.monthly)}</span>
            </div>
          )}
          {unit.price.sale && (
            <div className="flex justify-between gap-1">
              <span className="text-sub">{'매매가'}</span>
              <span className="text-accent-text font-medium">{formatPrice(unit.price.sale)}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

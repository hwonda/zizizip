'use client';

import { Tag, Type, EyeOff, Sun, Moon, Layers } from 'lucide-react';
import { useThemeStore } from '@/stores/useThemeStore';
import FilterPanel from '@/components/map/filter/FilterPanel';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import Image from 'next/image';
import { Slider } from '@/components/ui/slider';
import { BASEMAPS, isAdjustable, OPACITY_MAX, OPACITY_MIN, OPACITY_STEP } from '@/constants/basemaps';
import { useActiveBasemap } from '@/hooks/useActiveBasemap';
import { useBasemapStore } from '@/stores/useBasemapStore';
import { SELECTED_TINT } from '@/constants/styles';
import { cn } from '@/lib/utils';
import { LabelMode } from '@/utils/marker/priceLabel';

interface MapControlButtonsProps {
  labelMode: LabelMode;
  onLabelModeChange: (mode: LabelMode)=> void;
}

// 모바일은 로고와 한 줄에 놓으려고 40px 아이콘 버튼으로, 데스크톱은 글자를 붙인 세로 묶음으로 둔다.
const CONTROL_CLASS = 'size-10 md:w-20 md:h-9 justify-center md:justify-start gap-1 px-0 md:px-2 has-[>svg]:px-0 md:has-[>svg]:px-2 shadow-lg';
const CONTROL_TEXT = 'sr-only md:not-sr-only';

// 누를 때마다 가격 → 이름 → 끔 순서로 바뀐다.
const LABEL_MODES: { mode: LabelMode; text: string; Icon: typeof Tag }[] = [
  { mode: 'price', text: '가격', Icon: Tag },
  { mode: 'name', text: '이름', Icon: Type },
  { mode: 'none', text: '끔', Icon: EyeOff },
];

export default function MapControlButtons({
  labelMode,
  onLabelModeChange,
}: MapControlButtonsProps) {
  const { theme, ready, toggleTheme } = useThemeStore();
  // 서버 렌더·하이드레이션 동안은 항상 라이트 기준으로 그려 마크업이 어긋나지 않게 한다.
  const isDark = ready && theme === 'dark';

  const currentIndex = LABEL_MODES.findIndex((item) => item.mode === labelMode);
  const current = LABEL_MODES[currentIndex];
  const next = LABEL_MODES[(currentIndex + 1) % LABEL_MODES.length];

  return (
    // 필터 패널은 칩 바의 '더보기'로 열지만, 위치 기준은 그대로 이 묶음에 둔다.
    <div className="absolute top-3 right-3 md:top-5 md:right-5 z-50 flex flex-row md:flex-col md:items-end gap-2 md:gap-3">
      {/* 지도 라벨: 가격 / 이름 / 끔 */}
      <Button
        data-testid="label-mode"
        data-mode={labelMode}
        variant="outline"
        onClick={() => onLabelModeChange(next.mode)}
        className={cn(CONTROL_CLASS, labelMode !== 'none' && SELECTED_TINT)}
        aria-label={`지도 라벨: ${ current.text }. 누르면 ${ next.text }(으)로 바뀜`}
        title={`지도 라벨: ${ current.text }`}
      >
        <current.Icon className="size-4" />
        <span className={CONTROL_TEXT}>{current.text}</span>
      </Button>

      <FilterPanel />

      <BasemapPicker />

      {/* 테마 토글. 라벨은 누르면 바뀔 테마를 말한다. */}
      <Button
        data-testid="theme-toggle"
        variant="outline"
        onClick={toggleTheme}
        className={CONTROL_CLASS}
        aria-label={isDark ? '라이트 모드로 전환' : '다크 모드로 전환'}
        title={isDark ? '라이트 모드로 전환' : '다크 모드로 전환'}
      >
        {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
        <span className={CONTROL_TEXT}>{isDark ? '라이트' : '다크'}</span>
      </Button>
    </div>
  );
}

/**
 * 레이어(지도 배경) 고르기. 카드를 누르면 바로 바뀌고, 기본·야간은 진하기를 조절할 수 있다.
 * 고른 적이 없으면 테마를 따르고(라이트 → 기본, 다크 → 야간), 한 번 고르면 고정된다.
 */
function BasemapPicker() {
  const { opacity, setBasemap, setOpacity } = useBasemapStore();
  const active = useActiveBasemap();
  const percent = isAdjustable(active.id) ? opacity[active.id] : null;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          data-testid="basemap-button"
          variant="outline"
          className={CONTROL_CLASS}
          aria-label="레이어"
          title={`레이어: ${ active.label }`}
        >
          <Layers className="size-4" />
          <span className={CONTROL_TEXT}>{'레이어'}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        data-testid="basemap-options"
        align="end"
        collisionPadding={8}
        className="w-[min(18rem,calc(100vw-16px))] p-3 space-y-3"
      >
        <p className="text-xs font-semibold text-gray-1">{'지도 배경'}</p>
        <div role="group" aria-label="지도 배경" className="grid grid-cols-3 gap-2">
          {BASEMAPS.map((option) => {
            const pressed = option.id === active.id;
            return (
              <button
                key={option.id}
                type="button"
                data-testid="basemap-option"
                data-value={option.id}
                aria-pressed={pressed}
                onClick={() => setBasemap(option.id)}
                className={cn(
                  'flex flex-col items-center gap-1 rounded-lg p-1 text-xs transition-colors',
                  pressed ? 'ring-2 ring-accent-1 bg-accent-tint text-accent-text font-semibold' : 'text-main hover:bg-gray-9',
                )}
              >
                {/* 이름이 바로 옆에 있어 그림은 꾸밈으로 둔다. */}
                <Image
                  src={option.thumbnail}
                  alt=""
                  width={256}
                  height={256}
                  className="aspect-square w-full rounded-md border border-gray-8 object-cover"
                />
                <span>{option.label}</span>
              </button>
            );
          })}
        </div>

        {percent !== null && isAdjustable(active.id) ? (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-main">{'진하기'}</span>
              <span data-testid="basemap-opacity-value" className="font-semibold text-accent-text">{`${ percent }%`}</span>
            </div>
            <Slider
              value={[percent]}
              min={OPACITY_MIN}
              max={OPACITY_MAX}
              step={OPACITY_STEP}
              onValueChange={([value]) => isAdjustable(active.id) && setOpacity(active.id, value)}
              thumbProps={{ 'data-testid': 'basemap-opacity', 'aria-label': `${ active.label } 지도 진하기`, 'aria-valuetext': `${ percent }%` }}
            />
          </div>
        ) : (
          <p className="text-xs text-gray-2">{'위성 지도는 진하기를 바꿀 수 없어요.'}</p>
        )}
      </PopoverContent>
    </Popover>
  );
}

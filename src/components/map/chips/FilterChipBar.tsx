'use client';

import { ChevronDown, SlidersHorizontal, UserRound, X } from 'lucide-react';
import MultiSelectFilter from '@/components/navigation/MultiSelectFilter';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Slider } from '@/components/ui/slider';
import { SELECTED_TINT } from '@/constants/styles';
import { useRegionOptions } from '@/hooks/useRegionOptions';
import { cn } from '@/lib/utils';
import { ALL_ROOMS, RoomCategory, SLIDER_DEFAULTS, useFilterStore } from '@/stores/useFilterStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { formatWon } from '@/utils/formatters';
import {
  DEPOSIT_FINE_STEP,
  DEPOSIT_LIMIT,
  formatDepositShort,
  MONTHLY_FINE_STEP,
  MONTHLY_LIMIT,
  profileSummary,
} from '@/utils/profile';

const CHIP_CLASS = 'shrink-0 h-10 md:h-8 rounded-full gap-1 px-3 has-[>svg]:px-3 text-xs font-normal shadow-md bg-background';

function chipClass(active: boolean) {
  return cn(CHIP_CLASS, active && cn(SELECTED_TINT, 'font-semibold'));
}

/** 최대값 하나만 고르는 슬라이더 칩. 끝까지 올리면 제한 없음. */
function MaxSliderChip({
  testId,
  label,
  value,
  limit,
  step,
  onChange,
  shortText,
  active,
}: {
  testId: string;
  label: string;
  /** 원 단위. limit 이상이면 제한 없음 */
  value: number;
  limit: number;
  step: number;
  onChange: (value: number)=> void;
  shortText: (value: number)=> string;
  /** 필터 패널에서 칩 끝값보다 큰 값으로 정했을 수 있어 활성 여부는 따로 받는다. */
  active: boolean;
}) {
  const valueText = active ? `${ formatWon(value) } 이하` : '제한 없음';
  const shown = Math.min(value, limit);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button data-testid={testId} variant="outline" className={chipClass(active)} aria-label={`${ label }: ${ valueText }`}>
          {active ? `${ label } ${ shortText(value) }` : label}
          <ChevronDown className="size-3.5 opacity-70" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={8} className="w-[min(18rem,calc(100vw-16px))] space-y-2">
        <div className="flex items-center justify-between text-sm">
          <span className="font-medium text-main">{`${ label } 최대`}</span>
          <span className="font-semibold text-accent-text">{valueText}</span>
        </div>
        <Slider
          value={[shown]}
          min={0}
          max={limit}
          step={step}
          onValueChange={([next]) => onChange(next)}
          thumbProps={{ 'aria-label': `${ label } 최대`, 'aria-valuetext': valueText }}
        />
        <div className="flex justify-between text-xs text-gray-2">
          <span>{'0'}</span>
          <span>{'제한 없음'}</span>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * 지도 위 빠른 필터. 설문·필터 패널과 같은 필터 상태를 쓰고, 바꾼 값은 맞춤 설정에도 남는다.
 * 데스크톱은 왼쪽 패널 오른쪽에, 모바일은 로고·버튼 줄 아래 한 줄로 두고 가로로 스크롤한다.
 */
export default function FilterChipBar() {
  const regionOptions = useRegionOptions();
  const { profile, hydrated, openDialog, reset } = useProfileStore();
  const {
    regions,
    setRegions,
    deposit,
    setDeposit,
    monthly,
    setMonthly,
    rooms,
    setRooms,
    elevator,
    setElevator,
    isOpen: filterOpen,
    togglePanel,
  } = useFilterStore();

  const summary = hydrated ? profileSummary(profile) : null;
  const roomList = ALL_ROOMS.filter((room) => rooms.has(room));
  const roomsActive = roomList.length < ALL_ROOMS.length;
  const elevatorOn = elevator === 'yes';

  // 모두 끄면 '상관없음'과 같다. setRooms가 빈 목록을 전부로 바꾼다.
  const toggleRoom = (room: RoomCategory) => {
    const base = roomsActive ? roomList : [];
    setRooms(base.includes(room) ? base.filter((item) => item !== room) : [...base, room]);
  };

  return (
    <div
      data-testid="filter-chip-bar"
      className="max-w-full flex items-center gap-2 overflow-x-auto overscroll-x-contain px-3 py-1 md:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {/* 프로필이 있으면 칩 오른쪽에 지우기 버튼을 붙인다. 설문을 다시 열지 않고 바로 지울 수 있다. */}
      <div className="shrink-0 flex items-center">
        <Button
          data-testid="profile-chip"
          variant="outline"
          onClick={openDialog}
          className={cn(chipClass(summary !== null), 'max-w-[16rem]', profile && 'rounded-r-none border-r-0 pr-2')}
          aria-label={summary ? `맞춤 설정: ${ summary }. 눌러서 바꾸기` : '맞춤 설정 열기'}
        >
          <UserRound className="size-3.5" />
          <span className="truncate">{summary ?? '맞춤 설정'}</span>
        </Button>
        {hydrated && profile && (
          <Button
            data-testid="profile-chip-clear"
            variant="outline"
            onClick={reset}
            aria-label="맞춤 설정 지우기"
            title="맞춤 설정 지우기"
            className={cn(chipClass(summary !== null), 'w-10 md:w-8 px-0 has-[>svg]:px-0 rounded-l-none')}
          >
            <X className="size-3.5" />
          </Button>
        )}
      </div>

      <MultiSelectFilter
        label="지역"
        ariaLabel="희망 지역"
        options={regionOptions}
        selected={regions}
        onChange={setRegions}
        triggerTestId="chip-region"
        optionsTestId="chip-region-options"
        triggerLabel={regions.length > 0 ? `지역 ${ regions.length }` : '지역'}
        className={cn(chipClass(regions.length > 0), 'justify-center')}
      />

      <MaxSliderChip
        testId="chip-deposit"
        label="보증금"
        value={deposit.max}
        active={deposit.max < SLIDER_DEFAULTS.deposit.max}
        limit={DEPOSIT_LIMIT}
        step={DEPOSIT_FINE_STEP}
        onChange={(value) => setDeposit({ min: 0, max: value })}
        shortText={formatDepositShort}
      />

      <MaxSliderChip
        testId="chip-monthly"
        label="월세"
        value={monthly.max}
        active={monthly.max < SLIDER_DEFAULTS.monthly.max}
        limit={MONTHLY_LIMIT}
        step={MONTHLY_FINE_STEP}
        onChange={(value) => setMonthly({ min: 0, max: value })}
        shortText={(value) => `${ value / 10_000 }만`}
      />

      <Popover>
        <PopoverTrigger asChild>
          <Button data-testid="chip-rooms" variant="outline" className={chipClass(roomsActive)}>
            {roomsActive ? roomList.join('·') : '방 수'}
            <ChevronDown className="size-3.5 opacity-70" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" collisionPadding={8} className="w-[min(16rem,calc(100vw-16px))] space-y-2">
          <p className="text-sm font-medium text-main">{'방 수 (여러 개 선택 가능)'}</p>
          <div className="grid grid-cols-3 gap-2">
            {ALL_ROOMS.map((room) => {
              const pressed = roomsActive && roomList.includes(room);
              return (
                <button
                  key={room}
                  type="button"
                  aria-pressed={pressed}
                  onClick={() => toggleRoom(room)}
                  className={cn(
                    'h-10 rounded-lg border text-xs',
                    pressed ? cn(SELECTED_TINT, 'font-semibold') : 'border-gray-7 text-sub hover:border-gray-4',
                  )}
                >
                  {room}
                </button>
              );
            })}
          </div>
        </PopoverContent>
      </Popover>

      <Button
        data-testid="chip-elevator"
        variant="outline"
        aria-pressed={elevatorOn}
        onClick={() => setElevator(elevatorOn ? 'all' : 'yes')}
        className={chipClass(elevatorOn)}
      >
        {'승강기'}
      </Button>

      {/* 필터 패널의 바깥 클릭 닫기와 겹치지 않게 data-filter-button을 단다. */}
      <Button
        data-testid="chip-more"
        data-filter-button
        variant="outline"
        onClick={togglePanel}
        aria-expanded={filterOpen}
        className={chipClass(filterOpen)}
      >
        <SlidersHorizontal className="size-3.5" />
        {'더보기'}
      </Button>
    </div>
  );
}

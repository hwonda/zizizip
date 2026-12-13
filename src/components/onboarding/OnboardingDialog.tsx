'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Slider } from '@/components/ui/slider';
import { ACCENT_SOLID, SELECTED_TINT } from '@/constants/styles';
import { useRegionOptions } from '@/hooks/useRegionOptions';
import { cn } from '@/lib/utils';
import { useProfileStore } from '@/stores/useProfileStore';
import { RoomCategory } from '@/stores/useFilterStore';
import { INCOME_TIERS } from '@/utils/incomeTier';
import { formatWon } from '@/utils/formatters';
import {
  DEPOSIT_LIMIT,
  DEPOSIT_STEP,
  EMPTY_PROFILE,
  MONTHLY_LIMIT,
  MONTHLY_STEP,
  Profile,
  ProfileTarget,
} from '@/utils/profile';

const STEP_TITLES = ['나는', '희망 지역', '예산', '집 조건'];

const TARGET_OPTIONS: { value: ProfileTarget; label: string }[] = [
  { value: 'youth', label: '청년' },
  { value: 'newlywed', label: '신혼·예비신혼' },
  { value: 'children', label: '자녀 있는 가구' },
  { value: 'senior', label: '고령자' },
  { value: 'unknown', label: '잘 모르겠음' },
];

const ROOM_OPTIONS: { value: RoomCategory; label: string; testId: string }[] = [
  { value: '원룸', label: '원룸', testId: 'ob-room-1' },
  { value: '투룸', label: '투룸', testId: 'ob-room-2' },
  { value: '쓰리룸+', label: '쓰리룸+', testId: 'ob-room-3' },
];

const MARRIAGE_MAX = 10;
const MARRIAGE_MARK = 7;

// 단계마다 비울 항목. '건너뛰기'는 그 단계 답을 지운다.
const STEP_RESET: Partial<Profile>[] = [
  { targets: [], age: null, marriageYears: null, childCount: null, youngestChildAge: null },
  { regions: [] },
  { depositMax: null, monthlyMax: null, incomeTier: null },
  { rooms: [], elevatorRequired: false },
];

/** 선택 카드·칩 공통. 눌림 상태는 aria-pressed로 알린다. */
function ToggleChip({
  pressed,
  onClick,
  className,
  children,
  ...props
}: React.ComponentProps<'button'> & { pressed: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        'min-h-10 px-3 rounded-lg border text-sm transition-colors',
        pressed ? cn(SELECTED_TINT, 'font-semibold') : 'border-gray-7 bg-background text-sub hover:border-gray-4',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

function Hint({ children }: { children: React.ReactNode }) {
  return <p data-testid="ob-hint" className="text-xs text-gray-1 bg-gray-9 rounded-md px-2.5 py-2">{children}</p>;
}

function SliderField({
  label,
  valueText,
  testId,
  value,
  min,
  max,
  step,
  onChange,
  children,
}: {
  label: string;
  valueText: string;
  testId: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number)=> void;
  children?: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-sm">
        <span className="font-medium text-main">{label}</span>
        <span className="text-accent-text font-semibold">{valueText}</span>
      </div>
      <div className="relative">
        <Slider
          value={[value]}
          min={min}
          max={max}
          step={step}
          onValueChange={([next]) => onChange(next)}
          thumbProps={{ 'data-testid': testId, 'aria-label': label, 'aria-valuetext': valueText }}
        />
        {children}
      </div>
    </div>
  );
}

function OnboardingForm() {
  const { profile, submit, dismissDialog, reset } = useProfileStore();
  const regionOptions = useRegionOptions();
  const [draft, setDraft] = useState<Profile>(() => ({ ...EMPTY_PROFILE, ...profile }));
  const [step, setStep] = useState(1);

  const patch = (fields: Partial<Profile>) => setDraft((current) => ({ ...current, ...fields }));
  const has = (target: ProfileTarget) => draft.targets.includes(target);

  // '잘 모르겠음'은 다른 선택과 같이 둘 수 없다.
  const toggleTarget = (target: ProfileTarget) => {
    if (target === 'unknown') {
      patch({ targets: has('unknown') ? [] : ['unknown'] });
      return;
    }
    const others = draft.targets.filter((value) => value !== 'unknown');
    patch({ targets: others.includes(target) ? others.filter((value) => value !== target) : [...others, target] });
  };

  const toggleIn = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);

  // 고르지 않은 대상의 세부 답(나이·연차·자녀)은 남기지 않는다. 카드를 껐다 켜도 이번 설문 안에서는 값이 유지된다.
  const finish = (next: Profile) => submit({
    ...next,
    age: next.targets.includes('youth') ? next.age : null,
    marriageYears: next.targets.includes('newlywed') ? next.marriageYears : null,
    childCount: next.targets.includes('children') ? next.childCount : null,
    youngestChildAge: next.targets.includes('children') ? next.youngestChildAge : null,
  });

  const goNext = () => {
    if (step < 4) setStep(step + 1);
    else finish(draft);
  };

  const skip = () => {
    const next = { ...draft, ...STEP_RESET[step - 1] };
    setDraft(next);
    if (step < 4) setStep(step + 1);
    else finish(next);
  };

  const marriageText = (years: number) => (years === 0 ? '예비신혼' : years >= MARRIAGE_MAX ? '10년 이상' : `${ years }년`);
  const depositValue = draft.depositMax ?? DEPOSIT_LIMIT;
  const monthlyValue = draft.monthlyMax ?? MONTHLY_LIMIT;

  return (
    <>
      {/* 헤더: 제목·진행 표시·나중에 하기 */}
      <div className="shrink-0 px-5 pt-5 pb-3 border-b border-gray-8">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <DialogTitle className="text-base">{'맞춤 공고 찾기'}</DialogTitle>
            <DialogDescription className="text-xs">
              {'모든 질문은 선택이에요. 답한 만큼 조건에 맞는 공고와 주택을 골라 드려요.'}
            </DialogDescription>
          </div>
          <Button
            data-testid="onboarding-close"
            variant="ghost"
            size="sm"
            onClick={dismissDialog}
            className="shrink-0 h-10 md:h-8 -mr-2 text-gray-1"
          >
            {'나중에 하기'}
            <X className="size-4" />
          </Button>
        </div>
        {profile && (
          <Button
            data-testid="profile-reset"
            variant="link"
            size="xs"
            onClick={reset}
            className="h-10 md:h-7 px-0 mt-1 text-xs text-gray-1"
          >
            {'맞춤 설정 지우기'}
          </Button>
        )}
        <div className="mt-3 flex items-center gap-2" aria-label={`${ STEP_TITLES.length }단계 중 ${ step }단계`}>
          {STEP_TITLES.map((title, index) => (
            <div key={title} className="flex-1 space-y-1">
              <div className={cn('h-1 rounded-full', index < step ? 'bg-primary' : 'bg-gray-8')} />
              <p className={cn('text-xs', index + 1 === step ? 'text-accent-text font-semibold' : 'text-gray-2')}>{title}</p>
            </div>
          ))}
        </div>
      </div>

      {/* 본문: 모바일에서는 이 영역만 스크롤하고 버튼은 늘 아래에 보인다. */}
      <div
        data-testid="onboarding-step"
        data-step={String(step)}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-4"
      >
        {step === 1 && (
          <>
            <p className="text-sm font-semibold text-main">{'어떤 가구인가요? (여러 개 선택 가능)'}</p>
            <div className="grid grid-cols-2 gap-2">
              {TARGET_OPTIONS.map((option) => (
                <ToggleChip
                  key={option.value}
                  data-testid={`ob-target-${ option.value }`}
                  pressed={has(option.value)}
                  onClick={() => toggleTarget(option.value)}
                  className="min-h-12"
                >
                  {option.label}
                </ToggleChip>
              ))}
            </div>

            {has('youth') && (
              <div className="space-y-2">
                <SliderField
                  label="만 나이"
                  valueText={draft.age === null ? '선택 안 함' : `만 ${ draft.age }세`}
                  testId="ob-age"
                  value={draft.age ?? 19}
                  min={19}
                  max={45}
                  step={1}
                  onChange={(age) => patch({ age })}
                />
                {draft.age !== null && draft.age > 39 && (
                  <Hint>{'청년 유형은 보통 만 19~39세가 대상이에요. 공고문에서 확인하세요.'}</Hint>
                )}
              </div>
            )}

            {has('newlywed') && (
              <div className="space-y-2">
                <SliderField
                  label="결혼 연차"
                  valueText={draft.marriageYears === null ? '선택 안 함' : marriageText(draft.marriageYears)}
                  testId="ob-marriage-years"
                  value={draft.marriageYears ?? 0}
                  min={0}
                  max={MARRIAGE_MAX}
                  step={1}
                  onChange={(marriageYears) => patch({ marriageYears })}
                >
                  {/* 신혼 유형에서 흔히 쓰는 7년 기준을 눈금으로 보여 준다. */}
                  <span
                    aria-hidden
                    className="absolute top-1/2 mt-1.5 h-2 w-0.5 -translate-x-1/2 bg-gray-3"
                    style={{ left: `${ (MARRIAGE_MARK / MARRIAGE_MAX) * 100 }%` }}
                  />
                </SliderField>
                {/* '7년'은 눈금과 같은 자리에 둔다. */}
                <div className="relative h-4 text-xs text-gray-2">
                  <span className="absolute left-0">{'예비신혼'}</span>
                  <span className="absolute -translate-x-1/2" style={{ left: `${ (MARRIAGE_MARK / MARRIAGE_MAX) * 100 }%` }}>{'7년'}</span>
                  <span className="absolute right-0">{'10년 이상'}</span>
                </div>
                {draft.marriageYears !== null && draft.marriageYears > MARRIAGE_MARK && (
                  <Hint>{'신혼 유형은 보통 혼인 7년 이내가 대상이에요. 공고문에서 확인하세요.'}</Hint>
                )}
              </div>
            )}

            {has('children') && (
              <div className="space-y-3">
                <div className="space-y-1">
                  <p className="text-sm font-medium text-main">{'자녀 수'}</p>
                  <div data-testid="ob-child-count" role="group" aria-label="자녀 수" className="grid grid-cols-3 gap-2">
                    {[1, 2, 3].map((count) => (
                      <ToggleChip
                        key={count}
                        data-value={count}
                        pressed={draft.childCount === count}
                        onClick={() => patch({ childCount: draft.childCount === count ? null : count })}
                      >
                        {count === 3 ? '3명 이상' : `${ count }명`}
                      </ToggleChip>
                    ))}
                  </div>
                </div>
                <SliderField
                  label="막내 나이"
                  valueText={draft.youngestChildAge === null ? '선택 안 함' : `만 ${ draft.youngestChildAge }세`}
                  testId="ob-child-age"
                  value={draft.youngestChildAge ?? 0}
                  min={0}
                  max={18}
                  step={1}
                  onChange={(youngestChildAge) => patch({ youngestChildAge })}
                />
                {draft.youngestChildAge !== null && draft.youngestChildAge <= 2 && (
                  <Hint>{'보통 만 2세 이하 자녀가 있으면 신생아 가구 유형에 해당할 수 있어요. 공고문에서 확인하세요.'}</Hint>
                )}
                {(draft.childCount ?? 0) >= 2 && (
                  <Hint>{'다자녀 유형 공고도 함께 보여 드려요. 대상 기준은 보통 공고마다 달라 공고문에서 확인하세요.'}</Hint>
                )}
              </div>
            )}
          </>
        )}

        {step === 2 && (
          <>
            <p className="text-sm font-semibold text-main">{'살고 싶은 지역을 골라 주세요 (여러 개 선택 가능)'}</p>
            <div className="flex flex-wrap gap-2">
              <ToggleChip
                pressed={draft.regions.length === 0}
                onClick={() => patch({ regions: [] })}
              >
                {'상관없음'}
              </ToggleChip>
              {regionOptions.map(([name, count]) => (
                <ToggleChip
                  key={name}
                  data-testid="ob-region-option"
                  data-value={name}
                  pressed={draft.regions.includes(name)}
                  onClick={() => patch({ regions: toggleIn(draft.regions, name) })}
                >
                  {name}
                  <span className="ml-1 text-xs text-gray-2">{`${ count }건`}</span>
                </ToggleChip>
              ))}
            </div>
            <p className="text-xs text-gray-2">{'숫자는 지금 모집 중인 공고 수예요.'}</p>
          </>
        )}

        {step === 3 && (
          <>
            <SliderField
              label="보증금 최대"
              valueText={depositValue >= DEPOSIT_LIMIT ? '제한 없음' : formatWon(depositValue)}
              testId="ob-deposit"
              value={depositValue}
              min={0}
              max={DEPOSIT_LIMIT}
              step={DEPOSIT_STEP}
              onChange={(value) => patch({ depositMax: value >= DEPOSIT_LIMIT ? null : value })}
            />
            <SliderField
              label="월세 최대"
              valueText={monthlyValue >= MONTHLY_LIMIT ? '제한 없음' : formatWon(monthlyValue)}
              testId="ob-monthly"
              value={monthlyValue}
              min={0}
              max={MONTHLY_LIMIT}
              step={MONTHLY_STEP}
              onChange={(value) => patch({ monthlyMax: value >= MONTHLY_LIMIT ? null : value })}
            />

            <div className="rounded-lg border border-gray-8 bg-gray-10 p-3 space-y-2">
              <p className="text-sm font-medium text-sub">{'소득 구간 (선택) — 가격을 내 구간 기준으로 보여 드려요'}</p>
              <p className="text-xs text-gray-2">{'같은 집도 소득 구간에 따라 임대료가 달라요.'}</p>
              <div className="grid grid-cols-2 gap-2">
                {INCOME_TIERS.map((tier) => (
                  <ToggleChip
                    key={tier.value}
                    data-testid={`ob-income-${ tier.value }`}
                    pressed={draft.incomeTier === tier.value}
                    onClick={() => patch({ incomeTier: draft.incomeTier === tier.value ? null : tier.value })}
                    className="text-xs"
                  >
                    {tier.label}
                  </ToggleChip>
                ))}
              </div>
            </div>
          </>
        )}

        {step === 4 && (
          <>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-main">{'방 수 (여러 개 선택 가능)'}</p>
              <div className="grid grid-cols-3 gap-2">
                {ROOM_OPTIONS.map((room) => (
                  <ToggleChip
                    key={room.value}
                    data-testid={room.testId}
                    pressed={draft.rooms.includes(room.value)}
                    onClick={() => patch({ rooms: toggleIn(draft.rooms, room.value) })}
                  >
                    {room.label}
                  </ToggleChip>
                ))}
              </div>
            </div>
            <label className="flex items-center gap-2 min-h-10 text-sm text-main cursor-pointer">
              <Checkbox
                data-testid="ob-elevator"
                checked={draft.elevatorRequired}
                onCheckedChange={(checked) => patch({ elevatorRequired: checked === true })}
              />
              {'승강기 있는 집만'}
            </label>
          </>
        )}
      </div>

      {/* 하단 버튼: 다음·결과 보기는 답이 없어도 누를 수 있다. */}
      <div className="shrink-0 flex items-center gap-2 px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] border-t border-gray-8">
        {step > 1 && (
          <Button
            data-testid="onboarding-prev"
            variant="outline"
            onClick={() => setStep(step - 1)}
            className="h-10"
          >
            {'이전'}
          </Button>
        )}
        <Button
          data-testid="onboarding-skip"
          variant="ghost"
          onClick={skip}
          className="h-10 text-gray-1"
        >
          {'건너뛰기'}
        </Button>
        {step < 4 ? (
          <Button data-testid="onboarding-next" onClick={goNext} className={cn('ml-auto h-10 px-6', ACCENT_SOLID)}>
            {'다음'}
          </Button>
        ) : (
          <Button data-testid="onboarding-submit" onClick={goNext} className={cn('ml-auto h-10 px-6', ACCENT_SOLID)}>
            {'결과 보기'}
          </Button>
        )}
      </div>
    </>
  );
}

/** 처음 온 사용자에게 묻는 4단계 맞춤 설정. 프로필 칩으로 언제든 다시 연다. */
export default function OnboardingDialog() {
  const { hydrated, dialogOpen, dismissDialog } = useProfileStore();

  // localStorage를 읽기 전에는 아무것도 그리지 않는다(서버 렌더와 첫 렌더를 같게).
  if (!hydrated) return null;

  return (
    <Dialog open={dialogOpen} onOpenChange={(open) => !open && dismissDialog()}>
      <DialogContent
        data-testid="onboarding-dialog"
        aria-describedby={undefined}
        className="flex flex-col gap-0 p-0 overflow-hidden max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:translate-x-0 max-md:translate-y-0 max-md:max-w-none max-md:rounded-b-none max-md:max-h-[92dvh] md:w-[480px] md:max-w-[calc(100%-2rem)] md:max-h-[85dvh]"
      >
        <OnboardingForm />
      </DialogContent>
    </Dialog>
  );
}

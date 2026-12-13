'use client';

import { useMemo, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { SELECTED_TINT } from '@/constants/styles';
import { cn } from '@/lib/utils';

interface MultiSelectFilterProps {
  /** 트리거에 비어 있을 때 보이는 이름 (유형, 지역) */
  label: string;
  /** 접근성 이름 (공고 유형, 지역) */
  ariaLabel: string;
  /** [값, 건수] 목록. 많은 순으로 온다. */
  options: [string, number][];
  selected: string[];
  onChange: (values: string[])=> void;
  triggerTestId: string;
  optionsTestId: string;
  className?: string;
  /** 트리거 글자를 직접 정할 때 (예: 칩의 '지역 2') */
  triggerLabel?: string;
}

/**
 * 여러 값을 고르는 필터 드롭다운.
 * 네이티브 select는 다중 선택이 불편하고 테마를 못 따라가서 Popover 안에 체크 목록을 띄운다.
 * 여러 개를 연달아 고를 수 있게 항목을 눌러도 닫지 않고, 바깥을 누르거나 Escape로 닫는다.
 */
export default function MultiSelectFilter({
  label,
  ariaLabel,
  options,
  selected,
  onChange,
  triggerTestId,
  optionsTestId,
  className,
  triggerLabel,
}: MultiSelectFilterProps) {
  const [open, setOpen] = useState(false);
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  // 공고 목록이 갱신돼 선택지에서 사라진 값도 선택돼 있으면 보여 줘야 해제할 수 있다.
  const allOptions = useMemo(() => {
    const known = new Set(options.map(([name]) => name));
    const missing = selected.filter((value) => !known.has(value)).map((value): [string, number] => [value, 0]);
    return [...options, ...missing];
  }, [options, selected]);

  const triggerText = triggerLabel ?? (selected.length === 0
    ? label
    : selected.length === 1 ? selected[0] : `${ selected[0] } 외 ${ selected.length - 1 }`);

  const toggle = (value: string) => {
    onChange(selectedSet.has(value) ? selected.filter((item) => item !== value) : [...selected, value]);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          data-testid={triggerTestId}
          variant="outline"
          aria-haspopup="listbox"
          aria-label={ariaLabel}
          className={cn(
            'min-w-0 h-10 md:h-8 justify-between gap-1 px-2 has-[>svg]:px-2 text-xs font-normal',
            selected.length > 0 && cn(SELECTED_TINT, 'font-medium'),
            className,
          )}
        >
          <span className="truncate">{triggerText}</span>
          <ChevronDown className="size-3.5 opacity-70" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={8}
        className="flex flex-col w-[min(16rem,calc(100vw-16px))] max-h-[min(var(--radix-popover-content-available-height),60dvh)] p-0 overflow-hidden"
      >
        <div className="shrink-0 flex items-center justify-between gap-2 pl-3 pr-1 border-b border-border">
          <span className="text-xs text-gray-2">{`${ label } · ${ selected.length }개 선택`}</span>
          <Button
            variant="link"
            size="xs"
            onClick={() => onChange([])}
            disabled={selected.length === 0}
            className="h-10 md:h-8 px-2"
          >
            {'전체 해제'}
          </Button>
        </div>
        <div
          role="listbox"
          aria-multiselectable="true"
          aria-label={ariaLabel}
          data-testid={optionsTestId}
          className="min-h-0 overflow-y-auto overscroll-contain p-1"
        >
          {allOptions.length === 0 && (
            <p className="px-2 py-3 text-xs text-gray-2">{'선택할 항목이 없습니다.'}</p>
          )}
          {allOptions.map(([name, count]) => {
            const checked = selectedSet.has(name);
            return (
              <button
                key={name}
                type="button"
                role="option"
                aria-selected={checked}
                onClick={() => toggle(name)}
                className="flex w-full items-center gap-2 min-h-10 md:min-h-8 px-2 rounded-sm text-left text-sm text-main hover:bg-accent focus-visible:bg-accent outline-none"
              >
                <span className="min-w-0 flex-1 truncate">{`${ name } (${ count })`}</span>
                {/* 체크 표시는 장식이다. 상태는 aria-selected가 전한다. */}
                <span
                  aria-hidden
                  className={cn(
                    'order-first flex size-4 shrink-0 items-center justify-center rounded-[4px] border',
                    checked ? 'border-primary bg-primary text-white' : 'border-input bg-background',
                  )}
                >
                  {checked && <Check className="size-3" />}
                </span>
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

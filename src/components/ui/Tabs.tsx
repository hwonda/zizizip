'use client';

import { SELECTED_TINT } from '@/constants/styles';
import { cn } from '@/lib/utils';

interface TabsProps<T extends string> {
  tabs: T[];
  activeTab: T;
  onTabChange: (tab: T)=> void;
  className?: string;
  'aria-label'?: string;
}

/** 패널 헤더에 들어가는 작은 세그먼트 탭. */
export default function Tabs<T extends string>({
  tabs,
  activeTab,
  onTabChange,
  className,
  'aria-label': ariaLabel,
}: TabsProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn('flex bg-gray-9 rounded-lg p-0.5 gap-0.5', className)}
    >
      {tabs.map((tab) => {
        const active = activeTab === tab;
        return (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onTabChange(tab)}
            className={cn(
              'flex-1 min-w-14 h-10 md:h-8 px-3 text-sm whitespace-nowrap rounded-md border transition-colors',
              active ? cn(SELECTED_TINT, 'font-bold') : 'border-transparent text-gray-2 hover:text-main',
            )}
          >
            {tab}
          </button>
        );
      })}
    </div>
  );
}

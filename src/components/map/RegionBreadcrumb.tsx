import { cn } from '@/lib/utils';

interface RegionBreadcrumbProps {
  /** [시·도, 시·군·구, 읍·면·동]. null이면 그리지 않는다(실패·바다 등). */
  parts: string[] | null;
  className?: string;
}

/** 지도 중심이 어느 동네인지 보여 주는 알약. 읽기 전용이다. */
export default function RegionBreadcrumb({ parts, className }: RegionBreadcrumbProps) {
  if (!parts || parts.length === 0) return null;
  const text = parts.join(' › ');
  return (
    <p
      data-testid="region-breadcrumb"
      aria-label={`지도 중심: ${ parts.join(' ') }`}
      title={text}
      className={cn(
        'pointer-events-none h-8 inline-flex items-center px-3 rounded-full bg-background/95 border border-gray-8 shadow-md text-xs font-medium text-main whitespace-nowrap overflow-hidden text-ellipsis',
        className,
      )}
    >
      {text}
    </p>
  );
}

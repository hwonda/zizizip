'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { ExtendedLocationData } from '@/types';
import { NoticeSummary } from '@/types/notice';
import { useNoticeDetailQueries, useNoticesQuery } from '@/hooks/queries/useNoticesQuery';
import { usePublicHousingStore } from '@/stores/usePublicHousingStore';
import { usePanelStore } from '@/stores/usePanelStore';
import { changeSelectionProgrammatically, useProfileStore } from '@/stores/useProfileStore';
import { hasNoticeConstraint, isAutoSelectable, noticeMatchesProfile, shouldAutoSelect } from '@/utils/profile';
import { adaptHousing } from '@/utils/adaptNotice';
import { DEAL_TYPES, DealType, getDealType } from '@/utils/noticeCategory';
import { formatSelectionSummary } from '@/utils/selectionSummary';
import { ACCENT_SOLID, SELECTED_TINT } from '@/constants/styles';
import { cn } from '@/lib/utils';
import MultiSelectFilter from '@/components/navigation/MultiSelectFilter';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

// 업로드 데이터셋과 같은 팔레트를 쓴다.
const NOTICE_COLORS = [
  '#9b59b6',
  '#34495e',
  '#e74c3c',
  '#f39c12',
  '#3498db',
  '#2ecc71',
];

const ALL = '전체';

/** 값별 건수를 세어 많은 순으로 돌려준다. 필터 선택지로 쓴다. */
function countBy<T>(items: T[], pick: (item: T)=> string | null): [string, number][] {
  const counts = new Map<string, number>();
  items.forEach((item) => {
    const key = pick(item);
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  });
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

/**
 * 공고별 마커 색을 고정한다.
 * 선택 순서로 색을 주면 앞의 공고를 빼는 순간 뒤 공고들의 색이 밀려 바뀐다.
 * 이미 받은 색은 선택이 풀릴 때까지 유지하고, 새 공고에는 비어 있는 가장 앞 색을 준다.
 */
function useStableColors(ids: string[]) {
  const assignedRef = useRef(new Map<string, number>());

  return useMemo(() => {
    const previous = assignedRef.current;
    const next = new Map<string, number>();
    ids.forEach((id) => {
      const index = previous.get(id);
      if (index !== undefined) next.set(id, index);
    });
    ids.forEach((id) => {
      if (next.has(id)) return;
      const used = new Set(next.values());
      const free = NOTICE_COLORS.findIndex((_, index) => !used.has(index));
      // 팔레트보다 많이 고르면 색을 돌려 쓴다.
      next.set(id, free >= 0 ? free : next.size % NOTICE_COLORS.length);
    });
    assignedRef.current = next;
    return new Map([...next].map(([id, index]) => [id, NOTICE_COLORS[index]]));
  }, [ids]);
}

/** 행의 한 줄 메타 정보: 유형 · 지역 · 접수 기간 */
function noticeMeta(notice: NoticeSummary) {
  const period = notice.start_date || notice.end_date
    ? `${ notice.start_date ?? '-' } ~ ${ notice.end_date ?? '-' }`
    : null;
  return [notice.notice_type, notice.region, period].filter(Boolean).join(' · ');
}

function StatusBadge({ status }: { status: string | null }) {
  if (!status) return null;
  return (
    <Badge variant="secondary" className={cn(SELECTED_TINT, 'border-accent-1/40')}>
      {status}
    </Badge>
  );
}

/** 설문의 대상·지역과 맞는 공고 표시. 자격 판정이 아니라 '조건에 맞는' 후보라는 뜻이다. */
function MatchBadge() {
  return (
    <Badge data-testid="lh-match-badge" className={cn(ACCENT_SOLID, 'border-transparent')}>
      {'내 조건'}
    </Badge>
  );
}

function SourceLink({ url }: { url: string | null }) {
  if (!url) return null;
  // 행 높이를 늘리지 않으면서 모바일 터치 영역 40px을 확보하려고 음수 여백을 쓴다.
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="ml-auto inline-flex items-center min-h-10 -my-2.5 md:min-h-0 md:my-0 px-1 -mr-1 text-xs text-accent-text hover:underline"
      onClick={(e) => e.stopPropagation()}
    >
      {'원문 보기'}
    </a>
  );
}

interface LHSidebarProps {
  onDataUploaded?: (data: ExtendedLocationData[])=> void;
  /** 주택 필터까지 거친 지도 위 위치 수. 합계 줄의 '지도 M호'에 쓴다. */
  mapCount: number;
}

export default function LHSidebar({ onDataUploaded, mapCount }: LHSidebarProps) {
  const [dealType, setDealType] = useState<DealType | typeof ALL>(ALL);
  const [types, setTypes] = useState<string[]>([]);
  const [regions, setRegions] = useState<string[]>([]);
  const [listOnlyOpen, setListOnlyOpen] = useState(false);

  const { lhView: view, setLhView: setView } = usePanelStore();
  const { data, isLoading, isFetching, error } = useNoticesQuery();
  const { selectedLH, toggleSelection, selectAll, clearSelections } = usePublicHousingStore();

  const notices = useMemo(() => data?.items ?? [], [data]);

  const profile = useProfileStore((state) => state.profile);
  const autoSelectRequest = useProfileStore((state) => state.autoSelectRequest);
  const requestFit = useProfileStore((state) => state.requestFit);
  const setHousingLoading = useProfileStore((state) => state.setHousingLoading);
  const settleMatch = useProfileStore((state) => state.settleMatch);
  const setLhActive = useProfileStore((state) => state.setLhActive);

  // 대상·지역이 맞는 공고. '내 조건' 표시와 정렬에 쓴다. 조건이 하나도 없으면 표시하지 않는다.
  const matchedIds = useMemo(() => {
    if (!profile || !hasNoticeConstraint(profile)) return new Set<string>();
    return new Set(notices.filter((notice) => noticeMatchesProfile(notice, profile)).map((notice) => notice.pan_id));
  }, [notices, profile]);

  const typeOptions = useMemo(() => countBy(notices, (notice) => notice.notice_type), [notices]);
  const regionOptions = useMemo(() => countBy(notices, (notice) => notice.region), [notices]);

  // 한 필터 안에서는 OR(고른 지역 중 하나), 필터끼리는 AND.
  const visible = useMemo(() => notices.filter((notice) => (
    (dealType === ALL || getDealType(notice) === dealType)
    && (types.length === 0 || (notice.notice_type !== null && types.includes(notice.notice_type)))
    && (regions.length === 0 || (notice.region !== null && regions.includes(notice.region)))
  )), [notices, dealType, types, regions]);

  // 주택이 파싱된 공고만 지도에 띄울 수 있다. 나머지는 목록만 보여 준다.
  // 각 묶음 안에서 '내 조건'에 맞는 공고를 앞으로 올린다(나머지 순서는 그대로).
  const byMatch = useMemo(() => (a: NoticeSummary, b: NoticeSummary) => (
    Number(matchedIds.has(b.pan_id)) - Number(matchedIds.has(a.pan_id))
  ), [matchedIds]);
  const mappable = useMemo(
    () => visible.filter((notice) => notice.unit_count > 0).sort(byMatch),
    [visible, byMatch],
  );
  const listOnly = useMemo(
    () => visible.filter((notice) => notice.unit_count === 0).sort(byMatch),
    [visible, byMatch],
  );

  // 필터로 목록에서 가려진 공고도 선택돼 있으면 지도에 남긴다. 필터는 목록을 좁히는 용도다.
  const selectedIds = useMemo(
    () => notices
      .filter((notice) => notice.unit_count > 0 && selectedLH.has(notice.pan_id))
      .map((notice) => notice.pan_id),
    [notices, selectedLH],
  );
  const allVisibleSelected = mappable.length > 0 && mappable.every((notice) => selectedLH.has(notice.pan_id));

  const colors = useStableColors(selectedIds);
  const { details, isLoading: isLoadingHousing } = useNoticeDetailQueries(selectedIds);

  const locations = useMemo(() => {
    return details.flatMap(({ notice, housing }) => adaptHousing(housing, {
      id: notice.pan_id,
      name: notice.name,
      color: colors.get(notice.pan_id) ?? NOTICE_COLORS[0],
    }));
  }, [details, colors]);

  // 지도에 실제로 올라온 공고. '선택한 공고' 목록과 범례가 된다.
  const onMap = useMemo(() => details.filter(({ housing }) => housing.length > 0), [details]);

  useEffect(() => {
    if (!onDataUploaded) return;
    onDataUploaded(locations);
    window.dispatchEvent(new CustomEvent('locationDataUpdated', { detail: locations }));
  }, [locations, onDataUploaded]);

  // 설문 제출(또는 제출한 적 있는 사용자의 재방문) 때 맞춤 공고로 선택을 바꾼다.
  // 공고 목록을 가진 이 컴포넌트가 처리하고, 목록이 아직 없으면 도착한 뒤에 처리한다.
  const handledRequestRef = useRef(0);
  // 자동 선택을 반영했고 아직 주택 도착을 기다리는 중인지
  const awaitingSettleRef = useRef(false);
  useEffect(() => {
    // 목록이 비어 있어도 '도착했다'면 처리한다(맞는 공고 0건도 결과다).
    // 그사이 지웠거나 선택을 손댔으면(shouldAutoSelect가 false) 하지 않는다.
    if (autoSelectRequest === handledRequestRef.current || !profile || !shouldAutoSelect(profile) || !data) return;
    handledRequestRef.current = autoSelectRequest;
    const ids = notices.filter((notice) => isAutoSelectable(notice, profile)).map((notice) => notice.pan_id);
    changeSelectionProgrammatically(() => selectAll('LH', ids));
    setView('selected');
    awaitingSettleRef.current = true;
  }, [autoSelectRequest, profile, data, notices, selectAll, setView]);

  useEffect(() => {
    setHousingLoading(isLoadingHousing);
  }, [isLoadingHousing, setHousingLoading]);

  // 화면의 선택이 스토어의 최신 선택을 따라잡고 그 주택이 다 오면 요약을 풀고 지도를 맞춘다.
  // 선택을 바꾼 바로 그 effect 차례에는 selectedIds가 아직 예전 값이라 여기서 걸러진다.
  // 그사이 사용자가 선택을 또 바꿔도 최신 선택 기준으로 끝나므로 로딩에 갇히지 않는다.
  useEffect(() => {
    if (!awaitingSettleRef.current || isLoadingHousing || details.length < selectedIds.length) return;
    const latest = usePublicHousingStore.getState().selectedLH;
    const latestIds = notices.filter((notice) => notice.unit_count > 0 && latest.has(notice.pan_id));
    if (latestIds.length !== selectedIds.length || latestIds.some((notice) => !selectedIds.includes(notice.pan_id))) return;
    awaitingSettleRef.current = false;
    settleMatch(locations);
    if (selectedIds.length > 0) requestFit();
  }, [isLoadingHousing, details, selectedIds, notices, locations, requestFit, settleMatch]);

  useEffect(() => {
    setLhActive(true);
    return () => setLhActive(false);
  }, [setLhActive]);

  const hasActiveFilter = dealType !== ALL || types.length > 0 || regions.length > 0;

  const resetFilters = () => {
    setDealType(ALL);
    setTypes([]);
    setRegions([]);
  };

  const handleSelectAll = () => {
    if (allVisibleSelected) {
      clearSelections('LH');
    } else {
      selectAll('LH', mappable.map((notice) => notice.pan_id));
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-10" role="status" aria-label="LH 공고 불러오는 중">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-accent-1" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4">
        <p className="text-error text-sm font-medium">{'LH 공고를 불러오지 못했습니다.'}</p>
        <p className="text-gray-2 text-xs mt-1">{error.message}</p>
      </div>
    );
  }

  const viewTabClass = (active: boolean) => cn(
    'inline-flex items-center gap-1.5 h-10 px-2 -mb-px text-sm border-b-2 transition-colors',
    active ? 'border-accent-1 text-accent-text font-bold' : 'border-transparent text-gray-2 hover:text-main',
  );

  const filterChip = (value: string, onRemove: ()=> void) => (
    <span
      key={value}
      data-testid="lh-filter-chip"
      className={cn('inline-flex items-center gap-0.5 h-10 md:h-7 max-w-full pl-2.5 pr-0.5 rounded-full border text-xs', SELECTED_TINT)}
    >
      <span className="truncate">{value}</span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`${ value } 필터 해제`}
        className="flex items-center justify-center size-10 md:size-6 -mr-0.5 md:mr-0 rounded-full hover:bg-accent-1/15"
      >
        <X className="size-3.5" />
      </button>
    </span>
  );

  return (
    <div className="min-h-0 flex flex-col">
      {/* 하위 화면 전환: 공고 찾기 / 선택한 공고 */}
      <div role="tablist" aria-label="LH 공고 보기" className="shrink-0 flex items-center gap-2 px-3 border-b border-gray-8">
        <button
          type="button"
          role="tab"
          data-testid="lh-view-browse"
          aria-selected={view === 'browse'}
          onClick={() => setView('browse')}
          className={viewTabClass(view === 'browse')}
        >
          {'공고 찾기'}
        </button>
        <button
          type="button"
          role="tab"
          data-testid="lh-view-selected"
          aria-selected={view === 'selected'}
          onClick={() => setView('selected')}
          className={viewTabClass(view === 'selected')}
        >
          {'선택한 공고'}
          <span
            className={cn(
              'inline-flex items-center justify-center min-w-5 h-5 px-1 rounded-full border text-xs',
              onMap.length > 0 ? SELECTED_TINT : 'border-transparent bg-gray-9 text-gray-2',
            )}
          >
            {onMap.length}
          </span>
        </button>
        <span className="ml-auto text-xs text-gray-2" aria-live="polite">
          {isFetching || isLoadingHousing ? '불러오는 중...' : `전체 ${ notices.length }건`}
        </span>
      </div>

      {view === 'browse' ? (
        // 필터까지 함께 스크롤해 좁은 바텀시트에서도 목록이 최대한 보이게 한다.
        <div className="min-h-0 overflow-y-auto overscroll-contain">
          <div className="px-3 pt-2 pb-1 space-y-2">
            <ToggleGroup
              type="single"
              variant="outline"
              value={dealType}
              // 이미 고른 항목을 다시 누르면 빈 값이 온다. 세그먼트 버튼이라 선택 해제는 막는다.
              onValueChange={(value) => value && setDealType(value as DealType | typeof ALL)}
              aria-label="거래 유형"
              className="w-full"
            >
              {[ALL, ...DEAL_TYPES].map((option) => (
                <ToggleGroupItem
                  key={option}
                  value={option}
                  className="flex-1 shrink px-0 h-10 md:h-8 text-xs text-gray-2 data-[state=on]:bg-accent-tint data-[state=on]:text-accent-text data-[state=on]:font-bold data-[state=on]:border-accent-1"
                >
                  {option}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>

            <div className="flex items-center gap-2">
              <MultiSelectFilter
                label="지역"
                ariaLabel="지역"
                options={regionOptions}
                selected={regions}
                onChange={setRegions}
                triggerTestId="lh-region-select"
                optionsTestId="lh-region-options"
                className="flex-1"
              />
              <MultiSelectFilter
                label="유형"
                ariaLabel="공고 유형"
                options={typeOptions}
                selected={types}
                onChange={setTypes}
                triggerTestId="lh-type-select"
                optionsTestId="lh-type-options"
                className="flex-1"
              />
            </div>

            {hasActiveFilter && (
              <div className="flex flex-wrap items-center gap-1.5">
                {regions.map((value) => filterChip(value, () => setRegions(regions.filter((item) => item !== value))))}
                {types.map((value) => filterChip(value, () => setTypes(types.filter((item) => item !== value))))}
                <Button
                  data-testid="lh-filter-reset"
                  variant="ghost"
                  size="xs"
                  onClick={resetFilters}
                  className="h-10 md:h-7 px-2 text-gray-1"
                >
                  {'초기화'}
                </Button>
              </div>
            )}
          </div>

          {notices.length === 0 ? (
            <p className="text-gray-2 text-sm px-3 py-6 text-center">
              {'모집 중인 LH 공고가 없습니다.'}
            </p>
          ) : visible.length === 0 ? (
            <p className="text-gray-2 text-sm px-3 py-6 text-center">{'조건에 맞는 공고가 없습니다. 필터를 바꿔 보세요.'}</p>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 pl-3 pr-2 h-8">
                <span className="text-xs font-semibold text-gray-1">{`지도에 표시 가능 ${ mappable.length }건`}</span>
                {mappable.length > 0 && (
                  <Button
                    variant="link"
                    size="xs"
                    onClick={handleSelectAll}
                    className="h-10 md:h-7 px-1"
                  >
                    {allVisibleSelected ? '전체 해제' : '전체 선택'}
                  </Button>
                )}
              </div>

              <ul data-testid="lh-mappable-list" className="divide-y divide-gray-9 border-y border-gray-9">
                {mappable.length === 0 && (
                  <li className="text-gray-2 text-xs px-3 py-4 text-center">{'조건에 맞는 공고 중 지도에 띄울 수 있는 공고가 없습니다.'}</li>
                )}
                {mappable.map((notice) => {
                  const selected = selectedLH.has(notice.pan_id);
                  const matched = matchedIds.has(notice.pan_id);
                  return (
                    <li key={notice.pan_id}>
                      <label
                        data-testid="lh-notice"
                        data-match={matched ? 'true' : undefined}
                        className={cn(
                          'flex gap-3 px-3 py-1.5 md:py-2 cursor-pointer transition-colors',
                          selected ? 'bg-accent-tint' : 'hover:bg-gray-10',
                        )}
                      >
                        <Checkbox
                          checked={selected}
                          onCheckedChange={() => toggleSelection('LH', notice.pan_id)}
                          aria-label={notice.name}
                          className="mt-0.5"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium leading-[1.3] text-main line-clamp-2 break-keep">{notice.name}</p>
                          {/* 모바일은 바텀시트에 3행 이상 보이도록 메타를 배지 줄에 합치고, 데스크톱은 한 줄 더 쓴다. */}
                          <p className="hidden md:block mt-0.5 text-xs text-gray-2 truncate">{noticeMeta(notice)}</p>
                          <div className="mt-1 flex items-center gap-1.5 h-5 min-w-0">
                            {matched && <MatchBadge />}
                            <StatusBadge status={notice.status} />
                            <Badge variant="secondary">{`주택 ${ notice.unit_count }건`}</Badge>
                            <span className="md:hidden min-w-0 flex-1 truncate text-xs text-gray-2">{noticeMeta(notice)}</span>
                            <SourceLink url={notice.dtl_url} />
                          </div>
                        </div>
                      </label>
                    </li>
                  );
                })}
              </ul>

              {/* 주택 목록이 없는 공고는 지도에 띄울 것이 없어 접어 둔다. */}
              {listOnly.length > 0 && (
                <Collapsible open={listOnlyOpen} onOpenChange={setListOnlyOpen} className="pb-2">
                  <CollapsibleTrigger asChild>
                    <button
                      data-testid="lh-listonly-toggle"
                      className="flex w-full items-center justify-between min-h-10 md:min-h-9 px-3 text-xs font-semibold text-gray-1 hover:text-main"
                    >
                      {`목록만 있는 공고 ${ listOnly.length }건`}
                      <ChevronDown className={cn('size-4 transition-transform', listOnlyOpen && 'rotate-180')} />
                    </button>
                  </CollapsibleTrigger>
                  <CollapsibleContent asChild>
                    <ul data-testid="lh-listonly-list" className="divide-y divide-gray-9 border-y border-gray-9">
                      {listOnly.map((notice) => (
                        <li
                          key={notice.pan_id}
                          data-testid="lh-notice"
                          data-match={matchedIds.has(notice.pan_id) ? 'true' : undefined}
                          className="px-3 py-2"
                        >
                          <p className="text-sm leading-[1.3] text-sub line-clamp-2 break-keep">{notice.name}</p>
                          <p className="mt-0.5 text-xs text-gray-2 truncate">{noticeMeta(notice)}</p>
                          <div className="mt-1 flex items-center gap-1.5 h-5">
                            {matchedIds.has(notice.pan_id) && <MatchBadge />}
                            <StatusBadge status={notice.status} />
                            <SourceLink url={notice.dtl_url} />
                          </div>
                        </li>
                      ))}
                    </ul>
                  </CollapsibleContent>
                </Collapsible>
              )}
            </>
          )}
        </div>
      ) : (
        <div data-testid="lh-selected-list" className="min-h-0 flex flex-col">
          {onMap.length === 0 ? (
            <div className="px-4 py-8 text-center space-y-3">
              <p className="text-sm text-gray-1">
                {isLoadingHousing ? '주택 정보를 불러오는 중...' : '아직 지도에 올린 공고가 없습니다.'}
              </p>
              <Button variant="outline" onClick={() => setView('browse')} className="h-10 md:h-8">
                {'공고 찾기로 가기'}
              </Button>
            </div>
          ) : (
            <>
              <div className="shrink-0 flex items-center justify-between gap-2 pl-3 pr-2 h-10">
                <span className="text-xs font-semibold text-gray-1">{formatSelectionSummary(onMap.length, mapCount)}</span>
                <Button
                  data-testid="lh-selected-clear"
                  variant="link"
                  size="xs"
                  onClick={() => clearSelections('LH')}
                  className="h-10 md:h-7 px-1"
                >
                  {'전체 해제'}
                </Button>
              </div>
              <ul className="min-h-0 overflow-y-auto overscroll-contain divide-y divide-gray-9 border-t border-gray-9">
                {onMap.map(({ notice }) => (
                  <li key={notice.pan_id} data-testid="lh-selected-item" className="flex items-center gap-3 pl-3 pr-1 py-2">
                    {/* 지도 마커와 같은 색. 목록이 곧 범례가 된다. */}
                    <span
                      aria-hidden
                      className="size-3 shrink-0 rounded-full ring-1 ring-gray-5"
                      style={{ backgroundColor: colors.get(notice.pan_id) }}
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium leading-[1.3] text-main line-clamp-2 break-keep">{notice.name}</p>
                      <div className="mt-1 flex items-center gap-1.5 h-5">
                        <Badge variant="secondary">{`주택 ${ notice.unit_count }건`}</Badge>
                        <SourceLink url={notice.dtl_url} />
                      </div>
                    </div>
                    <Button
                      data-testid="lh-selected-remove"
                      variant="ghost"
                      size="icon-lg"
                      onClick={() => toggleSelection('LH', notice.pan_id)}
                      aria-label="선택 해제"
                      className="shrink-0 text-gray-1 md:size-8"
                    >
                      <X />
                    </Button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}

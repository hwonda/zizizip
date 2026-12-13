'use client';

import { useEffect, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { useNoticesQuery } from '@/hooks/queries/useNoticesQuery';
import { useFilterStore } from '@/stores/useFilterStore';
import { usePublicHousingStore } from '@/stores/usePublicHousingStore';
import { shouldAutoSelect } from '@/utils/profile';
import { useProfileStore } from '@/stores/useProfileStore';
import { ExtendedLocationData } from '@/types';
import { bestRelaxation, RELAX_LABELS, withoutConstraint } from '@/utils/relaxHint';

interface MatchSummaryProps {
  /** 선택한 공고에서 받은 전체 주택 */
  locations: ExtendedLocationData[];
  /** 필터를 통과해 지도에 보이는 주택 */
  shown: ExtendedLocationData[];
}

/**
 * 맞춤 설정이 있으면 '조건에 맞는 주택 N호 · 공고 M건'을 보여 준다.
 * 0호면 조건을 하나씩 빼 보고 가장 많이 늘어나는 조건을 빼자고 제안한다.
 * 자격 판정이 아니므로 '신청 가능' 같은 표현은 쓰지 않는다.
 */
export default function MatchSummary({ locations, shown }: MatchSummaryProps) {
  const {
    profile,
    hydrated,
    housingLoading,
    matchPending,
    settledLocations,
    clearSettledLocations,
    lhActive,
    openDialog,
  } = useProfileStore();
  // 자동 선택 결과가 이 컴포넌트의 props까지 내려왔는지
  const awaitingProps = settledLocations !== null && settledLocations !== locations;
  useEffect(() => {
    if (settledLocations !== null && settledLocations === locations) clearSettledLocations();
  }, [settledLocations, locations, clearSettledLocations]);
  const selectedCount = usePublicHousingStore((state) => state.selectedLH.size);
  // 같은 쿼리 키라 LH 목록과 캐시를 나눠 쓴다(추가 요청 없음).
  const { isLoading: noticesLoading, error: noticesError } = useNoticesQuery();
  const filterState = useFilterStore();

  const noticeCount = useMemo(() => new Set(shown.map((location) => location.datasetId)).size, [shown]);
  const relax = useMemo(
    () => (shown.length === 0 && locations.length > 0 ? bestRelaxation(locations, filterState) : null),
    [shown, locations, filterState],
  );

  // 업로드 탭에서는 지도 데이터가 LH가 아니므로 숨긴다.
  if (!hydrated || !profile || !lhActive) return null;
  // 자동 선택을 쓰지 않는 상태(선택을 손댄 뒤 재방문 등)에서 고른 공고가 없으면 '0호'는 오해라 숨긴다.
  // 자동 선택을 쓰는 중이면 맞는 공고가 0건이어도 결과로 보여 준다(조건 다시 설정 안내).
  if (selectedCount === 0 && !shouldAutoSelect(profile)) return null;

  // 공고 목록 도착 → 자동 선택 반영 → 주택 도착까지는 숫자를 띄우지 않는다(이전 선택 기준의 틀린 값 방지).
  const loading = !noticesError && (noticesLoading || matchPending || awaitingProps || housingLoading);

  const applyRelax = () => {
    if (relax) useFilterStore.setState(withoutConstraint(filterState, relax.key));
  };

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 md:px-0">
      <p
        data-testid="match-summary"
        aria-live="polite"
        className="inline-flex items-center h-8 px-3 rounded-full bg-background/95 shadow-md border border-gray-8 text-xs font-semibold text-main"
      >
        {noticesError
          ? 'LH 공고를 불러오지 못했습니다.'
          : loading ? '맞춤 결과를 불러오는 중...' : `조건에 맞는 주택 ${ shown.length }호 · 공고 ${ noticeCount }건`}
      </p>
      {!loading && !noticesError && shown.length === 0 && (
        <div
          data-testid="match-relax-hint"
          className="inline-flex items-center gap-1 min-h-8 pl-3 pr-1 rounded-full bg-background/95 shadow-md border border-gray-8 text-xs text-sub"
        >
          {relax ? (
            <>
              <span>{`${ RELAX_LABELS[relax.key] } 조건을 빼면 ${ relax.count }호를 볼 수 있어요`}</span>
              <Button variant="link" size="xs" onClick={applyRelax} className="h-10 md:h-7 px-2">
                {'빼기'}
              </Button>
            </>
          ) : (
            <>
              <span>{'조건에 맞는 주택이 없어요'}</span>
              <Button variant="link" size="xs" onClick={openDialog} className="h-10 md:h-7 px-2">
                {'조건 다시 설정'}
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

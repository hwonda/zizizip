'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
// import DebugSidebar from '@/components/navigation/DebugSidebar';
import { ExtendedLocationData } from '@/types';
import Logo from '@/components/icons/Logo';
import MapAttribution from '@/components/map/MapAttribution';
import UploadSidebar from '@/components/navigation/UploadSidebar';
import LHSidebar from '@/components/navigation/LHSidebar';
import Tabs from '@/components/ui/Tabs';
import { Button } from '@/components/ui/button';
import { usePanelStore } from '@/stores/usePanelStore';
import { formatSelectionSummary } from '@/utils/selectionSummary';

interface NavigationWrapperProps {
  showAllMarkers: boolean;
  showDebugInfo: boolean;
  onToggleMarkers: ()=> void;
  onToggleDebugInfo: ()=> void;
  onDataUploaded: (data: ExtendedLocationData[])=> void;
  /** 사이드바가 올린 위치 전체. 선택한 공고(데이터셋) 수를 센다. */
  loadedLocations: ExtendedLocationData[];
  /** 주택 필터까지 거쳐 지금 지도에 찍힌 위치들. '지도 M호'에 쓴다. */
  mapLocations: ExtendedLocationData[];
  /** 모바일에서 시트 바로 위(왼쪽)에 붙일 요소. 현재 지역 알약을 둔다. */
  sheetAccessory?: React.ReactNode;
}

// 공공기관 탭이 앞에 오고 업로드가 그 옆에 붙는다. SH·GH는 여기에 이어서 추가한다.
type TabType = 'LH' | '업로드';

const TABS: TabType[] = ['LH', '업로드'];

export default function NavigationWrapper({
  // showAllMarkers,
  // showDebugInfo,
  // onToggleMarkers,
  // onToggleDebugInfo,
  onDataUploaded,
  loadedLocations,
  mapLocations,
  sheetAccessory,
}: NavigationWrapperProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabType>('LH');
  const { isOpen, togglePanel, setIsOpen, setLhView } = usePanelStore();

  // 선택 수는 지도에 실제로 올라온 공고(데이터셋) 수로 센다.
  // 스토어의 선택 목록에는 목록 갱신으로 지도에서 빠진 공고가 남아 있을 수 있다.
  const selectedCount = useMemo(
    () => new Set(loadedLocations.map((location) => location.datasetId)).size,
    [loadedLocations],
  );

  const summary = selectedCount > 0
    ? formatSelectionSummary(selectedCount, mapLocations.length)
    : activeTab === 'LH' ? '공고를 선택하세요' : '파일을 올리거나 선택하세요';

  // 접힌 요약을 누르면 펼치면서, 고른 공고가 있으면 바로 '선택한 공고'를 보여 준다.
  const handleSummaryClick = () => {
    setIsOpen(true);
    if (activeTab === 'LH' && selectedCount > 0) setLhView('selected');
  };

  return (
    <>
      {/* 모바일 로고. 패널이 바텀시트가 되므로 왼쪽 위에 작게 따로 띄운다. */}
      <button
        onClick={() => router.push('/')}
        className="md:hidden absolute left-3 top-3 z-30 flex items-center gap-1.5 h-10 px-2.5 rounded-lg bg-background/90 shadow-lg"
        aria-label="지지집 홈으로"
      >
        <Logo idSuffix="mobile" />
        <span className="font-bold text-sub">{'지지집'}</span>
      </button>

      {/* 접어도 사이드바를 언마운트하지 않는다. LHSidebar가 지도 데이터와 조회 상태를 쥐고 있다. */}
      <section
        data-testid="panel"
        aria-label="공고 패널"
        className="fixed inset-x-0 bottom-0 z-40 flex flex-col max-h-[70dvh] pb-[env(safe-area-inset-bottom)] bg-background border-t border-gray-8 rounded-t-2xl shadow-[0_-4px_16px_rgba(0,0,0,0.15)] md:absolute md:inset-x-auto md:bottom-auto md:left-4 md:top-4 md:w-80 md:max-h-[calc(100dvh-2rem)] md:pb-0 md:border md:rounded-2xl md:shadow-xl"
      >
        {/* 지도 출처 표기. 모바일은 시트 바로 위에 붙여 시트 높이가 바뀌어도 가리지 않는다. */}
        <div className="md:hidden absolute bottom-full right-2 mb-2 max-w-[60%] pointer-events-none">
          <MapAttribution compact />
        </div>
        {/* CI는 오른쪽, 이 자리는 왼쪽이라 서로 겹치지 않는다. */}
        {sheetAccessory && (
          <div className="md:hidden absolute bottom-full left-2 mb-2 max-w-[calc(100%-130px)] flex pointer-events-none">
            {sheetAccessory}
          </div>
        )}

        {/* 데스크톱 로고 블록 */}
        <button
          onClick={() => router.push('/')}
          className="hidden md:flex shrink-0 items-center gap-2 px-4 pt-3 text-left"
        >
          <Logo idSuffix="panel" />
          <span className="flex flex-col min-w-0 font-bold text-sub">
            {'지지집'}
            <span className="text-xs font-normal text-gray-2 leading-tight break-keep">{'엑셀로 된 부동산 정보를 지도에 표출하세요'}</span>
          </span>
        </button>

        {/* 헤더 한 줄: 펼치면 탭 전환, 접으면 요약. 오른쪽 끝은 접기 버튼. */}
        <div className="shrink-0 flex items-center gap-2 px-3 py-1 min-h-12 md:min-h-0 md:py-2 md:px-4">
          <button
            type="button"
            data-testid="panel-summary"
            aria-live="polite"
            onClick={handleSummaryClick}
            className={`${ isOpen ? 'hidden' : 'flex' } items-center flex-1 min-w-0 min-h-10 text-left text-sm font-medium text-sub md:flex-none md:min-h-8 md:rounded-full md:bg-gray-9 md:px-3 md:text-xs md:hover:bg-gray-8`}
          >
            <span className="truncate">{summary}</span>
          </button>

          <Tabs
            tabs={TABS}
            activeTab={activeTab}
            onTabChange={setActiveTab}
            aria-label="데이터 출처"
            className={isOpen ? 'flex' : 'hidden'}
          />

          <Button
            data-testid="panel-toggle"
            variant="ghost"
            size="icon-lg"
            onClick={togglePanel}
            aria-expanded={isOpen}
            aria-controls="panel-body"
            aria-label={isOpen ? '패널 접기' : '패널 펼치기'}
            className="ml-auto md:size-8"
          >
            {/* 바텀시트는 위로 펼치고, 데스크톱 패널은 아래로 펼친다. */}
            {isOpen ? (
              <>
                <ChevronDown className="md:hidden" />
                <ChevronUp className="hidden md:block" />
              </>
            ) : (
              <>
                <ChevronUp className="md:hidden" />
                <ChevronDown className="hidden md:block" />
              </>
            )}
          </Button>
        </div>

        {/* 탭이 바뀌면 사이드바가 언마운트되므로 지도에는 활성 탭의 데이터만 남는다. */}
        <div
          id="panel-body"
          className={`${ isOpen ? 'flex' : 'hidden' } min-h-0 flex-col border-t border-gray-8`}
        >
          {activeTab === 'LH' && (
            <LHSidebar onDataUploaded={onDataUploaded} mapCount={mapLocations.length} />
          )}
          {activeTab === '업로드' && (
            <div className="min-h-0 overflow-y-auto overscroll-contain">
              <UploadSidebar onDataUploaded={onDataUploaded} />
            </div>
          )}
        </div>

        {/* <DebugSidebar
          showAllMarkers={showAllMarkers}
          showDebugInfo={showDebugInfo}
          onToggleMarkers={onToggleMarkers}
          onToggleDebugInfo={onToggleDebugInfo}
          /> */}
      </section>
    </>
  );
}

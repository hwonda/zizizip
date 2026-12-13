'use client';

import { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { ExtendedLocationData, LocationGroup } from '@/types';
import Map from 'ol/Map';
import VectorSource from 'ol/source/Vector';

import { mapPageMetadata } from '@/constants/metadata';
import NavigationWrapper from '@/components/navigation/NavigationWrapper';
import MapContainer from '@/components/map/MapContainer';
import MapView from '@/components/map/MapView';
import MarkerManager from '@/components/map/MarkerManager';
import PopupOverlay from '@/components/map/popup/PopupOverlay';
import DebugPanel from '@/components/map/DebugPanel';
import MapControlButtons from '@/components/map/MapControlButtons';
import { useFilterStore } from '@/stores/useFilterStore';
import { filterLocations, extractHouseTypes } from '@/utils/filterLocations';
import { usePanelStore } from '@/stores/usePanelStore';
import { isMobileViewport, useIsMobile } from '@/hooks/useIsMobile';
import { useProfileSync } from '@/hooks/useProfileSync';
import { useRegionBreadcrumb } from '@/hooks/useRegionBreadcrumb';
import { useProfileStore } from '@/stores/useProfileStore';
import { LabelMode } from '@/utils/marker/priceLabel';
import FilterChipBar from '@/components/map/chips/FilterChipBar';
import MatchSummary from '@/components/map/chips/MatchSummary';
import RegionBreadcrumb from '@/components/map/RegionBreadcrumb';
import MapAttribution from '@/components/map/MapAttribution';
import OnboardingDialog from '@/components/onboarding/OnboardingDialog';
import { boundingExtent } from 'ol/extent';
import { fromLonLat } from 'ol/proj';
import { groupLocationsByCoordinates } from '@/utils/marker/markerGrouping';

/** 팝업에 담긴 주택 구성이 바뀌었는지 비교하는 키 */
function unitSignature(group: LocationGroup): string {
  return group.units
    .map((unit) => `${ unit.datasetId }|${ unit.building ?? '' }|${ unit.unit ?? '' }`)
    .join(',');
}
// import NoticePopup from '@/components/common/NoticePopup';

export default function MapPageClient() {
  // 지도 상태
  const mapRef = useRef<Map | null>(null);
  const vectorSourceRef = useRef<VectorSource | null>(null);

  // UI 상태
  const [showAllMarkers, setShowAllMarkers] = useState(true);
  const [showDebugInfo, setShowDebugInfo] = useState(false);
  const [labelMode, setLabelMode] = useState<LabelMode>('price');
  // 지역 알약 훅이 지도 준비를 알아채도록 ref와 별개로 상태에도 둔다.
  const [map, setMap] = useState<Map | null>(null);
  const isMobile = useIsMobile();

  // 맞춤 설정(localStorage)과 주택 필터를 묶는다.
  useProfileSync();
  const fitRequest = useProfileStore((state) => state.fitRequest);

  // 데이터 상태
  const [locations, setLocations] = useState<ExtendedLocationData[]>([]);
  const [selectedLocationGroup, setSelectedLocationGroup] = useState<LocationGroup | null>(null);

  // 필터 상태
  const filterState = useFilterStore();
  const { setAvailableHouseTypes } = filterState;

  // 필터링된 위치 데이터
  const filteredLocations = useMemo(() => {
    return filterLocations(locations, filterState);
  }, [locations, filterState]);

  // 모바일에서 펼친 바텀시트가 팝업 카드를 가리지 않도록, 마커를 고르면 시트를 접는다.
  const { isOpen: isPanelOpen, setIsOpen: setPanelOpen } = usePanelStore();
  const handleMarkerClick = useCallback((group: LocationGroup | null) => {
    // 열려 있는 팝업의 마커를 다시 누르면 닫는다.
    setSelectedLocationGroup((current) => (group && current?.id === group.id ? null : group));
    if (group && isMobileViewport()) setPanelOpen(false);
  }, [setPanelOpen]);

  // 공고를 해제하거나 필터가 바뀌어 팝업의 주택이 지도에서 빠지면 팝업도 닫는다.
  // 같은 자리에 다른 공고의 주택이 남아 있으면 남은 것만 보이게 바꾼다.
  useEffect(() => {
    setSelectedLocationGroup((current) => {
      if (!current) return current;
      const fresh = groupLocationsByCoordinates(filteredLocations).find((group) => group.id === current.id);
      if (!fresh) return null;
      return unitSignature(fresh) === unitSignature(current) ? current : fresh;
    });
  }, [filteredLocations]);

  // 반대로 모바일에서 시트를 다시 펼치면 그 아래 깔릴 팝업을 닫는다.
  useEffect(() => {
    if (isPanelOpen && isMobileViewport()) setSelectedLocationGroup(null);
  }, [isPanelOpen]);

  // 지도 초기화 핸들러 (useCallback으로 메모이제이션)
  const handleMapInitialized = useCallback((map: Map, vectorSource: VectorSource) => {
    mapRef.current = map;
    vectorSourceRef.current = vectorSource;
    setMap(map);
  }, []);

  const breadcrumb = useRegionBreadcrumb(map);

  // 설문 제출 뒤 맞춤 공고의 주택이 다 오면, 지금 보이는(필터를 통과한) 주택에 지도를 맞춘다.
  // 패널·칩 바에 가리지 않게 그쪽 여백을 더 준다.
  const filteredRef = useRef(filteredLocations);
  filteredRef.current = filteredLocations;
  useEffect(() => {
    if (fitRequest === 0 || !mapRef.current) return;
    const points = filteredRef.current
      .filter((location) => location.lat && location.lon)
      .map((location) => fromLonLat([location.lon!, location.lat!]));
    if (points.length === 0) return;
    const mobile = isMobileViewport();
    const height = mapRef.current.getSize()?.[1] ?? 800;
    mapRef.current.getView().fit(boundingExtent(points), {
      padding: mobile ? [130, 40, Math.round(height * 0.45), 40] : [120, 140, 60, 380],
      maxZoom: 15,
      duration: 400,
    });
  }, [fitRequest]);

  // 데이터 업로드 핸들러 (useCallback으로 메모이제이션)
  const handleDataUploaded = useCallback((data: ExtendedLocationData[]) => {
    setLocations(data);
  }, []);

  // 위치 데이터가 변경되면 주택유형 목록 업데이트
  useEffect(() => {
    if (locations.length > 0) {
      const houseTypes = extractHouseTypes(locations);
      setAvailableHouseTypes(houseTypes);
    }
  }, [locations, setAvailableHouseTypes]);

  // 공지사항 내용 정의
  // const notices = [
  //   {
  //     id: 'notice-2025-12-03',
  //     title: '공지사항',
  //     content: (
  //       <div className="space-y-1">
  //         <p className="text-lg text-main mb-1">
  //           {'서비스 점검 안내'}
  //         </p>
  //         <p className="text-gray-1">
  //           {'점검 일정 : 2025.12.5.(금) 18시 ~ 2025.12.6.(토) 09시(약 15시간)'}
  //         </p>
  //         <p className="text-gray-5 text-sm">
  //           {'※ V-World 서비스 점검으로 인해 잠시 서비스가 중단될 예정입니다.'}
  //         </p>
  //         <p className="text-gray-5 text-sm">
  //           {'※ 점검 일정은 국토교통부 작업 진행 사항에 따라 일부 변동될 수 있습니다.'}
  //         </p>
  //         <a
  //           href="https://www.vworld.kr/v4po_brdnotice_s002.do?brdIde=31403"
  //           target="_blank"
  //           rel="noopener noreferrer"
  //           className="text-primary hover:text-secondary transition-all duration-300 underline underline-offset-2"
  //         >
  //           {'V-world 서비스 점검 공지 바로가기'}
  //         </a>
  //       </div>
  //     ),
  //   },
  // ];

  return (
    <>
      {/* <NoticePopup notices={notices} /> */}
      <title className='sr-only'>{mapPageMetadata.title}</title>

      <NavigationWrapper
        showAllMarkers={showAllMarkers}
        showDebugInfo={showDebugInfo}
        onToggleMarkers={() => setShowAllMarkers(!showAllMarkers)}
        onToggleDebugInfo={() => setShowDebugInfo(!showDebugInfo)}
        onDataUploaded={handleDataUploaded}
        loadedLocations={locations}
        mapLocations={filteredLocations}
        // 모바일 팝업 카드가 같은 자리에 뜨고, 펼친 시트 위로는 칩·요약 줄과 겹치므로 시트를 접었을 때만 보인다.
        sheetAccessory={isMobile && !isPanelOpen && !selectedLocationGroup
          ? <RegionBreadcrumb parts={breadcrumb} className="max-w-full" />
          : null}
      />

      <OnboardingDialog />

      <div className="h-dvh flex flex-col overflow-hidden">
        {/* 지도 영역 */}
        <div className="flex-1 relative">
          <MapContainer onDataUploaded={handleDataUploaded}>
            <MapView
              onMapInitialized={handleMapInitialized}
            />

            <MarkerManager
              map={mapRef.current}
              vectorSource={vectorSourceRef.current}
              locations={filteredLocations}
              showAllMarkers={showAllMarkers}
              labelMode={labelMode}
              onMarkerClick={handleMarkerClick}
            />

            <PopupOverlay
              map={mapRef.current}
              selectedLocationGroup={selectedLocationGroup}
              onClose={() => setSelectedLocationGroup(null)}
            />

            <DebugPanel
              show={showDebugInfo}
              map={mapRef.current}
              locations={locations}
            />
          </MapContainer>

          {/* 지도 컨트롤 버튼 */}
          {/* 빠른 필터 칩과 맞춤 결과 요약.
              데스크톱은 왼쪽 패널(16+320px) 오른쪽부터 오른쪽 버튼 묶음 앞까지, 모바일은 로고·버튼 줄 아래 한 줄. */}
          <div className="absolute z-30 left-0 right-0 top-[60px] md:top-4 md:left-[22rem] md:right-[7.5rem] flex flex-col items-start gap-1.5 pointer-events-none [&>*]:pointer-events-auto">
            <FilterChipBar />
            <MatchSummary locations={locations} shown={filteredLocations} />
          </div>

          {/* 데스크톱 현재 지역. 왼쪽 패널과 오른쪽 아래 CI 사이 빈 칸의 가운데에 둔다. */}
          {!isMobile && (
            <div className="absolute z-20 bottom-5 left-[calc(50%+106px)] -translate-x-1/2 max-w-[calc(100vw-500px)] flex pointer-events-none">
              <RegionBreadcrumb parts={breadcrumb} className="max-w-full" />
            </div>
          )}

          {/* 지도 컨트롤 버튼 */}
          <MapControlButtons
            labelMode={labelMode}
            onLabelModeChange={setLabelMode}
          />
        </div>
        {/* 데스크톱 출처 표기. 모바일은 바텀시트 위에 붙어 있다. */}
        <footer className="hidden md:flex absolute bottom-5 right-5 flex-col items-end gap-1 z-30">
          <MapAttribution />
          <p className="text-xs text-sub text-stroke">{'© 2025 지지집. All rights reserved.'}</p>
        </footer>
      </div>
    </>
  );
}

'use client';

import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { LocationGroup } from '@/types';
import Map from 'ol/Map';
import { Clipboard, ClipboardCheck, X, RefreshCw } from 'lucide-react';
import { usePopupOverlay } from '@/hooks/usePopupOverlay';
import { useIsMobile } from '@/hooks/useIsMobile';
import { formatArea } from '@/utils/formatters';
import HouseBadge from './HouseBadge';
import Badge from './Badge';
import PriceSection from './PriceSection';

interface PopupOverlayProps {
  map: Map | null;
  selectedLocationGroup: LocationGroup | null;
  onClose: ()=> void;
}

export default function PopupOverlay({ map, selectedLocationGroup, onClose }: PopupOverlayProps) {
  // 모바일은 400px 팝업이 화면을 넘치므로 마커에 붙이지 않고 하단 카드로 띄운다.
  const isMobile = useIsMobile();
  const { popupRef } = usePopupOverlay({ map, selectedLocationGroup, anchored: !isMobile });
  const [selectedUnitIndex, setSelectedUnitIndex] = useState<number>(0);
  const [isCopied, setIsCopied] = useState<boolean>(false);

  // 새로운 마커 선택 시 유닛 인덱스 리셋
  useEffect(() => {
    setSelectedUnitIndex(0);
  }, [selectedLocationGroup]);

  // 현재 선택된 유닛 정보
  const selectedUnit = selectedLocationGroup?.units[selectedUnitIndex];

  // 클립보드에 주소 복사
  const copyAddressToClipboard = async () => {
    if (!selectedLocationGroup?.address) return;

    try {
      await navigator.clipboard.writeText(selectedLocationGroup.address);
      setIsCopied(true);
      setTimeout(() => {
        setIsCopied(false);
      }, 2000);
    } catch (error) {
      console.error(error);
      // 주소 복사 실패 시 무시
    }
  };

  const content = selectedLocationGroup && selectedUnit ? (
    <div className="w-full md:w-[min(25rem,calc(100vw-58px))] md:max-h-[calc(70dvh-64px)] md:overflow-y-auto flex flex-col gap-1.5">
      {/* 헤더 */}
      <div className="border-b border-gray-9 space-y-1 pb-1">
        <div className="flex justify-between items-center gap-1.5">
          <h3 className="font-bold text-main min-w-0 break-keep">{selectedLocationGroup.name}</h3>
          <button
            type="button"
            title="팝업 닫기"
            aria-label="팝업 닫기"
            onClick={onClose}
            className="flex-shrink-0 flex items-center justify-center size-10 md:size-6 -mr-2 md:mr-0 text-error hover:text-accent-text transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex flex-wrap gap-0.5">
          {selectedUnit.houseType && <HouseBadge houseType={selectedUnit.houseType} />}
          {selectedUnit.elevator !== undefined && <Badge title="승강기" text={selectedUnit.elevator ? 'O' : 'X'} />}
        </div>
        <span className="flex items-start gap-0.5">
          <p
            className="text-gray-2 text-sm select-text cursor-text min-w-0 break-all"
            style={{ userSelect: 'text' }}
          >
            {selectedLocationGroup.address}
          </p>
          <button
            onClick={copyAddressToClipboard}
            className={`flex-shrink-0 flex items-center justify-center size-10 md:size-5 -mt-2 md:mt-0 transition-colors ${
              isCopied
                ? 'text-accent-text'
                : 'text-gray-2 hover:text-main'
            }`}
            title={isCopied ? '주소 복사 완료' : '주소 복사'}
            aria-label={isCopied ? '주소 복사 완료' : '주소 복사'}
            type="button"
          >
            {isCopied ? (
              <ClipboardCheck className="w-4 h-4" />
            ) : (
              <Clipboard className="w-4 h-4" />
            )}
          </button>
        </span>
      </div>

      {/* 유닛 탭 */}
      {selectedLocationGroup.units.length > 0 && (
        <div className="py-0.5">
          <div className="flex flex-wrap gap-1">
            {selectedLocationGroup.units.map((unit, index) => (
              <button
                type="button"
                title={`${ index + 1 }번째 주택 정보로 이동`}
                key={index}
                onClick={() => setSelectedUnitIndex(index)}
                className={`px-2 py-1 max-md:min-h-10 text-xs rounded-md border transition-colors ${
                  index === selectedUnitIndex
                    ? 'bg-accent-tint text-accent-text border-accent-1 font-bold'
                    : 'bg-gray-9 text-gray-2 border-transparent hover:bg-gray-8'
                }`}
              >
                {unit.building && unit.unit
                  ? `${ unit.building }동 ${ unit.unit }호`
                  : unit.building
                    ? `${ unit.building }동`
                    : unit.unit
                      ? `${ unit.unit }호`
                      : `유닛 ${ index + 1 }`
                }
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 속성 배지 */}
      <div className="flex flex-wrap gap-1 text-sm">
        {!!selectedUnit.floor && <Badge text={selectedUnit.floor.toString() + '층'} />}
        {!!selectedUnit.exclusiveArea && <Badge title="전용" text={formatArea(selectedUnit.exclusiveArea)} />}
        {!!selectedUnit.rooms && <Badge title="방" text={selectedUnit.rooms.toString() + '개'} />}
        {!!selectedUnit.livingArea && <Badge title="공용" text={formatArea(selectedUnit.livingArea)} />}
      </div>

      {/* 가격 정보 */}
      <PriceSection unit={selectedUnit} />
    </div>
  )
    : (
      <div className="w-full md:w-[min(25rem,calc(100vw-58px))] flex justify-between items-center gap-1.5">
        <p className="text-main text-sm">{'데이터를 불러올 수 없습니다. 새로고침 후 다시 이용해보세요.'}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="flex items-center justify-center size-10 md:size-6 text-accent-text text-sm hover:text-accent-text transition-colors"
          aria-label="새로고침"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>
    );

  return (
    <>
      {/* 데스크톱: 마커에 붙는 OpenLayers 오버레이. 요소는 오버레이가 잡고 있어야 하므로 항상 렌더한다. */}
      <div
        ref={popupRef}
        data-testid="map-popup"
        className="absolute bg-background/95 p-3 rounded-lg shadow-xl pointer-events-auto z-50 ol-popup border border-primary"
      >
        {/* 삼각형 포인터 */}
        <div className="absolute -top-2 left-3 w-0 h-0 border-l-8 border-r-8 border-b-8 border-l-transparent border-r-transparent border-b-primary" />
        {!isMobile && content}
      </div>

      {/* 모바일: 하단 바 위에 뜨는 카드. OL 오버레이는 transform 안이라 fixed가 듣지 않아 body로 뺀다. */}
      {isMobile && selectedLocationGroup && createPortal(
        <div
          data-testid="map-popup-mobile"
          className="fixed inset-x-2 bottom-[calc(64px+env(safe-area-inset-bottom))] z-[60] max-h-[50dvh] overflow-y-auto overscroll-contain bg-background p-3 rounded-xl shadow-xl border border-primary"
        >
          {content}
        </div>,
        document.body,
      )}
    </>
  );
}

import { useEffect, useRef } from 'react';
import Map from 'ol/Map';
import Overlay from 'ol/Overlay';
import { fromLonLat } from 'ol/proj';
import { LocationGroup } from '@/types';

interface UsePopupOverlayProps {
  map: Map | null;
  selectedLocationGroup: LocationGroup | null;
  /** false면 마커에 붙이지 않는다. 모바일은 화면 하단 카드로 따로 띄운다. */
  anchored?: boolean;
}

// 오버레이 offset [-20, 25]와 맞춘다. 팝업 왼쪽 위 모서리가 마커에서 이만큼 떨어진다.
const POPUP_OFFSET_X = 20;
// 데스크톱 팝업 폭: 본문 최대 400px + 좌우 패딩 24px + 테두리 2px. 좁은 화면에서는 화면 폭에 맞춰 줄어든다.
const POPUP_MAX_WIDTH = 426;
const POPUP_SIDE_MARGIN = 32;

/**
 * 마커를 화면의 어느 지점(px)에 둘지 정한다.
 * 데스크톱: 팝업이 마커 오른쪽 아래로 펼쳐지므로 팝업 전체가 화면 가운데 오도록 마커를 왼쪽 위로 민다.
 * 모바일: 하단 카드에 가리지 않도록 마커를 화면 위쪽 30% 지점에 둔다.
 */
function markerScreenPosition(width: number, height: number, anchored: boolean): [number, number] {
  if (!anchored) return [width / 2, height * 0.3];
  const popupWidth = Math.min(POPUP_MAX_WIDTH, width - POPUP_SIDE_MARGIN);
  return [(width / 2) - (popupWidth / 2) + POPUP_OFFSET_X, height * 0.22];
}

export function usePopupOverlay({ map, selectedLocationGroup, anchored = true }: UsePopupOverlayProps) {
  const popupRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<Overlay | null>(null);

  // 팝업 오버레이 초기화
  useEffect(() => {
    if (!map || !popupRef.current) return;

    // 기존 오버레이 확인
    const existingOverlay = map.getOverlayById('popup');
    if (existingOverlay) {
      overlayRef.current = existingOverlay;
      return;
    }

    // 새 오버레이 생성
    const popup = new Overlay({
      id: 'popup',
      element: popupRef.current,
      positioning: 'bottom-center',
      stopEvent: true, // 팝업에서 발생하는 모든 이벤트를 중지
      offset: [-20, 25],
    });

    map.addOverlay(popup);
    overlayRef.current = popup;

    return () => {
      if (overlayRef.current) {
        map.removeOverlay(overlayRef.current);
        overlayRef.current = null;
      }
    };
  }, [map]);

  // 선택된 위치에 따라 팝업 위치 업데이트 및 지도 이동
  useEffect(() => {
    if (!map || !overlayRef.current) return;

    if (selectedLocationGroup && selectedLocationGroup.lon && selectedLocationGroup.lat) {
      const coordinates = fromLonLat([selectedLocationGroup.lon, selectedLocationGroup.lat]);
      const view = map.getView();
      const zoom = Math.max(view.getZoom() || 10, 15);

      // 마커가 원하는 화면 지점에 오도록 지도 중심을 역산한다. 화면 y는 아래로, 지도 y는 위로 커진다.
      const [width, height] = map.getSize() ?? [0, 0];
      const [markerX, markerY] = markerScreenPosition(width, height, anchored);
      const resolution = view.getResolutionForZoom(zoom);
      const center = [
        coordinates[0] + (((width / 2) - markerX) * resolution),
        coordinates[1] - (((height / 2) - markerY) * resolution),
      ];

      // 선택된 위치로 지도 중앙 이동 및 줌인
      view.animate({
        center,
        zoom,
        duration: 800,
      });

      overlayRef.current.setPosition(anchored ? coordinates : undefined);

      // 팝업이 보이도록 강제로 스타일 설정
      if (popupRef.current) {
        popupRef.current.style.display = anchored ? 'block' : 'none';
        popupRef.current.style.zIndex = '10';
      }
    } else {
      overlayRef.current.setPosition(undefined);
      if (popupRef.current) {
        popupRef.current.style.display = 'none';
      }
    }
  }, [map, selectedLocationGroup, anchored]);

  return { popupRef };
}

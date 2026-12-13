'use client';

import { useEffect, useRef } from 'react';
import Map from 'ol/Map';
import View from 'ol/View';
import TileLayer from 'ol/layer/Tile';
import VectorLayer from 'ol/layer/Vector';
import VectorSource from 'ol/source/Vector';
import XYZ from 'ol/source/XYZ';
import { fromLonLat } from 'ol/proj';
import { defaults as defaultControls } from 'ol/control';
import 'ol/ol.css';
import { Theme } from '@/constants/theme';
import { BasemapLayer, BasemapOption, isAdjustable, resolveBasemap } from '@/constants/basemaps';
import { useThemeStore } from '@/stores/useThemeStore';
import { useBasemapStore } from '@/stores/useBasemapStore';

function createSource(layer: BasemapLayer) {
  // VWorld 타일은 CORS를 허용해 캔버스 픽셀을 읽을 수 있다.
  return new XYZ({ url: layer.url, crossOrigin: 'anonymous' });
}

/**
 * 베이스맵을 갈아 끼운다. 지도를 새로 만들면 마커·줌·중심이 날아가므로 소스만 바꾼다.
 * 위성은 지명 레이어(Hybrid)를 위에 한 장 더 깔고, 한 장짜리면 위 레이어를 숨긴다.
 */
function applyBasemap(base: TileLayer<XYZ>, overlay: TileLayer<XYZ>, target: HTMLElement, option: BasemapOption) {
  const [bottom, top] = option.layers;
  base.setSource(createSource(bottom));
  if (top) {
    overlay.setSource(createSource(top));
    overlay.setVisible(true);
  } else {
    overlay.setVisible(false);
    overlay.setSource(null);
  }
  // 반투명 레이어 밑으로 비칠 배경. 없으면 페이지 배경(테마)을 그대로 쓴다.
  target.style.backgroundColor = option.background ?? '';
}

interface MapViewProps {
  onMapInitialized: (map: Map, vectorSource: VectorSource)=> void;
}

export default function MapView({ onMapInitialized }: MapViewProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<Map | null>(null);
  const baseLayerRef = useRef<TileLayer<XYZ> | null>(null);
  const overlayLayerRef = useRef<TileLayer<XYZ> | null>(null);
  // 지금 깔려 있는 실제 옵션 id. 같으면 다시 만들지 않는다.
  const appliedRef = useRef<string | null>(null);

  const theme = useThemeStore((state) => state.theme);
  const themeReady = useThemeStore((state) => state.ready);
  const basemapId = useBasemapStore((state) => state.id);
  const opacity = useBasemapStore((state) => state.opacity);
  const basemapReady = useBasemapStore((state) => state.ready);

  const koreaExtent = [
    ...fromLonLat([121, 31.5]), // 남서쪽 모서리 [minX, minY]
    ...fromLonLat([133, 39.5]), // 북동쪽 모서리 [maxX, maxY]
  ];

  // 지도 초기화 (한 번만 실행)
  useEffect(() => {
    if (!mapRef.current) {
      console.warn('지도 DOM 요소가 없습니다');
      return;
    }

    if (mapInstanceRef.current) {
      return;
    }

    // 베이스맵. 스토어는 아직 동기화 전일 수 있어 <html> 클래스로 첫 테마를 정하고, 저장된 베이스맵은 여기서 읽는다.
    useBasemapStore.getState().hydrate();
    const initialTheme: Theme = document.documentElement.classList.contains('dark') ? 'dark' : 'light';
    const stored = useBasemapStore.getState();
    const initial = resolveBasemap(stored.id, initialTheme);
    const baseLayer = new TileLayer<XYZ>();
    const overlayLayer = new TileLayer<XYZ>({ visible: false });
    applyBasemap(baseLayer, overlayLayer, mapRef.current, initial);
    baseLayer.setOpacity(isAdjustable(initial.id) ? stored.opacity[initial.id] / 100 : 1);
    baseLayerRef.current = baseLayer;
    overlayLayerRef.current = overlayLayer;
    appliedRef.current = initial.id;

    // 벡터 레이어 (마커용)
    const vectorSource = new VectorSource();
    const vectorLayer = new VectorLayer({
      source: vectorSource,
    });

    // 지도 생성
    const map = new Map({
      target: mapRef.current,
      layers: [baseLayer, overlayLayer, vectorLayer],
      controls: defaultControls(),
      view: new View({
        center: fromLonLat([127.0, 37.5]), // 서울 중심
        zoom: 13,
        minZoom: 7,
        maxZoom: 19,
        extent: koreaExtent, // 한반도 및 주변 지역으로 제한
      }),
    });

    mapInstanceRef.current = map;

    // 지도 렌더링 완료 이벤트 리스너 추가
    map.once('rendercomplete', () => {
      onMapInitialized(map, vectorSource);
    });

    return () => {
      map.dispose();
      mapInstanceRef.current = null;
      baseLayerRef.current = null;
      overlayLayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 배경을 고르거나(고른 적이 없을 때) 테마가 바뀌면 타일 소스만 갈아 끼운다.
  // 진하기는 소스를 건드리지 않고 레이어 투명도만 바꿔, 슬라이더를 끄는 동안 바로 반영된다.
  useEffect(() => {
    if (!themeReady || !basemapReady || !baseLayerRef.current || !overlayLayerRef.current || !mapRef.current) return;
    const option = resolveBasemap(basemapId, theme);
    if (appliedRef.current !== option.id) {
      applyBasemap(baseLayerRef.current, overlayLayerRef.current, mapRef.current, option);
      appliedRef.current = option.id;
    }
    baseLayerRef.current.setOpacity(isAdjustable(option.id) ? opacity[option.id] / 100 : 1);
  }, [basemapId, opacity, basemapReady, theme, themeReady]);

  // onMapInitialized 함수 변경 시 별도 처리
  useEffect(() => {
    if (mapInstanceRef.current && onMapInitialized) {
      // 지도가 이미 초기화되어 있으면 벡터 소스를 찾아서 콜백 실행
      const layers = mapInstanceRef.current.getLayers().getArray();
      const vectorLayer = layers.find((layer) => layer instanceof VectorLayer) as VectorLayer<VectorSource>;

      if (vectorLayer) {
        const vectorSource = vectorLayer.getSource();
        if (vectorSource) {
          onMapInitialized(mapInstanceRef.current, vectorSource);
        }
      }
    }
  }, [onMapInitialized]);

  return <div ref={mapRef} className="w-full h-full bg-background" />;
}

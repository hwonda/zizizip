import { useCallback } from 'react';
import { Style, Fill, Stroke, Text, Icon, Circle } from 'ol/style';
import { FeatureLike } from 'ol/Feature';
import { createMapPinSVGDataUrl } from '@/utils/mapPinSvg';
import { useActiveBasemap } from '@/hooks/useActiveBasemap';
import { useFilterStore } from '@/stores/useFilterStore';
import { LocationGroup } from '@/types';
import { cheapestPriceLabel, LabelMode } from '@/utils/marker/priceLabel';

// 마커 라벨 색. 캔버스에 그려져 CSS 변수를 못 쓰므로 테마별로 직접 둔다.
// 가격 라벨은 흰 지도·미드나잇 지도 어디서나 읽히도록 불투명한 알약 바탕을 깐다.
const LABEL_COLORS = {
  light: { fill: '#333', stroke: '#fff', pill: '#ffffff', pillBorder: '#c8c8c8', pillText: '#1a1a1a' },
  dark: { fill: '#f0f0f0', stroke: '#141414', pill: '#1f1f1f', pillBorder: '#5a5a5a', pillText: '#f5f5f5' },
};

// 핀 아이콘(24px)이 점 위쪽에 그려지므로 라벨은 점 아래로 내려 핀과 겹치지 않게 한다.
const LABEL_OFFSET_Y = 14;

/**
 * 마커 스타일 생성 관련 훅
 */
export function useMarkerStyles() {
  // 라벨 색은 UI 테마가 아니라 깔린 지도의 밝기를 따른다(밝은 UI에 어두운 지도를 고를 수 있다).
  const mapTone = useActiveBasemap().dark ? 'dark' : 'light';
  const incomeTier = useFilterStore((state) => state.incomeTier);
  // MapPin 모양 아이콘 SVG 생성 함수
  const createMapPinSVG = useCallback((color: string) => {
    return createMapPinSVGDataUrl(color, 24);
  }, []);

  // 클러스터 스타일 생성 함수 (줌 레벨 11 이하)
  const createClusterStyle = useCallback((feature: FeatureLike) => {
    const features = feature.get('features');
    const clusterSize = features.length; // LocationGroup 개수

    // 클러스터 내 첫 번째 feature의 데이터셋 색상 가져오기
    const firstFeature = features[0];
    const datasetColor = firstFeature.get('datasetColor') as string || '#3498db';

    // hex를 rgba로 변환하는 헬퍼 함수
    const hexToRgba = (hex: string, alpha: number) => {
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      return `rgba(${ r }, ${ g }, ${ b }, ${ alpha })`;
    };

    // 클러스터 크기에 따른 원 크기 계산 (최소 20, 최대 50)
    const baseRadius = 20;
    const maxRadius = 50;
    const radius = Math.min(baseRadius + (clusterSize * 2), maxRadius);

    return new Style({
      image: new Circle({
        radius: radius,
        fill: new Fill({
          color: hexToRgba(datasetColor, 0.5), // 데이터셋 색상 50% 투명도
        }),
        stroke: new Stroke({
          color: hexToRgba(datasetColor, 0.8), // 데이터셋 색상 80% 투명도
          width: 2,
        }),
      }),
      text: new Text({
        text: clusterSize.toString(),
        fill: new Fill({ color: '#fff' }),
        font: 'bold 14px Arial',
      }),
    });
  }, []);

  // 라벨 글자: 가격 모드는 가장 싼 적용 가격, 가격이 없는 주택이나 이름 모드는 주택명
  const labelText = useCallback((feature: FeatureLike, mode: LabelMode): { text: string; isPrice: boolean } | null => {
    if (mode === 'none') return null;
    if (mode === 'price') {
      const group = feature.get('locationGroup') as LocationGroup | undefined;
      const price = group ? cheapestPriceLabel(group.units, incomeTier) : null;
      if (price) return { text: price, isPrice: true };
    }
    return { text: feature.get('name') as string, isPrice: false };
  }, [incomeTier]);

  // 마커 스타일 생성 함수 (줌 레벨 12 이상, 그룹 정보 포함)
  const createMarkerStyle = useCallback((feature: FeatureLike, mode: LabelMode) => {
    const datasetColor = feature.get('datasetColor') as string || '#3498db';
    const unitCount = feature.get('unitCount') as number || 1;
    const colors = LABEL_COLORS[mapTone];
    const label = labelText(feature, mode);

    // MapPin 모양 아이콘 생성
    const iconSrc = createMapPinSVG(datasetColor);

    const styles = [
      // 메인 마커 아이콘. 핀은 늘 그리고(obstacle), 라벨만 서로 겹치면 숨긴다(declutter).
      new Style({
        image: new Icon({
          src: iconSrc,
          scale: 1,
          anchor: [0.5, 1], // 물방울 끝점이 정확한 위치를 가리키도록
          declutterMode: 'obstacle',
        }),
      }),
    ];

    if (label) {
      styles.push(new Style({
        text: new Text({
          text: label.text,
          offsetY: LABEL_OFFSET_Y,
          textAlign: 'center',
          textBaseline: 'middle',
          declutterMode: 'declutter',
          ...(label.isPrice ? {
            font: 'bold 12px Arial',
            fill: new Fill({ color: colors.pillText }),
            backgroundFill: new Fill({ color: colors.pill }),
            backgroundStroke: new Stroke({ color: colors.pillBorder, width: 1 }),
            padding: [2, 5, 1, 5],
          } : {
            font: '12px Arial',
            fill: new Fill({ color: colors.fill }),
            stroke: new Stroke({ color: colors.stroke, width: 3 }),
          }),
        }),
      }));
    }

    // 유닛이 여러 개인 경우 개수 배지 추가
    if (unitCount > 1) {
      styles.push(
        new Style({
          image: new Icon({
            src: `data:image/svg+xml;charset=utf-8,${ encodeURIComponent(`
              <svg width="20" height="20" xmlns="http://www.w3.org/2000/svg">
                <circle cx="10" cy="10" r="10" fill="rgb(254, 104, 29)" stroke="#fff" stroke-width="2"/>
                <text x="10" y="14" text-anchor="middle" fill="white" font-family="Arial, sans-serif" font-size="12" font-weight="bold">${ unitCount }</text>
              </svg>
            `) }`,
            scale: 0.8,
            anchor: [0, 1], // 마커 우하단에 배치
            anchorXUnits: 'fraction',
            anchorYUnits: 'fraction',
            declutterMode: 'none',
          }),
        }),
      );
    }

    return styles;
  }, [createMapPinSVG, mapTone, labelText]);

  return {
    createClusterStyle,
    createMarkerStyle,
  };
}

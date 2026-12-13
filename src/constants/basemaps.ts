// 지도 배경(레이어). 사용자가 비교해 보고 VWorld 세 가지로 정했다.

export type BasemapId = 'vworld-base' | 'vworld-midnight' | 'vworld-satellite';
/** 진하기를 바꿀 수 있는 배경 */
export type AdjustableBasemapId = Exclude<BasemapId, 'vworld-satellite'>;

/** 타일 레이어 한 장. 위에 겹칠수록 배열 뒤에 둔다(예: 위성 위의 지명). */
export interface BasemapLayer {
  url: string;
}

export interface BasemapOption {
  id: BasemapId;
  label: string;
  /** 고르기 카드의 미리보기(실제 타일 256×256) */
  thumbnail: string;
  layers: BasemapLayer[];
  /** 어두운 지도인지. 마커 라벨 색을 여기에 맞춘다. */
  dark: boolean;
  /** 진하기를 낮췄을 때 타일 밑으로 비치는 배경색. 없으면 진하기를 바꿀 수 없다. */
  background?: string;
}

const VWORLD = (layer: string, ext = 'png') => (
  `https://api.vworld.kr/req/wmts/1.0.0/${ process.env.NEXT_PUBLIC_VWORLD_API_KEY }/${ layer }/{z}/{y}/{x}.${ ext }`
);

export const BASEMAPS: BasemapOption[] = [
  {
    id: 'vworld-base',
    label: '기본',
    thumbnail: '/images/basemaps/vworld-base.png',
    layers: [{ url: VWORLD('Base') }],
    dark: false,
    background: '#ffffff',
  },
  {
    id: 'vworld-midnight',
    label: '야간',
    thumbnail: '/images/basemaps/vworld-midnight.png',
    layers: [{ url: VWORLD('midnight') }],
    dark: true,
    background: '#0b0d12',
  },
  {
    id: 'vworld-satellite',
    label: '위성',
    thumbnail: '/images/basemaps/vworld-satellite.jpg',
    layers: [{ url: VWORLD('Satellite', 'jpeg') }, { url: VWORLD('Hybrid') }],
    dark: true,
  },
];

/** 진하기 기본값(%). 기본 지도는 마커가 잘 보이도록 연하게 시작한다. */
export const DEFAULT_OPACITY: Record<AdjustableBasemapId, number> = {
  'vworld-base': 85,
  'vworld-midnight': 85,
};
export const OPACITY_MIN = 20;
export const OPACITY_MAX = 100;
export const OPACITY_STEP = 5;

/** 고른 적이 없으면 테마를 따른다. */
export const BASEMAP_BY_THEME: Record<'light' | 'dark', BasemapId> = {
  light: 'vworld-base',
  dark: 'vworld-midnight',
};

export const BASEMAP_STORAGE_KEY = 'zizizip-basemap';

export function isBasemapId(value: unknown): value is BasemapId {
  return BASEMAPS.some((option) => option.id === value);
}

export function isAdjustable(id: BasemapId): id is AdjustableBasemapId {
  return id in DEFAULT_OPACITY;
}

/** 지금 그릴 옵션. 고른 게 없으면(null) 테마에 맞는 옵션 */
export function resolveBasemap(id: BasemapId | null, theme: 'light' | 'dark'): BasemapOption {
  const resolved = id ?? BASEMAP_BY_THEME[theme];
  return BASEMAPS.find((option) => option.id === resolved) ?? BASEMAPS[0];
}

import { create } from 'zustand';
import {
  AdjustableBasemapId,
  BASEMAP_STORAGE_KEY,
  BasemapId,
  DEFAULT_OPACITY,
  isBasemapId,
  OPACITY_MAX,
  OPACITY_MIN,
} from '@/constants/basemaps';

/** localStorage에 저장하는 모양 */
interface StoredBasemap {
  /** null이면 고른 적이 없어 테마를 따른다. */
  id: BasemapId | null;
  /** 배경별 진하기(%) */
  opacity: Record<AdjustableBasemapId, number>;
}

interface BasemapState extends StoredBasemap {
  /** localStorage를 읽은 뒤 true. 그 전에는 기본값으로 그린다(서버 렌더와 같게). */
  ready: boolean;
  hydrate: ()=> void;
  setBasemap: (id: BasemapId)=> void;
  /** 고른 배경을 풀고 다시 테마를 따르게 한다(다크 → 야간, 라이트 → 기본). */
  followTheme: ()=> void;
  setOpacity: (id: AdjustableBasemapId, percent: number)=> void;
}

const clampOpacity = (value: unknown, fallback: number) => (
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(OPACITY_MAX, Math.max(OPACITY_MIN, value))
    : fallback
);

/** 저장값을 읽는다. 예전 문자열 값('esri-dark' 등)이나 깨진 값은 기본값으로 돌린다. */
function loadStored(): StoredBasemap {
  const fallback: StoredBasemap = { id: null, opacity: { ...DEFAULT_OPACITY } };
  try {
    const raw = localStorage.getItem(BASEMAP_STORAGE_KEY);
    if (!raw || !raw.startsWith('{')) return fallback;
    const parsed = JSON.parse(raw) as Partial<StoredBasemap>;
    return {
      id: isBasemapId(parsed.id) ? parsed.id : null,
      opacity: {
        'vworld-base': clampOpacity(parsed.opacity?.['vworld-base'], DEFAULT_OPACITY['vworld-base']),
        'vworld-midnight': clampOpacity(parsed.opacity?.['vworld-midnight'], DEFAULT_OPACITY['vworld-midnight']),
      },
    };
  } catch {
    return fallback;
  }
}

export const useBasemapStore = create<BasemapState>((set, get) => {
  const persist = () => {
    const { id, opacity } = get();
    try {
      localStorage.setItem(BASEMAP_STORAGE_KEY, JSON.stringify({ id, opacity }));
    } catch {
      // 저장이 막혀도 이번 방문에는 적용된다.
    }
  };

  return {
    id: null,
    opacity: { ...DEFAULT_OPACITY },
    ready: false,

    hydrate: () => set({ ...loadStored(), ready: true }),

    // 고른 배경은 테마를 바꾸기 전까지 유지한다.
    setBasemap: (id) => {
      set({ id });
      persist();
    },

    followTheme: () => {
      if (get().id === null) return;
      set({ id: null });
      persist();
    },

    setOpacity: (id, percent) => {
      set((state) => ({ opacity: { ...state.opacity, [id]: clampOpacity(percent, DEFAULT_OPACITY[id]) } }));
      persist();
    },
  };
});

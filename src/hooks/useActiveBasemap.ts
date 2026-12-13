import { resolveBasemap } from '@/constants/basemaps';
import { useBasemapStore } from '@/stores/useBasemapStore';
import { useThemeStore } from '@/stores/useThemeStore';

/** 지금 지도에 깔린 배경(고른 게 없으면 테마에 따른 배경). 마커 라벨 색이 따른다. */
export function useActiveBasemap() {
  const id = useBasemapStore((state) => state.id);
  const theme = useThemeStore((state) => state.theme);
  return resolveBasemap(id, theme);
}

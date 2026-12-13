import { useEffect, useState } from 'react';
import Map from 'ol/Map';
import { toLonLat } from 'ol/proj';

// 지도가 멈추고 이만큼 지난 뒤에 묻는다.
const DEBOUNCE_MS = 600;
// 소수 셋째 자리(약 100m)로 반올림해 캐시 키로 쓴다. 조금 움직였다고 다시 묻지 않는다.
const round = (value: number) => Math.round(value * 1000) / 1000;

/**
 * 지도 중심의 행정구역 이름(시·도 › 시·군·구 › 읍·면·동).
 * 멈춘 뒤에만 묻고, 같은 자리는 캐시를 쓰고, 한 번에 요청 하나만 보낸다. 실패하면 null로 조용히 숨긴다.
 */
export function useRegionBreadcrumb(map: Map | null): string[] | null {
  const [parts, setParts] = useState<string[] | null>(null);

  useEffect(() => {
    if (!map) return;
    const cache = new globalThis.Map<string, string[] | null>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let inFlight = false;
    // 요청 중에 지도가 또 움직이면 끝난 뒤 마지막 위치로 한 번 더 묻는다.
    let queued = false;
    let disposed = false;

    const lookup = async () => {
      const center = map.getView().getCenter();
      if (!center) return;
      const [lon, lat] = toLonLat(center).map(round);
      const key = `${ lat },${ lon }`;
      if (cache.has(key)) {
        setParts(cache.get(key) ?? null);
        return;
      }
      if (inFlight) {
        queued = true;
        return;
      }
      inFlight = true;
      try {
        const response = await fetch(`/api/reverse-geocode?lat=${ lat }&lon=${ lon }`);
        const data = response.ok ? (await response.json()) as { parts?: string[] } : null;
        const value = data?.parts && data.parts.length > 0 ? data.parts : null;
        cache.set(key, value);
        if (!disposed) setParts(value);
      } catch {
        if (!disposed) setParts(null);
      } finally {
        inFlight = false;
        if (queued && !disposed) {
          queued = false;
          lookup();
        }
      }
    };

    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(lookup, DEBOUNCE_MS);
    };
    // 움직이기 시작하면 바로 숨기지 않고, 멈춘 뒤 새 이름으로 바꾼다.
    map.on('moveend', schedule);
    schedule();

    return () => {
      disposed = true;
      clearTimeout(timer);
      map.un('moveend', schedule);
    };
  }, [map]);

  return parts;
}

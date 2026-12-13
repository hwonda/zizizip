import { useSyncExternalStore } from 'react';

// Tailwind md 브레이크포인트(768px)와 맞춘다.
const MOBILE_QUERY = '(max-width: 767.98px)';

function subscribe(onChange: ()=> void) {
  const media = window.matchMedia(MOBILE_QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

/**
 * 모바일 레이아웃 여부. 레이아웃 자체는 CSS로 나누고, JS로만 할 수 있는 분기(팝업 위치, 패널 자동 접기)에 쓴다.
 * 서버와 첫 하이드레이션은 false로 그려 마크업 차이를 만들지 않는다.
 */
export function useIsMobile() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(MOBILE_QUERY).matches,
    () => false,
  );
}

export function isMobileViewport() {
  return typeof window !== 'undefined' && window.matchMedia(MOBILE_QUERY).matches;
}

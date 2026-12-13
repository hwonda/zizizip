export type Theme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'zizizip-theme';

/**
 * 첫 페인트 전에 <html>에 dark 클래스를 붙이는 인라인 스크립트.
 * React가 붙이면 하이드레이션 뒤라 밝은 화면이 한 번 번쩍인다.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('${ THEME_STORAGE_KEY }');if(t!=='light'&&t!=='dark'){t=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}if(t==='dark'){document.documentElement.classList.add('dark');}}catch(e){}})();`;

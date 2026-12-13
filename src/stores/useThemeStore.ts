import { create } from 'zustand';
import { Theme, THEME_STORAGE_KEY } from '@/constants/theme';
import { useBasemapStore } from '@/stores/useBasemapStore';

interface ThemeState {
  theme: Theme;
  // 서버 렌더와 첫 하이드레이션은 항상 light로 그리고, 마운트 뒤 실제 값을 읽어 온다.
  ready: boolean;

  syncFromDocument: ()=> void;
  setTheme: (theme: Theme)=> void;
  toggleTheme: ()=> void;
}

function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark');
}

export const useThemeStore = create<ThemeState>((set, get) => ({
  theme: 'light',
  ready: false,

  // 인라인 스크립트가 이미 붙여 둔 클래스를 진실로 삼는다.
  syncFromDocument: () => {
    const theme = document.documentElement.classList.contains('dark') ? 'dark' : 'light';
    set({ theme, ready: true });
  },

  setTheme: (theme) => {
    applyTheme(theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // 사생활 보호 모드 등에서 저장이 막혀도 이번 세션에는 적용한다.
    }
    set({ theme, ready: true });
  },

  toggleTheme: () => {
    get().setTheme(get().theme === 'dark' ? 'light' : 'dark');
    // 테마를 바꾸면 지도 배경도 따라간다: 다크 → 야간, 라이트 → 기본.
    useBasemapStore.getState().followTheme();
  },
}));

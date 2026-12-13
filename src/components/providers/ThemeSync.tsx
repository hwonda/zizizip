'use client';

import { useEffect } from 'react';
import { THEME_STORAGE_KEY } from '@/constants/theme';
import { useThemeStore } from '@/stores/useThemeStore';

/** 인라인 스크립트가 정한 테마를 스토어로 옮기고, 직접 고른 적이 없으면 OS 설정 변경을 따라간다. */
export default function ThemeSync() {
  const syncFromDocument = useThemeStore((state) => state.syncFromDocument);

  useEffect(() => {
    syncFromDocument();

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (event: MediaQueryListEvent) => {
      let saved: string | null = null;
      try {
        saved = localStorage.getItem(THEME_STORAGE_KEY);
      } catch {
        saved = null;
      }
      if (saved === 'light' || saved === 'dark') return;
      document.documentElement.classList.toggle('dark', event.matches);
      syncFromDocument();
    };

    media.addEventListener('change', handleChange);
    return () => media.removeEventListener('change', handleChange);
  }, [syncFromDocument]);

  return null;
}

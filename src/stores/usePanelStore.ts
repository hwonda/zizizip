import { create } from 'zustand';

export type LHView = 'browse' | 'selected';

interface PanelState {
  // 왼쪽 패널(모바일은 바텀시트) 펼침 여부. 접어도 사이드바는 마운트된 채로 둔다.
  isOpen: boolean;
  // LH 탭의 하위 화면. 접힌 요약을 누르면 패널 밖에서 '선택한 공고'로 바꿔야 해서 스토어에 둔다.
  lhView: LHView;

  setIsOpen: (isOpen: boolean)=> void;
  togglePanel: ()=> void;
  setLhView: (view: LHView)=> void;
}

export const usePanelStore = create<PanelState>((set) => ({
  isOpen: true,
  lhView: 'browse',

  setIsOpen: (isOpen) => set({ isOpen }),
  togglePanel: () => set((state) => ({ isOpen: !state.isOpen })),
  setLhView: (lhView) => set({ lhView }),
}));

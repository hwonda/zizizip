import { create } from 'zustand';
import { ExtendedLocationData } from '@/types';
import { useFilterStore } from '@/stores/useFilterStore';
import { usePanelStore } from '@/stores/usePanelStore';
import { usePublicHousingStore } from '@/stores/usePublicHousingStore';
import {
  EMPTY_PROFILE,
  filterPatchFromProfile,
  isEmptyProfile,
  loadStoredProfile,
  Profile,
  saveStoredProfile,
  shouldAutoSelect,
} from '@/utils/profile';

// 자동 선택처럼 코드가 LH 선택을 바꾸는 동안 true. 이때의 선택 변경은 '사용자가 손댄 것'으로 치지 않는다.
let programmaticSelection = false;

/** 코드가 LH 선택을 바꿀 때 감싼다. zustand의 set은 동기라 구독자가 이 안에서 불린다. */
export function changeSelectionProgrammatically(change: ()=> void) {
  programmaticSelection = true;
  try {
    change();
  } finally {
    programmaticSelection = false;
  }
}

export function isProgrammaticSelection() {
  return programmaticSelection;
}

interface ProfileState {
  // localStorage를 읽기 전에는 false. 서버 렌더와 첫 렌더를 같게 하려고 마운트 뒤에 읽는다.
  hydrated: boolean;
  profile: Profile | null;
  dismissed: boolean;
  dialogOpen: boolean;
  // 숫자가 바뀌면 LH 목록이 맞춤 공고로 선택을 바꾼다. 공고 목록을 가진 쪽이 처리하도록 신호만 보낸다.
  autoSelectRequest: number;
  // 숫자가 바뀌면 지도가 보이는 주택에 맞춰 화면을 옮긴다.
  fitRequest: number;
  // 선택한 공고의 주택을 받는 중인지. 받는 동안 '0호' 안내를 띄우지 않으려고 쓴다.
  housingLoading: boolean;
  // 맞춤 공고 자동 선택을 요청했지만 아직 끝나지 않음(공고 목록 도착 → 선택 반영 → 주택 도착까지).
  // 이 동안 요약에 숫자를 띄우면 이전 선택 기준의 틀린 값이 잠깐 보인다.
  matchPending: boolean;
  // 자동 선택이 끝난 시점의 주택 배열. 지도 페이지가 같은 배열을 받을 때까지 요약을 로딩으로 둔다.
  // 스토어 갱신과 페이지 상태 갱신이 한 렌더에 합쳐진다는 보장이 없어서다.
  settledLocations: ExtendedLocationData[] | null;
  // LH 목록이 화면에 있는지. 업로드 탭에서는 지도 데이터가 LH가 아니라 요약을 숨긴다.
  lhActive: boolean;

  hydrate: ()=> void;
  openDialog: ()=> void;
  /** 나중에 하기: 다시 자동으로 뜨지 않게 기억한다. */
  dismissDialog: ()=> void;
  /** 제출. 아무 조건도 없으면 reset과 같다. */
  submit: (profile: Profile)=> void;
  /** 맞춤 설정 지우기: 프로필·프로필에서 온 필터·LH 선택을 모두 비우고 다시 자동으로 묻지 않는다. */
  reset: ()=> void;
  /** 사용자가 LH 선택을 손으로 바꿨다. 다음 제출 전까지 자동 선택을 끈다. */
  markManualSelection: ()=> void;
  /** 칩·필터 패널에서 바꾼 항목을 프로필에 반영한다. */
  updateFields: (fields: Partial<Profile>)=> void;
  requestFit: ()=> void;
  setHousingLoading: (loading: boolean)=> void;
  settleMatch: (locations: ExtendedLocationData[])=> void;
  clearSettledLocations: ()=> void;
  setLhActive: (active: boolean)=> void;
}

export const useProfileStore = create<ProfileState>((set, get) => {
  const persist = () => {
    const { profile, dismissed } = get();
    saveStoredProfile({ version: 1, profile, dismissed });
  };

  return {
    hydrated: false,
    profile: null,
    dismissed: false,
    dialogOpen: false,
    autoSelectRequest: 0,
    fitRequest: 0,
    housingLoading: false,
    matchPending: false,
    settledLocations: null,
    lhActive: false,

    hydrate: () => {
      const stored = loadStoredProfile();
      set({
        hydrated: true,
        profile: stored.profile,
        dismissed: stored.dismissed,
        // 처음 온 사람에게만 자동으로 연다.
        dialogOpen: !stored.profile && !stored.dismissed,
        // 제출한 적이 있으면 다시 와도 맞춤 공고를 지도에 올려 둔다.
        // 제출한 뒤 선택을 손대지 않았을 때만 재방문에 맞춤 공고를 다시 고른다.
        autoSelectRequest: shouldAutoSelect(stored.profile) ? 1 : 0,
        matchPending: shouldAutoSelect(stored.profile),
      });
    },

    openDialog: () => set({ dialogOpen: true }),

    dismissDialog: () => {
      set({ dialogOpen: false, dismissed: true });
      persist();
    },

    submit: (profile) => {
      if (isEmptyProfile(profile)) {
        get().reset();
        return;
      }
      set((state) => ({
        profile: { ...profile, completedAt: new Date().toISOString(), autoSelect: true },
        dialogOpen: false,
        autoSelectRequest: state.autoSelectRequest + 1,
        matchPending: true,
      }));
      persist();
    },

    reset: () => {
      set({
        profile: null,
        dismissed: true,
        dialogOpen: false,
        matchPending: false,
        settledLocations: null,
      });
      persist();
      // 프로필에서 온 필터(지역·예산·방·승강기·소득 구간)를 기본값으로. 프로필이 없으니 되쓰기도 일어나지 않는다.
      useFilterStore.setState(filterPatchFromProfile(EMPTY_PROFILE));
      changeSelectionProgrammatically(() => usePublicHousingStore.getState().clearSelections('LH'));
      usePanelStore.getState().setLhView('browse');
    },

    markManualSelection: () => {
      const { profile } = get();
      if (!profile || profile.autoSelect === false) return;
      // 아직 끝나지 않은 자동 선택도 멈춘다(LHSidebar가 shouldAutoSelect로 다시 확인한다).
      set({ profile: { ...profile, autoSelect: false }, matchPending: false, settledLocations: null });
      persist();
    },

    updateFields: (fields) => {
      const current = get().profile ?? EMPTY_PROFILE;
      const changed = (Object.keys(fields) as (keyof Profile)[])
        .some((key) => JSON.stringify(current[key]) !== JSON.stringify(fields[key]));
      if (!changed) return;
      set({ profile: { ...current, ...fields } });
      persist();
    },

    requestFit: () => set((state) => ({ fitRequest: state.fitRequest + 1 })),
    setHousingLoading: (housingLoading) => set({ housingLoading }),
    settleMatch: (settledLocations) => set({ matchPending: false, settledLocations }),
    clearSettledLocations: () => set({ settledLocations: null }),
    setLhActive: (lhActive) => set({ lhActive }),
  };
});

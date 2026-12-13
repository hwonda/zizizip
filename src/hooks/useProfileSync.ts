import { useEffect } from 'react';
import { useFilterStore } from '@/stores/useFilterStore';
import { isProgrammaticSelection, useProfileStore } from '@/stores/useProfileStore';
import { usePublicHousingStore } from '@/stores/usePublicHousingStore';
import { filterPatchFromProfile, profileFieldsFromFilter } from '@/utils/profile';

/**
 * 맞춤 설정과 주택 필터를 한 상태로 묶는다.
 * - 마운트 뒤 저장된 프로필을 읽어 필터에 적용한다(서버 렌더와 첫 렌더를 같게 하려고 effect에서 읽는다).
 * - 이후 칩·필터 패널이 필터를 바꾸면 해당 항목을 프로필에 되써서 설문을 다시 열어도 같은 값이 보이게 한다.
 */
export function useProfileSync() {
  useEffect(() => {
    const { hydrate } = useProfileStore.getState();
    hydrate();

    const { profile } = useProfileStore.getState();
    if (profile) useFilterStore.setState(filterPatchFromProfile(profile));

    // 설문 제출로 프로필이 바뀌면 필터에 적용한다.
    const unsubscribeProfile = useProfileStore.subscribe((state, previous) => {
      if (state.profile && state.profile.completedAt !== previous.profile?.completedAt) {
        useFilterStore.setState(filterPatchFromProfile(state.profile));
      }
    });

    // 필터 쪽 변경은 프로필에 되쓴다. 같은 값이면 updateFields가 저장을 건너뛴다.
    const unsubscribeFilter = useFilterStore.subscribe((state) => {
      useProfileStore.getState().updateFields(profileFieldsFromFilter(state));
    });

    // LH 선택을 사용자가 바꾸면(체크·X·전체 해제 등) 재방문 자동 선택을 끈다. 코드가 바꾼 건 세지 않는다.
    const unsubscribeSelection = usePublicHousingStore.subscribe((state, previous) => {
      if (state.selectedLH !== previous.selectedLH && !isProgrammaticSelection()) {
        useProfileStore.getState().markManualSelection();
      }
    });

    return () => {
      unsubscribeProfile();
      unsubscribeFilter();
      unsubscribeSelection();
    };
  }, []);
}

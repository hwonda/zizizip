import { NoticeSummary } from '@/types/notice';
import { ALL_ROOMS, FilterState, RoomCategory, SLIDER_DEFAULTS } from '@/stores/useFilterStore';
import { IncomeTier } from '@/utils/incomeTier';

/** 설문 '나는' 선택지 */
export type ProfileTarget = 'youth' | 'newlywed' | 'children' | 'senior' | 'unknown';

/**
 * 맞춤 설정. 로그인 없이 브라우저(localStorage)에만 둔다. 모든 항목은 선택이라 비어 있을 수 있다.
 * 금액은 API·필터와 같은 원 단위이고, null이면 제한 없음이다.
 */
export interface Profile {
  targets: ProfileTarget[];
  age: number | null;
  /** 0 = 예비신혼, 10 = 10년 이상 */
  marriageYears: number | null;
  /** 3 = 3명 이상 */
  childCount: number | null;
  youngestChildAge: number | null;
  regions: string[];
  depositMax: number | null;
  monthlyMax: number | null;
  rooms: RoomCategory[];
  elevatorRequired: boolean;
  incomeTier: IncomeTier | null;
  /** 설문을 끝까지 제출한 시각. 칩만 만지고 제출한 적이 없으면 null */
  completedAt: string | null;
  /**
   * 재방문 때 맞춤 공고를 자동으로 고를지. 제출하면 true, 사용자가 LH 선택을 손으로 바꾸면 false.
   * 이 항목이 없는 예전 저장본은 true로 본다.
   */
  autoSelect?: boolean;
}

/** localStorage에 저장하는 모양. 닫기(나중에 하기) 여부도 같은 키에 둔다. */
export interface StoredProfile {
  version: 1;
  profile: Profile | null;
  dismissed: boolean;
}

export const PROFILE_STORAGE_KEY = 'zizizip-profile';

export const EMPTY_PROFILE: Profile = {
  targets: [],
  age: null,
  marriageYears: null,
  childCount: null,
  youngestChildAge: null,
  regions: [],
  depositMax: null,
  monthlyMax: null,
  rooms: [],
  elevatorRequired: false,
  incomeTier: null,
  completedAt: null,
};

// 설문·칩 슬라이더의 끝값은 필터 스토어 기본 끝값과 같다. 끝까지 올리면 '제한 없음'(필터 기본값)이라
// 설문·칩·필터 패널 어디서 보든 뜻이 같다.
export const DEPOSIT_LIMIT = SLIDER_DEFAULTS.deposit.max; // 5억
export const MONTHLY_LIMIT = SLIDER_DEFAULTS.monthly.max; // 200만원
// 설문은 굵게(보증금 500만·월세 5만) 움직인다.
export const DEPOSIT_STEP = 5_000_000;
export const MONTHLY_STEP = 50_000;
// 칩은 필터 패널과 같은 눈금(보증금 100만·월세 1만)이라 패널에서 정한 어떤 값도 그대로 보여 줄 수 있다.
export const DEPOSIT_FINE_STEP = 1_000_000;
export const MONTHLY_FINE_STEP = 10_000;

export function loadStoredProfile(): StoredProfile {
  const empty: StoredProfile = { version: 1, profile: null, dismissed: false };
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<StoredProfile>;
    if (parsed.version !== 1) return empty;
    return {
      version: 1,
      // 예전 저장본에 새 항목이 빠져 있어도 기본값으로 채운다.
      profile: parsed.profile ? { ...EMPTY_PROFILE, ...parsed.profile } : null,
      dismissed: parsed.dismissed === true,
    };
  } catch {
    return empty;
  }
}

export function saveStoredProfile(stored: StoredProfile) {
  try {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // 저장이 막혀도 이번 방문에는 메모리 상태로 동작한다.
  }
}

/**
 * 공고 대상 태그로 바꾼다. null이면 대상 조건이 없다(잘 모르겠음·미선택).
 * 태그는 공고명에서 추정한 것이라 '조건에 맞는' 후보를 고르는 데만 쓰고 자격 판정에는 쓰지 않는다.
 */
export function profileTags(profile: Profile): string[] | null {
  const targets = profile.targets.filter((target) => target !== 'unknown');
  if (targets.length === 0) return null;
  const tags = new Set<string>();
  targets.forEach((target) => {
    if (target === 'youth') tags.add('청년');
    if (target === 'newlywed') tags.add('신혼·신생아');
    if (target === 'children') {
      tags.add('신혼·신생아');
      if ((profile.childCount ?? 0) >= 2) tags.add('다자녀');
    }
    if (target === 'senior') tags.add('고령자');
  });
  return [...tags];
}

/** 공고 지역이 고른 시·도에 해당하는지. '대전광역시 외'처럼 붙은 꼬리는 앞부분으로 맞추고, 전국 공고는 늘 통과. */
export function noticeInRegions(region: string | null, regions: string[]): boolean {
  if (regions.length === 0) return true;
  if (region === '전국') return true;
  return region !== null && regions.some((name) => region.startsWith(name));
}

/**
 * 설문에 아무 조건도 답하지 않았는지. 나이·연차·자녀 슬라이더는 거르는 데 쓰지 않으므로 세지 않는다.
 * '잘 모르겠음'만 고른 것도 대상 조건이 없는 것과 같다.
 */
export function isEmptyProfile(profile: Profile): boolean {
  return profileTags(profile) === null
    && profile.regions.length === 0
    && profile.depositMax === null
    && profile.monthlyMax === null
    && profile.rooms.length === 0
    && !profile.elevatorRequired
    && profile.incomeTier === null;
}

/** 저장된 프로필로 맞춤 공고를 자동 선택해야 하는지: 제출한 적이 있고, 그 뒤로 선택을 손대지 않았을 때 */
export function shouldAutoSelect(profile: Profile | null): boolean {
  return !!profile?.completedAt && profile.autoSelect !== false;
}

/** 대상·지역이 맞는 공고. 목록의 '내 조건' 표시와 정렬에 쓴다. */
export function noticeMatchesProfile(notice: NoticeSummary, profile: Profile): boolean {
  const tags = profileTags(profile);
  const targetOk = tags === null || (notice.targets ?? []).some((tag) => tags.includes(tag));
  return targetOk && noticeInRegions(notice.region, profile.regions);
}

/** 설문 제출 때 자동으로 지도에 올릴 공고: 주택이 있고 대상·지역이 맞는 공고 */
export function isAutoSelectable(notice: NoticeSummary, profile: Profile): boolean {
  return notice.unit_count > 0 && noticeMatchesProfile(notice, profile);
}

/** 대상이나 지역 조건이 하나라도 있는지. 없으면 '내 조건' 표시가 의미가 없다. */
export function hasNoticeConstraint(profile: Profile): boolean {
  return profileTags(profile) !== null || profile.regions.length > 0;
}

/** 프로필을 주택 필터 상태로 옮길 값 */
export function filterPatchFromProfile(profile: Profile): Partial<FilterState> {
  return {
    regions: profile.regions,
    deposit: { min: 0, max: profile.depositMax ?? SLIDER_DEFAULTS.deposit.max },
    monthly: { min: 0, max: profile.monthlyMax ?? SLIDER_DEFAULTS.monthly.max },
    rooms: new Set(profile.rooms.length > 0 ? profile.rooms : ALL_ROOMS),
    elevator: profile.elevatorRequired ? 'yes' : 'all',
    incomeTier: profile.incomeTier,
  };
}

/** 주택 필터 상태에서 프로필로 되돌릴 항목만 뽑는다. 칩·필터 패널에서 바꾼 값을 프로필에 남기려고 쓴다. */
export function profileFieldsFromFilter(state: FilterState): Pick<
  Profile, 'regions' | 'depositMax' | 'monthlyMax' | 'rooms' | 'elevatorRequired' | 'incomeTier'
> {
  const rooms = ALL_ROOMS.filter((room) => state.rooms.has(room));
  return {
    regions: state.regions,
    depositMax: state.deposit.max >= SLIDER_DEFAULTS.deposit.max ? null : state.deposit.max,
    monthlyMax: state.monthly.max >= SLIDER_DEFAULTS.monthly.max ? null : state.monthly.max,
    rooms: rooms.length === ALL_ROOMS.length ? [] : rooms,
    elevatorRequired: state.elevator === 'yes',
    incomeTier: state.incomeTier,
  };
}

const TARGET_SHORT: Record<ProfileTarget, string> = {
  youth: '청년',
  newlywed: '신혼',
  children: '자녀',
  senior: '고령자',
  unknown: '',
};

const REGION_SHORT: Record<string, string> = {
  서울특별시: '서울',
  부산광역시: '부산',
  대구광역시: '대구',
  인천광역시: '인천',
  광주광역시: '광주',
  대전광역시: '대전',
  울산광역시: '울산',
  세종특별자치시: '세종',
  경기도: '경기',
  강원특별자치도: '강원',
  충청북도: '충북',
  충청남도: '충남',
  전북특별자치도: '전북',
  전라남도: '전남',
  경상북도: '경북',
  경상남도: '경남',
  제주특별자치도: '제주',
  전남광주통합특별시: '전남광주',
};

export function shortRegion(name: string): string {
  return REGION_SHORT[name] ?? name.replace(/(특별자치시|특별자치도|특별시|광역시|도)$/, '');
}

/** 보증금을 짧게: 3천, 1.5억, 500만 */
export function formatDepositShort(won: number): string {
  const man = won / 10_000;
  if (man >= 10_000) return `${ Number((man / 10_000).toFixed(1)) }억`;
  if (man >= 1_000) return `${ Number((man / 1_000).toFixed(1)) }천`;
  return `${ man }만`;
}

/** 칩에 보일 한 줄 요약. 아무것도 없으면 null */
export function profileSummary(profile: Profile | null): string | null {
  if (!profile) return null;
  const parts: string[] = [];
  const targets = profile.targets.map((target) => TARGET_SHORT[target]).filter(Boolean);
  if (targets.length > 0) parts.push(targets.join('·'));
  if (profile.regions.length > 0) {
    const first = shortRegion(profile.regions[0]);
    parts.push(profile.regions.length > 1 ? `${ first } 외 ${ profile.regions.length - 1 }` : first);
  }
  if (profile.depositMax !== null) parts.push(`보증금 ${ formatDepositShort(profile.depositMax) }`);
  if (profile.monthlyMax !== null) parts.push(`월 ${ profile.monthlyMax / 10_000 }`);
  return parts.length > 0 ? parts.join(' · ') : null;
}

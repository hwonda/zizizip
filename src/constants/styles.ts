/**
 * 선택·활성 상태 공통 스타일.
 * 주황 바탕에 흰 글자는 두 테마 모두 대비 4.5:1이 안 나와, 옅은 주황 바탕 + 진한 주황 글자 + 주황 테두리로 통일한다.
 */
export const SELECTED_TINT = 'bg-accent-tint text-accent-text border-accent-1';

/**
 * 채운 강조 버튼·배지. 라이트는 진한 주황 위 흰 글자, 다크는 밝은 주황 위 검은 글자라야 대비 4.5:1을 넘는다.
 */
export const ACCENT_SOLID = 'bg-accent-text text-white hover:bg-accent-text/90 dark:text-[#141414]';

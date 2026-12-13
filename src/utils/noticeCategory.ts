import { NoticeSummary } from '@/types/notice';

export type DealType = '분양' | '전세' | '임대';

export const DEAL_TYPES: DealType[] = ['분양', '임대', '전세'];

/**
 * 공고를 거래 형태로 나눈다.
 *
 * LH API에는 거래 형태 필드가 없어 유형명과 공고명으로 추정한다.
 * 매입임대 신혼Ⅱ처럼 유형은 임대인데 공고명에만 '전세형'이 붙는 경우가 있어 공고명도 본다.
 */
export function getDealType(notice: Pick<NoticeSummary, 'name' | 'notice_type'>): DealType {
  const type = notice.notice_type ?? '';
  if (type.includes('분양')) return '분양';
  if (type.includes('전세') || notice.name.includes('전세')) return '전세';
  return '임대';
}

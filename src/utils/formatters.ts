/**
 * 가격을 한국 원화 형식으로 포맷팅
 */
export function formatPrice(price: number): string {
  return new Intl.NumberFormat('ko-KR', {
    style: 'currency',
    currency: 'KRW',
    maximumFractionDigits: 0,
  }).format(price);
}

/**
 * 면적을 제곱미터 단위로 포맷팅
 */
export function formatArea(area: number): string {
  return `${ area.toLocaleString() }㎡`;
}

/**
 * 원 단위 금액을 억/만원으로 읽기 쉽게: 350000000 → '3억 5,000만원', 5000000 → '500만원'
 */
export function formatWon(won: number): string {
  if (won <= 0) return '0원';
  const eok = Math.floor(won / 100_000_000);
  const man = Math.round((won % 100_000_000) / 10_000);
  if (eok > 0 && man > 0) return `${ eok }억 ${ man.toLocaleString() }만원`;
  if (eok > 0) return `${ eok }억원`;
  return `${ man.toLocaleString() }만원`;
}

/**
 * 지도 라벨용 '보증금/월세'(만원, 쉼표): 보증금 1000만원·월세 31만원 → '1,000/31'
 */
export function formatPriceLabel(deposit: number | undefined, monthly: number | undefined): string {
  const toMan = (won: number | undefined) => Math.round((won ?? 0) / 10_000).toLocaleString();
  return `${ toMan(deposit) }/${ toMan(monthly) }`;
}

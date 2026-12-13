// FastAPI 응답 타입. backend/schemas.py와 1:1로 맞춘다.
// 필드명을 camelCase로 바꾸지 않는 이유는 어느 쪽이 원본인지 헷갈리지 않기 위해서다.

export interface NoticeSummary {
  pan_id: string;
  name: string;
  region: string | null;
  start_date: string | null;
  end_date: string | null;
  status: string | null;
  notice_type: string | null;
  /** 상위 유형 (임대주택, 주거복지, 분양주택, 공공분양(신혼희망)) */
  parent_type: string | null;
  dtl_url: string | null;
  /** 파싱까지 끝난 주택 수. 0이면 지도에 띄울 것이 없다. */
  unit_count: number;
  /** 공고명에서 추정한 대상 태그 (청년, 신혼·신생아, 고령자, 다자녀). 자격 판정이 아니다. */
  targets: string[];
}

export interface NoticeListResponse {
  items: NoticeSummary[];
  total: number;
  page: number;
  size: number;
}

export interface HousingUnit {
  id: number;
  notice_id: number;
  address: string | null;
  address_raw: string | null;
  building: string | null;
  unit_number: string | null;
  housing_group: string | null;
  exclusive_area: number | null;
  living_area: number | null;
  total_area: number | null;
  rooms: number | null;
  /** '2층' 형태의 원문. 지하층 표기를 잃지 않으려고 문자열로 둔다. */
  floor: string | null;
  elevator: boolean | null;
  housing_type: string | null;
  lat: number | null;
  lon: number | null;
  supply_type: string | null;
  gender_usage: string | null;
}

export interface RentalOption {
  id: number;
  housing_unit_id: number;
  /** 적용 계층 (청년1순위, 수급자 등) */
  eligibility_group: string | null;
  /** 원본 헤더 문구 */
  eligibility_label_raw: string | null;
  /** 기본 / 최대전환 */
  option_type: string | null;
  deposit: number | null;
  monthly_rent: number | null;
}

export interface HousingDetail {
  unit: HousingUnit;
  rental_options: RentalOption[];
}

export interface NoticeDetailResponse {
  notice: NoticeSummary;
  housing: HousingDetail[];
  total_housing: number;
  page: number;
  size: number;
}

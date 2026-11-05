import { ExtendedLocationData } from '@/types';
import { HousingDetail, RentalOption } from '@/types/notice';

// 층수는 '2층' 형태로 온다. 숫자 층만 필터가 다루므로 그 외 표기는 값을 만들지 않는다.
const NUMERIC_FLOOR = /^(\d+)층$/;

function toFloor(floor: string | null): number | undefined {
  const matched = floor ? NUMERIC_FLOOR.exec(floor) : null;
  return matched ? Number(matched[1]) : undefined;
}

function toOptional(value: number | null): number | undefined {
  return value ?? undefined;
}

/** 적용 계층을 붙인 가격 라벨. 계층을 모르면 순번으로 대체한다. */
function toPriceLabel(option: RentalOption, index: number): string {
  const group = option.eligibility_group || option.eligibility_label_raw;
  if (!group) return `임대조건 ${ index + 1 }`;
  return option.option_type ? `${ group } (${ option.option_type })` : group;
}

/**
 * FastAPI 주택 응답을 지도 마커가 쓰는 형태로 바꾼다.
 *
 * 적용 계층이 다른 가격은 사용자가 고를 수 있는 선택지가 아니라서 하나로 합치지 않고
 * priceSets에 라벨과 함께 그대로 남긴다.
 */
export function adaptHousing(
  housing: HousingDetail[],
  dataset: { id: string; name: string; color: string },
): ExtendedLocationData[] {
  return housing.map(({ unit, rental_options: options }) => ({
    // 주택군은 '강남개포동(T&K개포)'처럼 건물을 가리켜 마커 이름으로 적당하다.
    name: unit.housing_group || unit.address_raw || unit.address || '이름 없음',
    address: unit.address || unit.address_raw || '',
    building: unit.building ?? undefined,
    unit: unit.unit_number ?? undefined,
    exclusiveArea: toOptional(unit.exclusive_area),
    livingArea: toOptional(unit.living_area),
    totalArea: toOptional(unit.total_area),
    rooms: toOptional(unit.rooms),
    floor: toFloor(unit.floor),
    elevator: unit.elevator ?? undefined,
    houseType: unit.housing_type ?? undefined,
    priceSets: options.map((option, index) => ({
      deposit: toOptional(option.deposit),
      monthly: toOptional(option.monthly_rent),
      label: toPriceLabel(option, index),
    })),
    lat: toOptional(unit.lat),
    lon: toOptional(unit.lon),
    datasetId: dataset.id,
    datasetName: dataset.name,
    datasetColor: dataset.color,
  }));
}

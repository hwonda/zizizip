-- 파일 1건의 주택·임대조건을 한 트랜잭션으로 갈아끼운다.
-- Supabase SQL Editor에서 실행
--
-- 지우기와 넣기를 API 호출로 나누면 중간에 실패했을 때 기존 데이터를 잃는다.
-- 함수 본문은 하나의 트랜잭션이라 어디서 실패해도 이전 상태로 돌아간다.
--
-- notice_files.parse_status에 '대체됨'이 추가된다: 정정 공고로 첨부 목록에서 빠진 파일.

create or replace function replace_housing_units(
  p_notice_id bigint,
  p_file_id   bigint,
  p_units     jsonb
)
returns jsonb
language plpgsql
as $$
declare
  v_units   int;
  v_options int;
begin
  delete from housing_units where source_file_id = p_file_id;

  insert into housing_units (
    notice_id, source_file_id, source_row,
    address_raw, building, unit_number, housing_group, viewing_info,
    supply_type, gender_usage, exclusive_area, living_area, total_area,
    rooms, floor, elevator, housing_type
  )
  select
    p_notice_id, p_file_id, u.source_row,
    u.address_raw, u.building, u.unit_number, u.housing_group, u.viewing_info,
    u.supply_type, u.gender_usage, u.exclusive_area, u.living_area, u.total_area,
    u.rooms, u.floor, u.elevator, u.housing_type
  from jsonb_to_recordset(p_units) as u(
    source_row int,
    address_raw text, building text, unit_number text, housing_group text, viewing_info text,
    supply_type text, gender_usage text, exclusive_area numeric, living_area numeric,
    total_area numeric, rooms int, floor text, elevator boolean, housing_type text
  );
  get diagnostics v_units = row_count;

  insert into rental_options (
    housing_unit_id, eligibility_group, eligibility_label_raw, option_type,
    deposit, monthly_rent, source_file_id, source_row
  )
  select
    h.id, o.eligibility_group, o.eligibility_label_raw, o.option_type,
    o.deposit, o.monthly_rent, p_file_id, u.source_row
  from jsonb_to_recordset(p_units) as u(source_row int, options jsonb)
  cross join lateral jsonb_to_recordset(u.options) as o(
    eligibility_group text, eligibility_label_raw text, option_type text,
    deposit bigint, monthly_rent bigint
  )
  -- 삽입 순서에 기대지 않고 원본 행 번호로 짝짓는다.
  join housing_units h on h.source_file_id = p_file_id and h.source_row = u.source_row;
  get diagnostics v_options = row_count;

  return jsonb_build_object('units', v_units, 'options', v_options);
end;
$$;

-- 수집기(service_role)만 부른다. 기본값으로 열려 있는 PUBLIC 실행 권한을 닫는다.
revoke execute on function replace_housing_units(bigint, bigint, jsonb) from public, anon, authenticated;
grant execute on function replace_housing_units(bigint, bigint, jsonb) to service_role;

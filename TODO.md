# ZIZIZIP 2.0 작업 목록

기준일: 2026-09-17. PoC 완료 후 정리. 피드백 반영 (2026-09-17).

## 관련 문서

| 문서 | 위치 | 내용 |
|------|------|------|
| 코드베이스 분석 | `docs/ZIZIZIP_2.0_ANALYSIS.md` | 1.0 데이터 흐름, 파서 재사용성, 구조 제안 |
| 실행 기획안 | `docs/ZIZIZIP_2.0_실행기획안.md` | 확정 요구, 제품 동작, 기술 구조, 비용 정책 |
| PoC 결과 보고 | `docs/POC_REPORT.md` | LH 첨부 자동 확보 검증 결과 |
| LH API 가이드 | `docs/OpenAPI활용가이드_...docx` | data.go.kr 공식 명세 |
| PoC 스크립트 | `poc/lh_attachment_poc.py` | 실행 가능한 검증 코드 |
| 수동 테스트 파일 | `samples/` | 기존 1.0 업로드 테스트용 CSV/Excel |

## 착수 전 결정 (확정)

| 항목 | 결정 |
|------|------|
| FastAPI 호스팅 | **Vercel** (Hobby Python 함수 최대 300초) |
| 수집·파싱·지오코딩 | **Admin 페이지에서 사람이 실행** (2026-09-22 변경). 서울 매입임대가 분기당 3~4건뿐이라 cron 자동화는 과하고, 사람이 파싱 결과를 승인하는 게이트가 더 가치 있다. GitHub Actions cron은 물량이 늘면 도입 |
| 첨부 확보 방식 | admin의 **"LH에서 가져오기"**(자동 스크래핑, 이미 검증됨)가 기본. 실패 시 **수동 xlsx 업로드**로 폴백 |
| DB·Auth·Storage | **Supabase** Free |
| 비로그인 사용자 범위 | 공고 목록·지도 열람 허용. 맞춤 추천·관심 저장은 로그인 필요 |
| 기존 수동 업로드 | 별도 탭으로 유지 |
| 고령자 첫 출시 지원 | 공고 목록·원문 링크 제공. 지도·가격 추천은 파서 확보 후. UI에 지원 수준 명시 |

## 완료

- [x] 코드베이스 분석
- [x] 실행 기획안 작성
- [x] LH 첨부파일 자동 확보 PoC
  - LH API → 상세 HTML → fileId 추출 → 쿠키 없이 다운로드 성공
  - 서울+매입임대 3종(청년, 신혼Ⅰ, 신혼Ⅱ) Excel 구조 확인
  - 금액 단위: 원, 병합 헤더 2~3단, 가격 세트 2~4개

## 진행 원칙

Phase 0 전체를 끝낸 뒤 지도 연결이 아니라, **공고 한 건을 일찍 끝까지 연결**한다.

```
최소 DB·FastAPI 배포 → 공고 한 건 수집·파싱 → 지도 연결
→ admin으로 수집 운영 → 로그인·설문·추천 → 출시 검증
```

---

## Phase 0 — 수집 파이프라인 + 첫 연결

### 0-1. 프로젝트 구조 + 최소 배포 검증
- [x] `backend/` 디렉토리 생성, pyproject.toml, venv
- [x] FastAPI 최소 뼈대 (health check, notices, housing stub)
- [x] **Vercel에 FastAPI 배포 검증** — `/api/py/*` prefix로 health·notices·docs 200 확인 (콜드스타트 1.5s)
- [x] Supabase 프로젝트 생성 (Auth + PostgreSQL + Storage)
- [x] 환경변수 관리 (.env.local에 SUPABASE_URL, SUPABASE_KEY, SUPABASE_SERVICE_KEY 추가)

### 0-2. DB 스키마

```
notices             공고 메타 (PAN_ID, 공고명, 기간, 상태, 유형, 지역, DTL_URL)
notice_files        원본 URL, fileId, 파일 해시, 파일 버전, 파싱 상태
housing_units       주택 정보 (주소, 동, 호, 면적, 방수, 층수, 승강기, 주택유형, 좌표)
rental_options      주택별 가격 조합
  - housing_unit_id
  - eligibility_group       적용 계층 (수급자, 소득70%, 청년1순위 등)
  - eligibility_label_raw   원본 헤더 문구
  - option_type             기본 / 최대전환
  - deposit
  - monthly_rent
  - source_file_id
  - source_row
notice_schedules    게시일, 접수 일정, 대상별 일정 구분
geocode_cache       주소 → lat/lon (원본 주소 보존)
collection_runs     수집 실행 이력 (시각, 상태, 공고·파일·처리 단계별 결과)
```

- [x] 스키마 SQL 작성 (`backend/sql/001_schema.sql`)
- [x] Supabase SQL Editor에서 스키마 실행 (7개 테이블 생성 확인)
- [ ] rental_options: 적용 계층이 다른 가격을 자유 선택 옵션으로 취급하지 않음

### 0-3. 공고 한 건 수집 → 파싱 → 지도 연결 (수직 관통)
- [x] PoC를 모듈화 (poc/ → backend/collector/)
- [x] 서울+매입임대 공고 1건 수집 → notice_files에 기록
- [x] 첨부 다운로드 → Supabase Storage 저장
- [x] Excel 파서: 병합 헤더 해석 → housing_units + rental_options 저장 (주택 568건, 임대조건 2138건)
- [x] 지오코딩: 해당 공고 주소 → geocode_cache 저장 (568건 전부 성공)
- [x] FastAPI: `GET /notices`, `GET /notices/{id}` 최소 구현
  - `{id}`는 DB의 숫자 id가 아니라 LH의 `pan_id`다. 외부에 내부 id를 노출하지 않는다
  - 상세는 기본 500건까지 준다. 청년 양식이 420행이라 지도에 한 번에 띄우려면 필요하다
  - 임대조건은 주택 200건씩 묶어 `in_`으로 받는다. 주택마다 부르면 420번 왕복한다
- [x] Next.js: LH 탭 활성화, FastAPI에서 데이터 로드, 지도 마커 표시
  - 개발에선 `next.config.ts` rewrite가, 배포에선 `vercel.json`이 `/api/py/*`를 FastAPI로 넘긴다
  - 어댑터(`src/utils/adaptNotice.ts`)가 적용 계층을 `priceSets[].label`로 보존한다
  - 층수 '2층'은 어댑터에서만 숫자로 바꾼다. DB·API는 원문을 유지한다
  - 주택이 0건인 공고는 선택을 막는다 (지도에 띄울 것이 없다)
- [ ] **한 건이 지도에 뜨는 것을 확인한 뒤 다음 진행**

### 0-4. Excel 파서 확장
- [x] 병합 헤더에서 컬럼 경로 복원 (양식별 분기 없이 공통 처리)
- [x] 임대조건 컬럼을 (적용 계층, 세트) 단위로 짝짓기
- [x] 공통 컬럼 매핑 (`backend/collector/mapper.py`)
  - 층수는 '2층' 형태 원문 유지. 숫자로 바꾸면 지하층 표기를 잃는다
  - 방수는 문자열 '1'로 오므로 int 변환. 소수·비숫자는 추측하지 않고 NULL
  - 승강기는 'Y'/'N'만 참/거짓으로 보고 그 외는 NULL
  - 지역본부·지역·명은 공고 단위 정보라 저장하지 않는다 (IGNORED_LEAVES)
- [x] 완료 기준 (기존 TS 파서가 아닌 공식 Excel 기준):
  - 행 수는 A열 '순번'이 연속하는 구간과 일치하고 누락이 없음
  - 가격의 적용 계층과 세트(기본/최대전환)를 원문 그대로 보존
  - 청년의 공급형·성별용도 의미 보존
  - 빈 값과 0 구분 (빈 값은 NULL로 저장)
  - 헤더 변경 시 잘못 저장하지 않고 검토 대상으로 분류
  - 값 누락도 쓰기 전에 검토 대상으로 분류 (`mapper.find_problems`): 순번 불연속, 주소 없는 행, 필수 컬럼·임대조건 컬럼 없음, 한쪽만 빈 가격, 정수가 아닌 금액, 전체가 빈 가격 컬럼(수식 캐시 없음)
- [x] 검증 기준선 (`python -m backend.collector.dump_layout <파일>`):

  | 양식 | 데이터 행 | 임대조건 조합 | 검토필요 컬럼 |
  |------|----------|--------------|-------------|
  | 청년 26년 | 420 | 4 | 0 |
  | 신혼Ⅰ 26년 | 81 | 4 | 0 |
  | 신혼Ⅱ 26년 | 67 | 2 | 0 |
  | 신혼Ⅰ 25년 | 166 | 4 | 0 |

  - 25년 양식이 코드 수정 없이 파싱되므로 연도별 분기는 두지 않는다
  - CSV로 내려받은 파일은 계층 행이 아예 없어 복원 불가 → `임대조건 N` 폴백

### 0-5. 배치 지오코딩
- [x] VWorld API 비동기 호출 (동시 4, 타임아웃 15s, 재시도 2회) — `backend/collector/geocoder.py`
- [x] 중복 주소 제거 후 호출 (주택 568건 → 고유 주소 222건, 61% 절감)
- [x] 원본 주소 보존, 정제 주소와 분리 저장 (`address_raw` / `address_refined`)
- [x] refineAddress는 그대로 포팅하지 않고 실제 주소로 검증 후 적용
  - 표본 30건에서 원문·정제 모두 30/30 성공 → LH 주소엔 정제가 불필요
  - 괄호 절단만 폴백으로 남기고 행정구역 치환·특수문자 제거는 버렸다
  - 시도 순서: 원문 ROAD → 정제 ROAD → 정제 PARCEL
- [x] 실패 주소 로깅 + 부분 재시도
  - VWorld가 못 찾았다고 답한 주소만 캐시에 남긴다. `--retry-failed`로 다시 부를 수 있다
  - 네트워크·키·한도 오류는 남기지 않아 주택이 미처리로 남고, 다음 실행에서 자동 재시도한다
- [x] 검증: 222건 전부 성공, 좌표 전부 서울 범위 내, 재실행 시 VWorld 호출 0건

### 0-6. 중복 처리 방지
- [x] 다운로드 후 내용 해시가 같으면 중복 저장 생략
- [x] 같은 수집 작업을 재실행해도 중복 데이터가 생기지 않음 (멱등성)
- [x] 해시가 같아도 파싱이 안 끝났으면 파싱만 재시도
- [x] 주택 교체를 트랜잭션으로 처리 (`backend/sql/002_replace_housing_units.sql`) — 중간 실패 시 기존 데이터 유지
- [x] 정정 공고가 새 fileId로 오면 새 파일이 전부 파싱된 뒤 옛 파일의 주택을 내린다 (`대체됨`)
- [x] Supabase SQL Editor에서 `002_replace_housing_units.sql` 실행 (신혼Ⅱ 67건 재적재로 교체·롤백 확인)
- 사람이 admin에서 실행하므로 ETag 조건부 다운로드는 두지 않는다

### 0-7. Admin 페이지
- [ ] `/admin` 라우트 + 허용 이메일 화이트리스트 (Supabase Auth 최소 도입)
- [ ] LH 공고 목록 + 필터 (지역, 유형, 상태)
- [ ] 공고별 처리 상태 표시 (첨부 있음/없음, 파싱 완료/실패/미처리)
- [ ] "LH에서 가져오기" — `backend/collector/attachments.py` 재사용
- [ ] 수동 xlsx 업로드 — 브라우저에서 Storage로 직접 올린다
  - Vercel 함수 body 제한 4.5MB, 25년 신혼Ⅰ 파일이 2.8MB라 여유가 없다
  - 경로 규칙은 `storage.build_storage_path()`를 그대로 쓴다
- [ ] 파싱 미리보기 후 저장 — 검토필요 컬럼이 있으면 저장 차단
- [ ] 재업로드 시 해당 공고의 housing_units·rental_options 교체
- [ ] 파싱 실패 시 마지막 정상 데이터 유지
- [ ] 공고 상태(취소·마감) 갱신

---

## Phase 1 — API 서버 + 프론트 연결 확대

### 1-1. FastAPI 조회 API
- [ ] `GET /notices` — 공고 목록 (필터: 지역, 대상, 상태) + 페이지네이션
- [ ] `GET /notices/{id}` — 공고 상세 + 주택 목록 (페이지네이션, 무제한 포함 금지)
- [ ] `GET /housing` — 주택 검색 (지역, 면적, 가격 범위, bbox, 최대 결과 수)
- [ ] 좌표 미확인 주택은 목록에 남기되 지도에서 제외
- [ ] API는 공고·주택·임대조건·출처를 보존하는 응답을 제공
- [ ] 프론트 어댑터에서 기존 LocationData 타입으로 변환 (API 응답에서 계층·공고ID·출처를 버리지 않음)

### 1-2. Next.js 연동 확대
- [ ] NavigationWrapper 탭 전체 활성화
- [ ] 공고 선택 → 주택 목록 로드 → 어댑터 → 마커 파이프라인
- [ ] 필터 패널과 연동 (가격 필터에 적용 계층 구분 반영)
- [ ] 모바일 기본 사용성 확보

---

## Phase 2 — 로그인 + 설문 + 추천

### 2-1. 인증
- [ ] Supabase Auth 설정 (Google OAuth)
- [ ] Next.js 로그인/로그아웃 UI
- [ ] FastAPI에서 Supabase JWT 검증 미들웨어
- [ ] RLS 정책: 본인 데이터만 접근
- [ ] 로그인 취소·실패·세션 만료 처리
- [ ] 사용자 A가 B의 프로필·관심 공고에 접근하지 못하는지 검증
- [ ] 계정 삭제 시 개인 데이터 정리

### 2-2. 설문
- [ ] DB: user_profiles (관심 대상, 희망 지역, 주거 조건)
- [ ] `GET /me/profile`, `PATCH /me/profile`
- [ ] Next.js: 설문 3단계 UI (관심 대상 → 지역 → 조건)
- [ ] 재방문 시 설문 스킵, 수정 가능
- [ ] 설문 수정 후 추천 갱신
- [ ] 설문 미완료 상태 화면

### 2-3. 추천
- [ ] 추천 로직 v1 (`docs/ZIZIZIP_2.0_실행기획안.md` 규칙 구현)
  - 관심 대상 × 공고 모집 대상 교집합
  - 희망 지역 일치
  - 예산 내 임대조건 (동일 주택 동일 세트 내, 적용 계층 구분 비교)
  - 적용 계층 확인/미확인 구분 표시
- [ ] `GET /me/recommendations` + 페이지네이션
- [ ] 추천 없음 화면, 가격 적용 계층 미확인 안내
- [ ] 정렬: 대상 태그 → 선호 일치 수 → 마감 순 → ID 순

### 2-4. 관심 공고
- [ ] `POST /me/favorites`, `DELETE /me/favorites/{id}`, `GET /me/favorites`
- [ ] Next.js: 관심 저장·해제 UI, 관심 목록 화면

---

## Phase 3 — 안정화 + 확장

### 3-1. 운영 안정화
- [ ] Supabase 일시정지 감지·화면 안내·복구 절차
- [ ] 마감된 공고의 첨부 접근 유효기간 확인

### 3-2. 자동화 (물량이 늘면)
- [ ] 수집 CLI를 GitHub Actions cron으로 (일 1회 + workflow_dispatch)
- [ ] 자동 실행과 수동 실행의 동시 실행 제한
- [ ] 실패 시 알림 (issue 자동 생성 또는 로그)
- [ ] HTML 구조 변경·첨부 추출 실패 감지 (fileId 패턴 검증)
- [ ] 정정 공고에서 삭제된 주택 처리
- [ ] 목록에서 일시적으로 사라진 공고를 취소로 단정하지 않음

### 3-3. 파서 확장
- [ ] 고령자 매입임대 Excel 양식 확보 + 파서 추가
- [ ] 다른 지역본부 양식 호환성 검증
- [ ] 일반 매입임대 양식 대응

### 3-4. 미정
- [ ] SH/GH 공고 대응 (API 엔드포인트 조사부터)
- [ ] 카카오 등 추가 소셜 로그인

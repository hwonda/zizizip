import { UseQueryResult, useQueries, useQuery } from '@tanstack/react-query';
import { NoticeDetailResponse, NoticeListResponse } from '@/types/notice';

// 배포에서는 vercel.json이, 개발에서는 next.config.ts의 rewrite가 FastAPI로 넘긴다.
const API_BASE = '/api/py';

// 공고는 사람이 admin에서 올려야 바뀌므로 자주 다시 받을 이유가 없다.
const STALE_TIME = 5 * 60 * 1000;

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`요청 실패 (${ response.status })`);
  }
  return response.json();
}

// FastAPI의 size 상한과 같다.
const PAGE_SIZE = 100;

/**
 * 공고를 끝 페이지까지 받는다. 지역·유형 필터는 받은 뒤 화면에서 건다.
 * 접수마감 공고는 수집·보관만 하고 목록에는 내보내지 않는다(openOnly). 지역 이름 목록을 만들 때만 전부 받는다.
 */
async function fetchNotices(openOnly: boolean): Promise<NoticeListResponse> {
  const items: NoticeListResponse['items'] = [];
  let total = 0;

  for (let page = 1; ; page += 1) {
    const params = new URLSearchParams({
      page: String(page),
      size: String(PAGE_SIZE),
      open_only: String(openOnly),
    });
    const response = await fetchJson<NoticeListResponse>(`${ API_BASE }/notices?${ params.toString() }`);
    items.push(...response.items);
    total = response.total;
    if (response.items.length < PAGE_SIZE || items.length >= total) break;
  }

  return { items, total, page: 1, size: items.length };
}

export const useNoticesQuery = () => {
  return useQuery({
    queryKey: ['notices', 'list'],
    queryFn: () => fetchNotices(true),
    staleTime: STALE_TIME,
  });
};

/**
 * 지금까지 수집된 모든 공고(접수마감 포함)의 지역 값. 희망 지역 선택지를 데이터에 실제로 쓰이는 이름으로 만든다.
 * 지역 이름은 거의 바뀌지 않아 한 번 받으면 오래 쓴다.
 */
export const useNoticeRegionNamesQuery = () => {
  return useQuery({
    queryKey: ['notices', 'region-names'],
    queryFn: async () => {
      const { items } = await fetchNotices(false);
      return [...new Set(items.map((notice) => notice.region).filter((region): region is string => !!region))];
    },
    staleTime: 60 * 60 * 1000,
  });
};

/**
 * 도착한 응답만 모은다.
 *
 * 모듈 수준에 두어야 react-query가 결과를 메모이즈해서 반환 참조가 매 렌더 바뀌지 않는다.
 * 컴포넌트 안에서 결과 배열을 가공하면 참조가 계속 새로 생겨 지도 갱신이 무한히 돈다.
 */
function combineDetails(results: UseQueryResult<NoticeDetailResponse>[]) {
  return {
    details: results.flatMap((result) => (result.data ? [result.data] : [])),
    isLoading: results.some((result) => result.isLoading),
  };
}

/** 선택된 공고들의 주택을 각각 불러온다. 공고 하나가 420건이라 캐시가 중요하다. */
export const useNoticeDetailQueries = (panIds: string[]) => {
  return useQueries({
    queries: panIds.map((panId) => ({
      queryKey: ['notices', 'detail', panId],
      queryFn: () => fetchJson<NoticeDetailResponse>(`${ API_BASE }/notices/${ panId }`),
      staleTime: STALE_TIME,
    })),
    combine: combineDetails,
  });
};

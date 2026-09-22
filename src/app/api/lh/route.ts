import { NextResponse } from 'next/server';
import { LHNotice } from '@/types/lh';

/** 서울특별시 지역 코드. LH API가 서버에서 걸러준다. */
const SEOUL_CNP_CD = '11';
/** 매입임대 공고유형 코드. 이 값은 서버 필터가 먹지 않아 받은 뒤 걸러낸다. */
const MAEIPIMDAE_AIS_TP_CD = '26';
/** 서울 전체 공고가 20건 안팎이라 한 페이지로 충분하다. */
const PAGE_SIZE = '100';

export async function GET() {
  try {
    const apiKey = process.env.NEXT_PUBLIC_LH_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { error: 'LH API key is not configured' },
        { status: 500 },
      );
    }

    const params = new URLSearchParams({
      ServiceKey: apiKey,
      PG_SZ: PAGE_SIZE,
      PAGE: '1',
      CNP_CD: SEOUL_CNP_CD,
    });

    const apiUrl = `http://apis.data.go.kr/B552555/lhLeaseNoticeInfo1/lhLeaseNoticeInfo1?${ params.toString() }`;

    const response = await fetch(apiUrl);

    if (!response.ok) {
      throw new Error(`LH API request failed with status: ${ response.status }`);
    }

    const data = await response.json();

    // 응답이 [metadata, { dsList }] 배열로 오거나 { dsList } 객체로 온다.
    const payload = Array.isArray(data) && data.length > 1 ? data[1] : data;
    const notices: LHNotice[] = payload?.dsList ?? [];

    return NextResponse.json({
      ...payload,
      dsList: notices.filter((notice) => notice.AIS_TP_CD === MAEIPIMDAE_AIS_TP_CD),
    });
  } catch (error) {
    console.error('[LH API] Error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unknown error occurred' },
      { status: 500 },
    );
  }
}

import { NextRequest, NextResponse } from 'next/server';

interface VWorldAddressStructure {
  level1?: string;
  level2?: string;
  level3?: string;
  level4L?: string;
}

interface VWorldGetAddressResponse {
  response?: {
    status?: string;
    result?: { structure?: VWorldAddressStructure }[];
  };
}

/**
 * 좌표 → 시·도 / 시·군·구 / 읍·면·동 (VWorld 역지오코딩).
 * 키를 브라우저에 드러내지 않고, 업로드 라우트와 같은 환경변수를 쓰려고 서버에서 부른다.
 */
export async function GET(request: NextRequest) {
  const lat = Number(request.nextUrl.searchParams.get('lat'));
  const lon = Number(request.nextUrl.searchParams.get('lon'));
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return NextResponse.json({ error: 'lat, lon이 필요합니다.' }, { status: 400 });
  }

  const apiKey = process.env.NEXT_PUBLIC_VWORLD_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: 'VWorld API 키가 없습니다.' }, { status: 500 });
  }

  const url = `https://api.vworld.kr/req/address?service=address&request=getAddress&version=2.0&crs=epsg:4326&point=${ lon },${ lat }&format=json&type=PARCEL&simple=true&key=${ apiKey }`;

  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
    const data = (await response.json()) as VWorldGetAddressResponse;
    const structure = data.response?.status === 'OK' ? data.response.result?.[0]?.structure : undefined;
    if (!structure?.level1) {
      // 강·바다·국외 등 주소가 없는 곳. 정상 응답이므로 200으로 빈 목록을 준다
      // (404로 주면 브라우저 콘솔에 리소스 오류가 찍힌다).
      return NextResponse.json({ parts: [] });
    }
    // 읍·면이 있으면 그것을, 없으면 법정동을 마지막 칸으로 쓴다.
    const parts = [structure.level1, structure.level2, structure.level3 || structure.level4L]
      .filter((part): part is string => !!part && part.trim().length > 0);
    return NextResponse.json(
      { parts },
      // 같은 좌표(소수 셋째 자리로 반올림해 들어온다)는 하루 동안 다시 묻지 않아도 된다.
      { headers: { 'Cache-Control': 'public, max-age=86400' } },
    );
  } catch {
    return NextResponse.json({ parts: [] }, { status: 502 });
  }
}

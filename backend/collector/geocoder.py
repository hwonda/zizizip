"""주소를 좌표로 바꾼다.

    python -m backend.collector.geocoder              좌표 없는 주택 전부
    python -m backend.collector.geocoder --limit 20   일부만
    python -m backend.collector.geocoder --retry-failed   못 찾았던 주소까지 다시

같은 건물에 여러 호실이 들어 있어 주소는 크게 중복된다(568건 → 222건).
중복을 먼저 접고, 접은 결과는 geocode_cache에 남겨 다음 공고에서 재사용한다.

1.0의 refineAddress를 그대로 옮기지 않았다. LH 주소는 이미
'서울특별시 …'로 정규화돼 있고 괄호가 붙어도 VWorld가 그대로 찾아낸다
(표본 30건 전부 성공). 정제는 원문이 실패했을 때의 폴백으로만 쓴다.

결과는 셋으로 나눈다. '실패'는 VWorld가 주소를 못 찾았다고 답한 것이라 캐시에 남긴다.
'일시오류'는 네트워크·키·한도 문제로 답을 못 받은 것이라 아무것도 남기지 않아서
주택이 미처리로 남고, 다음 실행에서 자동으로 다시 시도한다.
"""

from __future__ import annotations

import argparse
import asyncio
import re
import sys
from dataclasses import dataclass

import httpx

from backend.collector import repository
from backend.config import settings

VWORLD_URL = "https://api.vworld.kr/req/address"

#: 동시 요청 수. VWorld가 분당 한도를 두고 있어 넉넉히 잡지 않는다.
CONCURRENCY = 4
TIMEOUT = 15.0
RETRIES = 2
RETRY_WAIT = 1.0

STATUS_OK = "성공"
STATUS_NOT_FOUND = "실패"
STATUS_TRANSIENT = "일시오류"

_WS = re.compile(r"\s+")


class VWorldError(Exception):
    """VWorld가 주소 판단 대신 오류로 답했다 (키 오류, 호출 한도, 서버 오류 등)."""


def refine_address(raw: str) -> str:
    """괄호 이후를 떼어낸 도로명 주소만 남긴다.

    '… 논현로12길 23-5(개포동,T&K개포) T&K개포' → '… 논현로12길 23-5'
    괄호 안은 법정동·건물명이라 도로명 검색에는 필요 없다.
    """
    return _WS.sub(" ", raw.split("(")[0]).strip()


@dataclass(frozen=True)
class GeocodeResult:
    address_raw: str
    address_refined: str | None
    lat: float | None
    lon: float | None
    status: str
    error_message: str | None = None


async def _call(client: httpx.AsyncClient, address: str, address_type: str) -> tuple[float, float] | None:
    """VWorld 한 번 호출. 주소를 못 찾으면 None, 답을 못 받으면 예외."""
    response = await client.get(
        VWORLD_URL,
        params={
            "service": "address",
            "request": "getCoord",
            "version": "2.0",
            "crs": "epsg:4326",
            "address": address,
            "refine": "true",
            "simple": "false",
            "format": "json",
            "type": address_type,
            "key": settings.VWORLD_API_KEY,
        },
    )
    response.raise_for_status()
    body = response.json().get("response", {})

    status = body.get("status")
    if status == "NOT_FOUND":
        return None
    if status != "OK":
        code = (body.get("error") or {}).get("code", "응답 형식 오류")
        raise VWorldError(f"VWorld {status}: {code}")

    point = (body.get("result") or {}).get("point")
    if not point:
        return None
    return float(point["y"]), float(point["x"])


def _describe(exc: Exception) -> str:
    """오류를 한 줄로 옮긴다. httpx 메시지엔 API 키가 든 URL이 들어 있어 쓰지 않는다."""
    if isinstance(exc, httpx.HTTPStatusError):
        return f"HTTP {exc.response.status_code}"
    if isinstance(exc, VWorldError):
        return str(exc)
    return type(exc).__name__


async def geocode_one(client: httpx.AsyncClient, raw: str) -> GeocodeResult:
    """주소 하나를 좌표로 바꾼다. 원문 → 정제 → 지번 순으로 시도한다."""
    refined = refine_address(raw)
    attempts = [(raw, "ROAD"), (refined, "ROAD"), (refined, "PARCEL")]
    last_error: str | None = None

    for query, address_type in attempts:
        for attempt in range(RETRIES + 1):
            try:
                point = await _call(client, query, address_type)
            except (httpx.HTTPError, VWorldError, ValueError, KeyError, TypeError) as exc:
                last_error = _describe(exc)
                if attempt < RETRIES:
                    await asyncio.sleep(RETRY_WAIT)
                    continue
                break

            if point:
                return GeocodeResult(
                    address_raw=raw,
                    address_refined=query if query != raw else None,
                    lat=point[0],
                    lon=point[1],
                    status=STATUS_OK,
                )
            break  # 응답은 왔는데 결과가 없다. 재시도해도 같으니 다음 방식으로.

    # 한 번이라도 답을 못 받았다면 '없는 주소'라고 단정할 수 없다.
    return GeocodeResult(
        address_raw=raw,
        address_refined=refined,
        lat=None,
        lon=None,
        status=STATUS_TRANSIENT if last_error else STATUS_NOT_FOUND,
        error_message=last_error or "좌표를 찾지 못했다",
    )


async def geocode_all(addresses: list[str]) -> list[GeocodeResult]:
    """주소 목록을 동시 요청 수를 제한하며 지오코딩한다."""
    semaphore = asyncio.Semaphore(CONCURRENCY)

    async with httpx.AsyncClient(timeout=TIMEOUT) as client:

        async def bounded(address: str) -> GeocodeResult:
            async with semaphore:
                return await geocode_one(client, address)

        return await asyncio.gather(*(bounded(a) for a in addresses))


def run(limit: int = 0, retry_failed: bool = False) -> int:
    """좌표가 없는 주택의 주소를 채운다. 좌표를 얻지 못한 주소 수를 반환한다.

    Args:
        limit: 처리할 주소 수 (0이면 전체)
        retry_failed: VWorld가 못 찾았다고 답해 캐시에 남은 주소까지 다시 부른다
    """
    if retry_failed:
        print(f"못 찾았던 주택 {repository.requeue_failed_geocodes()}건을 다시 시도한다")

    addresses = repository.pending_addresses()
    if limit:
        addresses = addresses[:limit]

    if not addresses:
        print("좌표가 필요한 주소가 없다")
        return 0

    cached = repository.get_geocode_cache(addresses)
    if retry_failed:
        cached = {a: r for a, r in cached.items() if r["status"] == STATUS_OK}
    missing = [a for a in addresses if a not in cached]
    print(f"주소 {len(addresses)}건 — 캐시 {len(cached)}건, 신규 호출 {len(missing)}건")

    results = asyncio.run(geocode_all(missing)) if missing else []
    answered = [r for r in results if r.status != STATUS_TRANSIENT]
    for result in answered:
        repository.save_geocode(result)

    coords = {
        **{a: (r["lat"], r["lon"], r["status"]) for a, r in cached.items()},
        **{r.address_raw: (r.lat, r.lon, r.status) for r in answered},
    }
    updated = repository.apply_coords(coords)

    not_found = sum(1 for _, _, status in coords.values() if status != STATUS_OK)
    transient = len(results) - len(answered)
    print(f"좌표 반영: 주택 {updated}건, 못 찾은 주소 {not_found}건, 일시오류 {transient}건")

    for result in results:
        if result.status == STATUS_NOT_FOUND:
            print(f"  못 찾음: {result.address_raw!r}")
        elif result.status == STATUS_TRANSIENT:
            print(f"  일시오류(다음 실행에서 재시도): {result.address_raw!r} — {result.error_message}")

    return not_found + transient


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="backend.collector.geocoder", description="주소 → 좌표")
    parser.add_argument("--limit", type=int, default=0, help="처리할 주소 수 (0이면 전체)")
    parser.add_argument("--retry-failed", action="store_true", help="못 찾았던 주소까지 다시 시도")
    args = parser.parse_args(argv)
    return 1 if run(args.limit, retry_failed=args.retry_failed) else 0


if __name__ == "__main__":
    sys.exit(main())

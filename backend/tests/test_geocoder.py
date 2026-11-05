"""VWorld 장애가 '없는 주소'로 굳어지지 않는지 확인한다."""

from __future__ import annotations

import asyncio

import httpx
import pytest

from backend.collector import geocoder

ADDRESS = "서울특별시 강남구 논현로12길 23-5(개포동)"
SECRET = "SENTINEL_KEY"


def geocode_with(handler) -> geocoder.GeocodeResult:
    async def call():
        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as client:
            return await geocoder.geocode_one(client, ADDRESS)

    return asyncio.run(call())


@pytest.fixture(autouse=True)
def fast_and_keyed(monkeypatch):
    monkeypatch.setattr(geocoder, "RETRY_WAIT", 0)
    monkeypatch.setattr(geocoder.settings, "VWORLD_API_KEY", SECRET)


def body(status: str, **extra) -> dict:
    return {"response": {"status": status, **extra}}


def test_found():
    result = geocode_with(
        lambda r: httpx.Response(200, json=body("OK", result={"point": {"x": "127", "y": "37"}}))
    )
    assert (result.status, result.lat, result.lon) == (geocoder.STATUS_OK, 37.0, 127.0)


def test_not_found_is_a_final_answer():
    result = geocode_with(lambda r: httpx.Response(200, json=body("NOT_FOUND")))
    assert result.status == geocoder.STATUS_NOT_FOUND


def test_service_error_is_transient():
    payload = body("ERROR", error={"code": "OVER_REQUEST_LIMIT"})
    result = geocode_with(lambda r: httpx.Response(200, json=payload))
    assert result.status == geocoder.STATUS_TRANSIENT
    assert "OVER_REQUEST_LIMIT" in result.error_message


def test_http_error_is_transient_and_hides_key():
    result = geocode_with(lambda r: httpx.Response(503))
    assert result.status == geocoder.STATUS_TRANSIENT
    assert SECRET not in result.error_message


def test_error_then_not_found_is_still_transient():
    """원문 조회가 오류였다면 나머지가 NOT_FOUND여도 없는 주소라고 단정할 수 없다."""
    calls = []

    def handler(request):
        calls.append(request)
        if len(calls) <= geocoder.RETRIES + 1:
            return httpx.Response(503)
        return httpx.Response(200, json=body("NOT_FOUND"))

    assert geocode_with(handler).status == geocoder.STATUS_TRANSIENT


class FakeRepository:
    def __init__(self, cache: dict | None = None):
        self.cache = cache or {}
        self.saved = []
        self.applied = {}
        self.requeued = False

    def requeue_failed_geocodes(self):
        self.requeued = True
        return len(self.cache)

    def pending_addresses(self):
        return [ADDRESS]

    def get_geocode_cache(self, addresses):
        return self.cache

    def save_geocode(self, result):
        self.saved.append(result)

    def apply_coords(self, coords):
        self.applied = coords
        return len(coords)


def run_with(monkeypatch, repo, result_status, **kwargs) -> int:
    monkeypatch.setattr(geocoder, "repository", repo)

    async def fake_all(addresses):
        return [
            geocoder.GeocodeResult(a, None, None, None, result_status, "오류") for a in addresses
        ]

    monkeypatch.setattr(geocoder, "geocode_all", fake_all)
    return geocoder.run(**kwargs)


def test_transient_result_leaves_no_trace(monkeypatch):
    repo = FakeRepository()
    assert run_with(monkeypatch, repo, geocoder.STATUS_TRANSIENT) == 1
    assert repo.saved == []
    assert repo.applied == {}


def test_not_found_result_is_cached(monkeypatch):
    repo = FakeRepository()
    assert run_with(monkeypatch, repo, geocoder.STATUS_NOT_FOUND) == 1
    assert len(repo.saved) == 1
    assert repo.applied[ADDRESS][2] == geocoder.STATUS_NOT_FOUND


def test_cached_failure_is_reused_unless_retrying(monkeypatch):
    cache = {ADDRESS: {"lat": None, "lon": None, "status": geocoder.STATUS_NOT_FOUND}}

    repo = FakeRepository(cache)
    run_with(monkeypatch, repo, geocoder.STATUS_OK)
    assert repo.saved == []

    repo = FakeRepository(cache)
    run_with(monkeypatch, repo, geocoder.STATUS_OK, retry_failed=True)
    assert repo.requeued
    assert len(repo.saved) == 1

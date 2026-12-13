"""정정 공고가 새 fileId로 올라올 때 옛 파일이 언제 내려가는지 확인한다."""

from __future__ import annotations

import pytest

from backend.collector import __main__ as collector
from backend.collector import attachments, ingest


class FakeRepository:
    def __init__(self):
        self.retired = []
        self.statuses = {}

    def upsert_notice(self, notice):
        return 1

    def get_notice_file(self, notice_id, file_id):
        return None

    def upsert_notice_file(self, **kwargs):
        return int(kwargs["file_id"])

    def mark_file_parsed(self, file_id, *, status, error=None):
        self.statuses[file_id] = status

    def retire_stale_files(self, notice_id, current_file_ids):
        self.retired.append(current_file_ids)
        return 1


@pytest.fixture
def repo(monkeypatch):
    fake = FakeRepository()
    monkeypatch.setattr(collector, "repository", fake)
    monkeypatch.setattr(collector.storage, "upload_attachment", lambda path, content: path)
    monkeypatch.setattr(attachments, "fetch_html", lambda url: "<html>")
    monkeypatch.setattr(
        attachments,
        "download_attachment",
        lambda file_id: attachments.DownloadResult(
            content=file_id.encode(),
            size=1,
            sha256=file_id,
            is_xlsx=True,
            content_type="",
        ),
    )
    return fake


def listing(monkeypatch, *file_ids):
    monkeypatch.setattr(
        attachments,
        "extract_supply_list_files",
        lambda html: [attachments.Attachment(f, f"{f}.xlsx") for f in file_ids],
    )
    monkeypatch.setattr(attachments, "list_all_attachments", lambda html: [])


def collect() -> None:
    counters = {"files_downloaded": 0, "files_parsed": 0, "units_created": 0}
    collector._collect_one(
        {"PAN_ID": "P", "DTL_URL": "http://lh", "AIS_TP_CD_NM": "매입임대"}, counters
    )


def test_old_files_retire_after_every_new_file_parses(monkeypatch, repo):
    listing(monkeypatch, "11", "22")
    monkeypatch.setattr(
        ingest, "ingest_xlsx", lambda *a, **k: ingest.IngestResult(units=1, options=1, price_sets=1)
    )
    collect()
    assert repo.retired == [{"11", "22"}]


def test_old_files_stay_when_a_new_file_needs_review(monkeypatch, repo):
    listing(monkeypatch, "11", "22")

    def ingest_xlsx(content, *, notice_id, file_id):
        if file_id == 22:
            raise ingest.ReviewRequired("순번 끊김")
        return ingest.IngestResult(units=1, options=1, price_sets=1)

    monkeypatch.setattr(ingest, "ingest_xlsx", ingest_xlsx)
    collect()
    assert repo.retired == []
    assert repo.statuses[22] == "검토필요"


def test_old_files_stay_when_listing_is_empty(monkeypatch, repo):
    """목록을 못 읽은 것일 수도 있으니 비어 있다고 데이터를 지우지 않는다."""
    listing(monkeypatch)
    collect()
    assert repo.retired == []

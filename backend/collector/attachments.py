"""LH 상세 페이지에서 공급주택목록 첨부파일을 찾아 내려받는다.

PoC(poc/lh_attachment_poc.py)에서 검증된 방식: 쿠키 없이 fileId만으로 다운로드된다.
"""

from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass

import httpx

LH_SITE_BASE = "https://apply.lh.or.kr"
LH_FILE_URL = f"{LH_SITE_BASE}/lhapply/lhFile.do"

UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/120.0.0.0 Safari/537.36"
)

XLSX_MAGIC = b"PK\x03\x04"

# fileDownLoad('68596948');">26년_3차_청년매입임대_공급주택목록_서울지역본부.xlsx</a>
_FILE_LINK_RE = re.compile(r"fileDownLoad\('(\d+)'\);?\">([^<]+\.xlsx)")
_FILE_ID_RE = re.compile(r"fileDownLoad\('(\d+)'\)")
_ANY_FILE_RE = re.compile(r"fileDownLoad\('(\d+)'\);?\">([^<]+)<")


@dataclass
class Attachment:
    """공고 상세에서 추출한 첨부파일 참조."""

    file_id: str
    filename: str


@dataclass
class DownloadResult:
    """다운로드한 첨부파일의 내용과 검증 결과."""

    content: bytes
    size: int
    sha256: str
    is_xlsx: bool
    content_type: str


def fetch_html(url: str) -> str:
    """상세 페이지 HTML을 가져온다."""
    with httpx.Client(timeout=30, follow_redirects=True) as client:
        resp = client.get(url, headers={"User-Agent": UA})
        resp.raise_for_status()
        return resp.text


def extract_supply_list_files(html: str) -> list[Attachment]:
    """공급주택목록 첨부파일의 fileId와 파일명을 추출한다.

    1차: 파일명이 링크에 바로 붙어 있는 패턴에서 '공급주택'/'주택목록' 매칭
    2차: 실패하면 '공급주택목록' 텍스트 주변에서 fileId를 찾는다.
    """
    results = [
        Attachment(file_id=fid, filename=name.strip())
        for fid, name in _FILE_LINK_RE.findall(html)
        if "공급주택" in name or "주택목록" in name
    ]
    if results:
        return results

    seen: set[str] = set()
    for m in re.finditer("공급주택목록", html):
        chunk = html[max(0, m.start() - 500) : m.end() + 500]
        for fid_match in _FILE_ID_RE.finditer(chunk):
            fid = fid_match.group(1)
            if fid in seen:
                continue
            seen.add(fid)
            tail = chunk[fid_match.start() : fid_match.start() + 200]
            name_match = re.search(r">([^<]*\.xlsx)", tail)
            filename = name_match.group(1).strip() if name_match else f"공급주택목록_{fid}.xlsx"
            results.append(Attachment(file_id=fid, filename=filename))

    return results


def list_all_attachments(html: str) -> list[Attachment]:
    """상세 페이지의 모든 첨부파일. 추출 실패 원인을 진단할 때 쓴다."""
    return [Attachment(file_id=fid, filename=name.strip()) for fid, name in _ANY_FILE_RE.findall(html)]


def download_attachment(file_id: str) -> DownloadResult:
    """fileId로 첨부파일을 내려받고 해시와 형식을 확인한다."""
    with httpx.Client(timeout=60, follow_redirects=True) as client:
        resp = client.get(LH_FILE_URL, params={"fileid": file_id}, headers={"User-Agent": UA})
        resp.raise_for_status()
        content = resp.content

    return DownloadResult(
        content=content,
        size=len(content),
        sha256=hashlib.sha256(content).hexdigest(),
        is_xlsx=content[:4] == XLSX_MAGIC,
        content_type=resp.headers.get("Content-Type", ""),
    )

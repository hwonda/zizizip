"""원본 첨부파일을 Supabase Storage에 보관한다."""

from __future__ import annotations

from pathlib import PurePosixPath

from backend.config import settings
from backend.database import get_supabase_admin

XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def build_storage_path(pan_id: str, file_id: str, filename: str) -> str:
    """Storage 경로를 만든다.

    Storage 키는 ASCII만 받는데 LH 파일명은 한글이라 그대로 쓸 수 없다.
    (pan_id, file_id)로 이미 유일하므로 확장자만 살린다.
    원본 파일명은 notice_files.filename에 보존된다.
    """
    suffix = PurePosixPath(filename).suffix or ".xlsx"
    return f"{pan_id}/{file_id}{suffix}"


def upload_attachment(path: str, content: bytes) -> str:
    """첨부파일을 업로드하고 저장 경로를 반환한다.

    같은 경로로 재실행하면 덮어쓴다(upsert).
    """
    client = get_supabase_admin()
    client.storage.from_(settings.STORAGE_BUCKET).upload(
        path=path,
        file=content,
        file_options={"content-type": XLSX_MIME, "upsert": "true"},
    )
    return path


def ensure_bucket() -> None:
    """버킷이 없으면 만든다. 첫 실행에서만 의미가 있다."""
    client = get_supabase_admin()
    existing = {b.name for b in client.storage.list_buckets()}
    if settings.STORAGE_BUCKET not in existing:
        client.storage.create_bucket(settings.STORAGE_BUCKET)

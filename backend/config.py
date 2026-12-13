from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

# Load .env.local from the project root (two levels up from backend/)
_env_path = Path(__file__).resolve().parent.parent / ".env.local"
load_dotenv(_env_path)


class Settings:
    """Application settings loaded from environment variables."""

    SUPABASE_URL: str = os.getenv("SUPABASE_URL", "")
    SUPABASE_KEY: str = os.getenv("SUPABASE_KEY", "")
    # 수집기 전용. RLS상 anon 키로는 쓰기가 막혀 있어 service_role이 필요하다.
    SUPABASE_SERVICE_KEY: str = os.getenv("SUPABASE_SERVICE_KEY", "")
    STORAGE_BUCKET: str = os.getenv("STORAGE_BUCKET", "lh-attachments")
    VWORLD_API_KEY: str = os.getenv("NEXT_PUBLIC_VWORLD_API_KEY", "")
    LH_API_KEY: str = os.getenv("NEXT_PUBLIC_LH_API_KEY", "")
    FRONTEND_URL: str = os.getenv("FRONTEND_URL", "http://localhost:8253")


settings = Settings()

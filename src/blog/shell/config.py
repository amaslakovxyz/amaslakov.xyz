"""Runtime settings (env-driven). Boundary — pydantic-settings."""

from __future__ import annotations

from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

from blog.core.models import SiteId

# src/blog/shell/config.py -> parents[3] == repository root
_APP_ROOT = Path(__file__).resolve().parents[3]
# Written into the Lambda package by scripts/build-lambda.sh (build info and
# the packaged content root). Absent locally; real env vars take precedence.
_BUILD_ENV = Path(__file__).resolve().parents[1] / "build.env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="BLOG_", env_file=_BUILD_ENV, extra="ignore")

    content_root: Path = _APP_ROOT / "content"
    # Force a site locally regardless of Host header (dev convenience).
    dev_site: SiteId | None = None
    # Build info, injected at build time (build.env). Absent locally.
    git_sha: str | None = None
    deployed_at: str | None = None  # ISO date, e.g. "2026-10-20"


def get_settings() -> Settings:
    return Settings()

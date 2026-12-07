"""Read the nomad data files of a site and return domain models. I/O only.

Files live in ``content/<site>/data/``: ``now.yaml``, ``lairs.yaml``, ``trips.yaml``,
``guestbook.yaml``. Each one is optional. The site keeps no runtime state: the data
changes only through Git commits (by hand now, by a bot later), then a deploy.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import yaml

from blog.core.models import GuestNote, Nomad, SiteConfig
from blog.shell.schema import GuestbookFile, LairsFile, NowFile, TripsFile


def _read(path: Path) -> dict[str, Any] | None:
    """A missing, empty, or comment-only file means "not configured" (None)."""
    if not path.is_file():
        return None
    try:
        data = yaml.safe_load(path.read_text(encoding="utf-8"))
    except yaml.YAMLError as exc:
        # CI loads the committed files (tests), so a broken file fails before deploy.
        raise ValueError(f"{path}: invalid YAML: {exc}") from exc
    return data if isinstance(data, dict) and data else None


def load_nomad(content_root: Path, site: SiteConfig) -> Nomad:
    data_dir = content_root / site.site_id / "data"
    now_raw = _read(data_dir / "now.yaml")
    lairs_raw = _read(data_dir / "lairs.yaml")
    trips_raw = _read(data_dir / "trips.yaml")
    notes_raw = _read(data_dir / "guestbook.yaml")

    lairs = LairsFile.model_validate(lairs_raw) if lairs_raw is not None else None
    trips = TripsFile.model_validate(trips_raw) if trips_raw is not None else None
    notes = GuestbookFile.model_validate(notes_raw) if notes_raw is not None else None
    return Nomad(
        now=NowFile.model_validate(now_raw).to_now() if now_raw is not None else None,
        lairs=tuple(lair.to_lair() for lair in lairs.lairs) if lairs else (),
        trips=trips.to_trips() if trips else (),
        notes=tuple(
            GuestNote(name=n.name, origin=n.origin, date=n.date, text=n.text)
            for n in (notes.notes if notes else [])
        ),
        sample=any(f is not None and f.sample for f in (lairs, trips, notes)),
    )

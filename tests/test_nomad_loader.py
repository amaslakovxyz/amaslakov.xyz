from datetime import date
from pathlib import Path

import pytest
from pydantic import ValidationError

from blog.core.sites import SITES
from blog.shell.nomad_loader import load_nomad

SITE = SITES["xyz"]

NOW = """
updated: 2026-12-01
city: Tbilisi
country: GE
lat: 41.72
lon: 44.79
coords: "41.7°N 44.8°E"
tz: Asia/Tbilisi
doing: shipping the site
"""

TRIPS = """
sample: true
places:
  TBS: {city: Tbilisi, country: GE, lat: 41.72, lon: 44.79}
  DPS: {city: Denpasar, country: ID, lat: -8.75, lon: 115.17}
trips:
  - {date: 2026-03-02, from: TBS, to: DPS, title: Bali, essay: on-beginnings}
"""

LAIRS = """
lairs:
  - slug: tbilisi
    city: Tbilisi
    country: GE
    lat: 41.72
    lon: 44.79
    emoji: "🏔"
    role: home base
    colors: ["#1a9ba3", "#3a2a6a"]
    stats: {wifi: 70, cost: 85, sun: 60, vibe: 90, chaos: 65}
    flavor: Every guest is a gift.
"""

NOTES = """
notes:
  - {name: anton, from: Tbilisi, date: 2026-12-07, text: first!}
"""


def write(root: Path, **files: str) -> Path:
    data = root / "xyz" / "data"
    data.mkdir(parents=True)
    for name, body in files.items():
        (data / f"{name}.yaml").write_text(body, encoding="utf-8")
    return root


def test_missing_data_dir_is_empty(tmp_path: Path) -> None:
    n = load_nomad(tmp_path, SITE)
    assert n.now is None and n.lairs == () and n.trips == () and n.notes == ()
    assert n.sample is False


def test_loads_all_files(tmp_path: Path) -> None:
    root = write(tmp_path, now=NOW, trips=TRIPS, lairs=LAIRS, guestbook=NOTES)
    n = load_nomad(root, SITE)
    assert n.now is not None
    assert n.now.place.city == "Tbilisi" and n.now.tz == "Asia/Tbilisi"
    assert n.now.updated == date(2026, 12, 1)
    assert n.trips[0].origin.code == "TBS" and n.trips[0].dest.country == "ID"
    assert n.trips[0].essay == "on-beginnings"
    assert n.lairs[0].stats.vibe == 90 and n.lairs[0].colors == ("#1a9ba3", "#3a2a6a")
    assert n.notes[0].origin == "Tbilisi"
    assert n.sample is True  # trips.yaml says sample: true


def test_trips_sorted_newest_first(tmp_path: Path) -> None:
    body = TRIPS + "  - {date: 2026-06-01, from: DPS, to: TBS, title: Home}\n"
    n = load_nomad(write(tmp_path, trips=body), SITE)
    assert [t.title for t in n.trips] == ["Home", "Bali"]


def test_unknown_place_code_fails(tmp_path: Path) -> None:
    body = TRIPS.replace("to: DPS", "to: XXX")
    with pytest.raises(ValidationError, match="XXX"):
        load_nomad(write(tmp_path, trips=body), SITE)


def test_stat_out_of_range_fails(tmp_path: Path) -> None:
    with pytest.raises(ValidationError):
        load_nomad(write(tmp_path, lairs=LAIRS.replace("wifi: 70", "wifi: 170")), SITE)


def test_bad_color_fails(tmp_path: Path) -> None:
    with pytest.raises(ValidationError):
        load_nomad(write(tmp_path, lairs=LAIRS.replace("#1a9ba3", "red;}")), SITE)


def test_unknown_field_fails(tmp_path: Path) -> None:
    with pytest.raises(ValidationError):
        load_nomad(write(tmp_path, now=NOW + "street: Rustaveli 1\n"), SITE)


def test_repo_content_loads() -> None:
    # The committed data files must stay valid.
    root = Path(__file__).resolve().parents[1] / "content"
    n = load_nomad(root, SITE)
    assert n.now is not None and n.lairs and n.trips


def test_empty_or_comment_only_files_mean_not_configured(tmp_path: Path) -> None:
    root = write(tmp_path, now="# nothing yet\n", trips="", lairs="---\n", guestbook="[]\n")
    n = load_nomad(root, SITE)
    assert n.now is None and n.trips == () and n.lairs == () and n.notes == ()


def test_broken_yaml_names_the_file(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="now.yaml"):
        load_nomad(write(tmp_path, now="city: [unclosed\n"), SITE)

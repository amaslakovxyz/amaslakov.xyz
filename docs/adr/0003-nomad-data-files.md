# 3. Nomad widgets read Git-tracked data files

- Status: proposed
- Date: 2026-12-07
- Area: knowledge
- Implements: content/xyz/data/*.yaml, src/blog/shell/nomad_loader.py,
  src/blog/shell/schema.py, src/blog/core/nomad.py, src/blog/web/static/nomad/,
  src/blog/web/templates/xyz/{index,travel,hello,_nomad}.html

## Context and problem

The .xyz home page becomes a "Terminal Nomad" visit card: a now chip, lair
cards, and separate travel and hello pages. These widgets need data that
changes often (current city, trips, guestbook notes). The site has no
database and no mutable state (ADR 0002). A Telegram bot will later update
the location and post content.

## Decision

1. The widget data lives in four optional YAML files in
   `content/<site>/data/`: `now.yaml`, `lairs.yaml`, `trips.yaml`,
   `guestbook.yaml`. Pydantic models in `shell/schema.py` validate them and
   reject unknown fields.
2. The data changes only through a Git commit and a deploy. The future
   Telegram bot will commit to these files (for example through the GitHub
   API); it will not write to the Lambda.
3. The data is city level. `now.yaml` has a city and coordinates of the city,
   never a street or a future destination. `trips.yaml` holds past trips only.
4. A file with `sample: true` shows a "sample data" badge on the page.
5. The browser widgets read one JSON block (`core/nomad.py::nomad_payload`)
   and make no network calls.

## Consequences

- A location update takes one commit plus one CI deploy (minutes, not
  seconds). This delay also lowers the location-exposure risk.
- The bot needs a GitHub token with write access to this repository only.
  That token is a secret for the bot runtime, not for the site.
- Visitor input (guestbook) is curated: a note appears only after a commit.

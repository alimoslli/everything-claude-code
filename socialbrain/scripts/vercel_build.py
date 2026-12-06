"""Runs during a Vercel build: create the tables and, if the database is empty, seed the
synthetic demo world. A database that already has members is left exactly as it is."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from socialbrain.config import get_settings  # noqa: E402

url = get_settings().database_url
if url.startswith("sqlite"):
    print("No hosted database configured (DATABASE_URL); skipping the demo seed.")
    sys.exit(0)

from socialbrain.cli import _seed  # noqa: E402

print(_seed(150, 7))

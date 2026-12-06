"""Entry point for hosting (Vercel): the SocialBrain API and web app as one ASGI app."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "src"))

from socialbrain.api.app import app  # noqa: E402

__all__ = ["app"]

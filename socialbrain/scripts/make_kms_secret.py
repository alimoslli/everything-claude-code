"""Print a fresh key store for SOCIALBRAIN_KMS_JSON (hosted deployments). Keep the output secret:
anyone with it can open the data sealed under it. Generate it once per deployment, store it as a
sensitive environment variable, and never change it while the database holds data sealed under it."""

import base64
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from socialbrain.privacy.keys import LocalKMS  # noqa: E402

kms = LocalKMS(in_memory=True)
print(base64.b64encode(json.dumps(kms._state).encode()).decode())

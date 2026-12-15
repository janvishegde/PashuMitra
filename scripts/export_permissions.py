"""Rewrite docs/ROLES-AND-PERMISSIONS.md from the permission table.

Run from the repository root:  pashumitra/bin/python scripts/export_permissions.py
"""

import sys
from pathlib import Path

root = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root / "backend"))

from app.core.permissions_doc import render_markdown

(root / "docs" / "ROLES-AND-PERMISSIONS.md").write_text(render_markdown())
print("Wrote docs/ROLES-AND-PERMISSIONS.md")

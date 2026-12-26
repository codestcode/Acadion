"""One-command local launcher for the ACADION FastAPI backend.

Usage (from repo root):
    py start.py
"""

from pathlib import Path
import os
import sys

import uvicorn


def main() -> None:
    api_dir = Path(__file__).resolve().parent / "apps" / "api"
    os.chdir(api_dir)
    if str(api_dir) not in sys.path:
        sys.path.insert(0, str(api_dir))

    print("Starting ACADION API at http://127.0.0.1:8000")
    print("  Health : http://127.0.0.1:8000/api/v1/health")
    print("  Docs   : http://127.0.0.1:8000/docs")
    uvicorn.run("app.main:app", host="127.0.0.1", port=8000, reload=True)


if __name__ == "__main__":
    main()

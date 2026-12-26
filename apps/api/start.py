"""One-command local launcher for the ACADION FastAPI backend.

Usage (from apps/api):
    py start.py
"""

import uvicorn


def main() -> None:
    print("Starting ACADION API at http://127.0.0.1:8000")
    print("  Health : http://127.0.0.1:8000/api/v1/health")
    print("  Docs   : http://127.0.0.1:8000/docs")
    uvicorn.run("app.main:app", host="127.0.0.1", port=8000, reload=True)


if __name__ == "__main__":
    main()

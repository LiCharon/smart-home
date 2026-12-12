#!/bin/sh
set -eu
cd "$(dirname "$0")"
python3 -m venv backend/.venv
backend/.venv/bin/python -m pip install -r backend/requirements.txt
(cd frontend && npm ci && npm run build)
export HOME_DEMO="${HOME_DEMO:-1}"
exec backend/.venv/bin/python launch.py

#!/usr/bin/env bash
# Shared checks: both GitHub Actions and the opt-in CircleCI candidate use these exact commands.
set -e -o pipefail
cd "$(git rev-parse --show-toplevel)"

printf '%s\n' "Test mobile player return paths in WebKit"
(
python -m venv /tmp/luma-browser
/tmp/luma-browser/bin/pip install playwright==1.55.0
/tmp/luma-browser/bin/playwright install --with-deps webkit
python -m http.server 8791 --bind 127.0.0.1 >/tmp/luma-web.log 2>&1 &
server_pid=$!
trap 'kill "$server_pid" 2>/dev/null || true' EXIT
/tmp/luma-browser/bin/python tests/browser/mobile-return.py http://127.0.0.1:8791/
)

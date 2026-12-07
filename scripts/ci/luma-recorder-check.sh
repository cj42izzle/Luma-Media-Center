#!/usr/bin/env bash
# Shared checks: both GitHub Actions and the opt-in CircleCI candidate use these exact commands.
set -e -o pipefail
cd "$(git rev-parse --show-toplevel)"

printf '%s\n' "Check Python syntax"
(
python -m compileall -q recorder
)

printf '%s\n' "Test XMLTV and recording rules"
(
cd recorder && python -m unittest -v test_recorder.py test_dvr_quality.py test_xtream.py
)

printf '%s\n' "Confirm Docker configuration files"
(
test -s recorder/Dockerfile
test -s recorder/docker-compose.yml
test -s recorder/Caddyfile
)

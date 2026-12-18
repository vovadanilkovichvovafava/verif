#!/bin/bash
set -eu
cd "$(dirname "$0")"
if ! command -v python3 >/dev/null 2>&1; then
  echo "Для запуска нужен Python 3."
  exit 1
fi
exec python3 -B ops/launch.py

#!/bin/bash
set -u

cd "$(dirname "$0")" || exit 1
root=$(pwd)

if [ ! -x "$root/service/.envpy/bin/python" ]; then
  printf '%s\n' 'Missing service/.envpy. See service/README.md for setup.' >&2
  exit 1
fi
if [ ! -x "$root/ui/node_modules/.bin/next" ]; then
  printf '%s\n' 'Missing UI dependencies. Run npm install in ui/ first.' >&2
  exit 1
fi

exec "$root/service/.envpy/bin/python" "$root/dev.py"

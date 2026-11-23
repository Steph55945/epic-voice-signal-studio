#!/usr/bin/env bash
# One image, two modes: RunPod Serverless batch jobs, or a real-time stream server on a GPU Pod.
set -euo pipefail
case "${EPICYO_MODE:-serverless}" in
  serverless) exec python -u /app/handler.py ;;
  stream)     exec python -u /app/stream_server.py ;;
  *) echo "EPICYO_MODE must be 'serverless' or 'stream'" >&2; exit 1 ;;
esac

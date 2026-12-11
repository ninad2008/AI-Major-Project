#!/usr/bin/env sh
set -eu

# Ensure persistent runtime directories exist
mkdir -p "${UPLOAD_STORAGE_DIR:-/data/uploads}" "${OUTPUTS_STORAGE_DIR:-/data/outputs}"

if [ -z "${AUTH_SECRET:-}" ]; then
  echo '{"level":"warn","service":"studylens","scope":"entrypoint","event":"missing_auth_secret","message":"AUTH_SECRET is not set. Set a 32+ char random secret in production."}' >&2
fi

if [ "${SKIP_DB_MIGRATE:-false}" != "true" ]; then
  echo '{"level":"info","service":"studylens","scope":"entrypoint","event":"prisma_migrate_deploy_start"}'
  node ./node_modules/prisma/build/index.js migrate deploy
fi

if [ "${SKIP_DB_SEED:-false}" != "true" ]; then
  echo '{"level":"info","service":"studylens","scope":"entrypoint","event":"prisma_seed_start"}'
  node ./prisma/seed.mjs
fi

echo '{"level":"info","service":"studylens","scope":"entrypoint","event":"server_start"}'
exec node server.js

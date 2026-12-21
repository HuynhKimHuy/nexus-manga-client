#!/usr/bin/env bash
set -euo pipefail

image=${1:?Usage: bash scripts/image-smoke.sh IMAGE}
prefix="nexus-image-smoke-${GITHUB_RUN_ID:-local}-$$"
network="$prefix"
postgres="$prefix-postgres"
web="$prefix-web"

cleanup() {
  result=$?
  trap - EXIT
  docker rm --force --volumes "$web" "$postgres" >/dev/null 2>&1 || true
  docker network rm "$network" >/dev/null 2>&1 || true
  exit "$result"
}
trap cleanup EXIT

docker network create "$network" >/dev/null
# These credentials belong only to a disposable database on an isolated network.
# The temporary initialization server only listens on a Unix socket. Query the
# final TCP server and the target database before allowing migrations to start.
docker run --detach --name "$postgres" --network "$network" \
  --env POSTGRES_DB=nexus_bff_image_test \
  --env POSTGRES_PASSWORD=ci-owner-only \
  --health-cmd='PGPASSWORD="$POSTGRES_PASSWORD" psql --host=127.0.0.1 --username=postgres --dbname=nexus_bff_image_test --no-password --tuples-only --command="SELECT 1" >/dev/null' \
  --health-interval=1s --health-timeout=3s --health-retries=30 \
  postgres:18-alpine >/dev/null

ready=false
for attempt in {1..45}; do
  if [ "$(docker inspect --format '{{.State.Health.Status}}' "$postgres")" = healthy ]; then
    ready=true
    break
  fi
  sleep 1
done
if [ "$ready" != true ]; then
  docker logs "$postgres"
  echo 'Smoke test database failed to become ready' >&2
  exit 1
fi

docker exec "$postgres" psql -U postgres -d nexus_bff_image_test \
  -v ON_ERROR_STOP=1 \
  -c "CREATE ROLE nexus_bff_session LOGIN PASSWORD 'ci-runtime-only';" >/dev/null

docker run --rm --network "$network" \
  --env "NEXUS_SESSION_MIGRATION_URL=postgresql://postgres:ci-owner-only@$postgres:5432/nexus_bff_image_test" \
  --entrypoint node "$image" scripts/session-migrate.mjs up

docker run --detach --name "$web" --network "$network" \
  --env "NEXUS_SESSION_DATABASE_URL=postgresql://nexus_bff_session:ci-runtime-only@$postgres:5432/nexus_bff_image_test" \
  --env NEXUS_SESSION_ENCRYPTION_KEY=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA= \
  --env NEXUS_SESSION_ORIGIN=http://localhost:3000 \
  --health-interval=2s --health-start-period=0s --health-retries=30 \
  "$image" >/dev/null

for attempt in {1..45}; do
  status=$(docker inspect --format '{{.State.Health.Status}}' "$web")
  if [ "$status" = healthy ]; then
    docker exec "$web" node scripts/session-health.mjs
    echo 'Production image healthy with migrated session store and limited runtime role'
    exit 0
  fi
  if [ "$status" = unhealthy ]; then
    break
  fi
  sleep 2
done
docker logs "$web"
echo 'Production image failed its session readiness check' >&2
exit 1

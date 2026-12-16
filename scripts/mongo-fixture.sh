#!/usr/bin/env bash
# Throwaway MongoDB for the integration and smoke tests.
#
#   eval "$(scripts/mongo-fixture.sh start)"   # starts it, exports DBCLIENT_MONGO_*
#   scripts/mongo-fixture.sh stop              # removes the container
#
# A standalone server on
# localhost:27117 with a random root password; memory capped so it never pushes the Oracle and
# SQL Server containers out of Docker's memory.
set -euo pipefail

NAME=dbclient-mongo
PORT=27117

stop() {
  docker rm -f "$NAME" >/dev/null 2>&1 || true
}

start() {
  stop
  local password
  password=$(openssl rand -hex 12)
  docker run -d --rm --name "$NAME" -p "$PORT:27017" --memory 600m \
    -e MONGO_INITDB_ROOT_USERNAME=root -e MONGO_INITDB_ROOT_PASSWORD="$password" \
    mongo:7 --wiredTigerCacheSizeGB 0.25 >/dev/null
  for _ in $(seq 1 60); do
    if docker exec "$NAME" mongosh --quiet -u root -p "$password" --eval 'db.runCommand({ ping: 1 }).ok' 2>/dev/null | grep -q 1; then
      break
    fi
    sleep 1
  done
  echo "export DBCLIENT_MONGO_HOST=localhost DBCLIENT_MONGO_PORT=$PORT DBCLIENT_MONGO_USER=root DBCLIENT_MONGO_PASSWORD=$password"
}

case "${1:-}" in
  start) start ;;
  stop) stop ;;
  *) echo "usage: $0 start|stop" >&2; exit 1 ;;
esac

#!/usr/bin/env bash
set -Eeuo pipefail

umask 077
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ "${RESTORE_CONFIRMATION:-}" != "restore-production-data" ]]; then
  echo "Set RESTORE_CONFIRMATION=restore-production-data to acknowledge this restore." >&2
  exit 1
fi

BACKUP_BUNDLE="${BACKUP_BUNDLE:-}"
if [[ -z "${BACKUP_BUNDLE}" || ! -r "${BACKUP_BUNDLE}" ]]; then
  echo "BACKUP_BUNDLE must point to a readable backup archive." >&2
  exit 1
fi

WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/native-sfu-restore.XXXXXX")"
cleanup() {
  rm -rf "${WORK_DIR}"
}
trap cleanup EXIT

read_secret() {
  local direct_value="${1:-}"
  local file_path="${2:-}"
  if [[ -n "${direct_value}" ]]; then
    printf '%s' "${direct_value}"
    return
  fi
  if [[ -n "${file_path}" && -r "${file_path}" ]]; then
    tr -d '\r\n' < "${file_path}"
    return
  fi
  return 1
}

ARCHIVE="${BACKUP_BUNDLE}"
if [[ "${BACKUP_BUNDLE}" == *.age ]]; then
  command -v age >/dev/null 2>&1 || {
    echo "age is required to decrypt this backup." >&2
    exit 1
  }
  ARCHIVE="${WORK_DIR}/backup.tar.gz"
  AGE_ARGS=(--decrypt --output "${ARCHIVE}")
  if [[ -n "${BACKUP_AGE_IDENTITY_FILE:-}" ]]; then
    AGE_ARGS+=(--identity "${BACKUP_AGE_IDENTITY_FILE}")
  fi
  age "${AGE_ARGS[@]}" "${BACKUP_BUNDLE}"
fi

command -v mongorestore >/dev/null 2>&1 || {
  echo "mongorestore is required." >&2
  exit 1
}
command -v tar >/dev/null 2>&1 || {
  echo "tar is required." >&2
  exit 1
}
command -v python3 >/dev/null 2>&1 || { echo "python3 is required for recovery preflight." >&2; exit 1; }
command -v mongosh >/dev/null 2>&1 || { echo "mongosh is required to verify the restore target." >&2; exit 1; }

SOURCE_DATABASE="$(python3 "${SCRIPT_DIR}/recovery-archive.py" prepare "${ARCHIVE}" "${WORK_DIR}")"
python3 "${SCRIPT_DIR}/recovery-archive.py" destinations "${WORK_DIR}"

MONGO_URI="$(read_secret "${MONGODB_URI:-}" "${MONGODB_URI_FILE:-}")" || {
  echo "MONGODB_URI or MONGODB_URI_FILE is required" >&2
  exit 1
}
TARGET_DATABASE="$(RECOVERY_MONGO_URI="${MONGO_URI}" python3 "${SCRIPT_DIR}/recovery-archive.py" database)"
TARGET_COLLECTIONS="$(mongosh "${MONGO_URI}" --quiet --eval 'db.getCollectionInfos().length')"
if [[ ! "${TARGET_COLLECTIONS}" =~ ^[0-9]+$ ]]; then
  echo "Could not verify the target database is empty." >&2
  exit 1
fi
if [[ "${TARGET_COLLECTIONS}" != "0" && "${RESTORE_DROP_EXISTING:-false}" != "true" ]]; then
  echo "Restore requires an empty target database. Existing data was not changed." >&2
  exit 1
fi

MONGO_RESTORE_ARGS=(--uri="${MONGO_URI}" --archive="${WORK_DIR}/mongo.archive.gz" --gzip --stopOnError
  --nsInclude="${SOURCE_DATABASE}.*" --nsFrom="${SOURCE_DATABASE}.*" --nsTo="${TARGET_DATABASE}.*")
if [[ "${RESTORE_DROP_EXISTING:-false}" == "true" ]]; then
  MONGO_RESTORE_ARGS+=(--drop)
fi
mongorestore "${MONGO_RESTORE_ARGS[@]}" --dryRun

echo "Restore the database only while backend writers are stopped. Continuing in 5 seconds..."
sleep 5
mongorestore "${MONGO_RESTORE_ARGS[@]}"

python3 "${SCRIPT_DIR}/recovery-archive.py" extract-all "${WORK_DIR}"

echo "Restore complete. Start Redis clean, then start backend nodes and verify health before admitting traffic."

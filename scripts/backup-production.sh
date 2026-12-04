#!/usr/bin/env bash
set -Eeuo pipefail

umask 077

BACKUP_ROOT="${BACKUP_ROOT:-./backups}"
BACKUP_RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"
WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/native-sfu-backup.XXXXXX")"
PUBLISH_DIR=""
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

cleanup() {
  rm -rf "${WORK_DIR}"
  if [[ -n "${PUBLISH_DIR}" ]]; then rm -rf "${PUBLISH_DIR}"; fi
}
trap cleanup EXIT

require_command() {
  command -v "$1" >/dev/null 2>&1 || {
    echo "Required command is missing: $1" >&2
    exit 1
  }
}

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

checksum_files() {
  if command -v sha256sum >/dev/null 2>&1; then
    (cd "${WORK_DIR}" && sha256sum MANIFEST.txt mongo.archive.gz assets/*.tar.gz > SHA256SUMS)
  else
    (cd "${WORK_DIR}" && shasum -a 256 MANIFEST.txt mongo.archive.gz assets/*.tar.gz > SHA256SUMS)
  fi
}

archive_directory() {
  local label="$1"
  local source_path="$2"
  mkdir -p "${WORK_DIR}/assets"
  if [[ -d "${source_path}" ]]; then
    tar -C "${source_path}" -czf "${WORK_DIR}/assets/${label}.tar.gz" .
  else
    tar -C "${WORK_DIR}" -czf "${WORK_DIR}/assets/${label}.tar.gz" --files-from /dev/null
  fi
}

require_command mongodump
require_command tar
require_command python3
if [[ -n "${BACKUP_AGE_RECIPIENT:-}" ]]; then require_command age; fi
mkdir -p "${BACKUP_ROOT}"
PUBLISH_DIR="$(mktemp -d "${BACKUP_ROOT}/.native-sfu-backup.XXXXXX")"
BACKUP_ID="$(date -u +%Y%m%dT%H%M%SZ)-${PUBLISH_DIR##*.}"
PLAIN_BUNDLE="${PUBLISH_DIR}/bundle.tar.gz"

MONGO_URI="$(read_secret "${MONGODB_URI:-}" "${MONGODB_URI_FILE:-}")" || {
  echo "MONGODB_URI or MONGODB_URI_FILE is required" >&2
  exit 1
}
DATABASE_NAME="$(RECOVERY_MONGO_URI="${MONGO_URI}" python3 "${SCRIPT_DIR}/recovery-archive.py" database)"

echo "Creating MongoDB archive..."
mongodump --uri="${MONGO_URI}" --archive="${WORK_DIR}/mongo.archive.gz" --gzip

echo "Archiving server-stored artifacts..."
archive_directory recordings "${RECORDING_LOCAL_PATH:-./recordings}"
archive_directory chat-attachments "${CHAT_ATTACHMENT_LOCAL_PATH:-./chat-attachments}"
archive_directory class-materials "${CLASS_MATERIAL_LOCAL_PATH:-./class-materials}"
archive_directory profile-media "${PROFILE_MEDIA_LOCAL_PATH:-./profile-media}"
archive_directory tutor-intro-videos "${TUTOR_INTRO_VIDEO_LOCAL_PATH:-${PROFILE_MEDIA_LOCAL_PATH:-./profile-media}/tutor-introductions}"
archive_directory tutor-verification "${TUTOR_VERIFICATION_LOCAL_PATH:-${PROFILE_MEDIA_LOCAL_PATH:-./profile-media}/tutor-verification}"

cat > "${WORK_DIR}/MANIFEST.txt" <<EOF
format_version=2
database_name=${DATABASE_NAME}
backup_id=${BACKUP_ID}
created_at=${BACKUP_ID}
database=mongodb
redis_included=false
recording_storage_driver=${RECORDING_STORAGE_DRIVER:-local}
note=Redis presence and room-affinity keys are intentionally not restored.
EOF

checksum_files
tar -C "${WORK_DIR}" -czf "${PLAIN_BUNDLE}" .

OUTPUT_BUNDLE="${PLAIN_BUNDLE}"
OUTPUT_NAME="native-sfu-${BACKUP_ID}.tar.gz"
if [[ -n "${BACKUP_AGE_RECIPIENT:-}" ]]; then
  require_command age
  age --recipient "${BACKUP_AGE_RECIPIENT}" --output "${PLAIN_BUNDLE}.age" "${PLAIN_BUNDLE}"
  rm -f "${PLAIN_BUNDLE}"
  OUTPUT_BUNDLE="${PLAIN_BUNDLE}.age"
  OUTPUT_NAME="${OUTPUT_NAME}.age"
fi

# Publish a completed file atomically; failed encryption leaves no public bundle.
ln "${OUTPUT_BUNDLE}" "${BACKUP_ROOT}/${OUTPUT_NAME}"
OUTPUT_BUNDLE="${BACKUP_ROOT}/${OUTPUT_NAME}"

if [[ "${BACKUP_RETENTION_DAYS}" =~ ^[0-9]+$ ]]; then
  find "${BACKUP_ROOT}" -maxdepth 1 -type f -name 'native-sfu-*.tar.gz*' -mtime "+${BACKUP_RETENTION_DAYS}" -delete
fi

echo "Backup complete: ${OUTPUT_BUNDLE}"

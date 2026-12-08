#!/usr/bin/env bash
set -euo pipefail

: "${DB_NAME:?Set DB_NAME to the exact NovaLink database name.}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/novalink}"

if [[ ! "$DB_NAME" =~ ^[A-Za-z0-9_]+$ ]]; then
  echo "Invalid database name." >&2
  exit 2
fi

MYSQL_AUTH_ARGS=()
if [[ -n "${MYSQL_DEFAULTS_FILE:-}" ]]; then
  if [[ "$MYSQL_DEFAULTS_FILE" != /* || ! -f "$MYSQL_DEFAULTS_FILE" || ! -r "$MYSQL_DEFAULTS_FILE" ]]; then
    echo "MYSQL_DEFAULTS_FILE must be a readable absolute MariaDB/MySQL client option file." >&2
    exit 2
  fi
  MYSQL_AUTH_ARGS=("--defaults-extra-file=$MYSQL_DEFAULTS_FILE")
elif [[ -n "${MYSQL_LOGIN_PATH:-}" ]]; then
  if [[ ! "$MYSQL_LOGIN_PATH" =~ ^[A-Za-z0-9_.-]+$ ]]; then
    echo "Invalid MySQL login-path name." >&2
    exit 2
  fi
  MYSQL_AUTH_ARGS=("--login-path=$MYSQL_LOGIN_PATH")
else
  echo "Set MYSQL_DEFAULTS_FILE for MariaDB/MySQL or MYSQL_LOGIN_PATH for MySQL." >&2
  exit 2
fi

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
migrations_dir="$(cd -- "$script_dir/../migrations" && pwd)"
backup_file="$(MYSQL_DEFAULTS_FILE="${MYSQL_DEFAULTS_FILE:-}" MYSQL_LOGIN_PATH="${MYSQL_LOGIN_PATH:-}" DB_NAME="$DB_NAME" BACKUP_DIR="$BACKUP_DIR" bash "$script_dir/backup_database.sh")"
printf 'Verified backup created: %s\n' "$backup_file"

mapfile -t migration_files < <(find "$migrations_dir" -maxdepth 1 -type f -name '[0-9][0-9][0-9]_*.sql' -print | sort)
applied=0
for migration_file in "${migration_files[@]}"; do
  migration_id="$(basename -- "$migration_file" .sql)"
  if [[ ! "$migration_id" =~ ^[0-9]{3}_[A-Za-z0-9_]+$ ]]; then
    echo "Unsafe migration filename: $migration_file" >&2
    exit 2
  fi
  already_applied="$(mysql "${MYSQL_AUTH_ARGS[@]}" --batch --skip-column-names "$DB_NAME" \
    -e "SELECT COUNT(*) FROM schema_migrations WHERE migration_id = '$migration_id'")"
  if [[ "$already_applied" == "1" ]]; then
    printf 'Already applied: %s\n' "$migration_id"
    continue
  fi
  printf 'Applying: %s\n' "$migration_id"
  mysql "${MYSQL_AUTH_ARGS[@]}" "$DB_NAME" < "$migration_file"
  migration_recorded="$(mysql "${MYSQL_AUTH_ARGS[@]}" --batch --skip-column-names "$DB_NAME" \
    -e "SELECT COUNT(*) FROM schema_migrations WHERE migration_id = '$migration_id'")"
  if [[ "$migration_recorded" != "1" ]]; then
    echo "Migration did not record itself: $migration_id" >&2
    exit 1
  fi
  applied=$((applied + 1))
done

printf 'Migration run completed; %d migration(s) applied.\n' "$applied"

#!/usr/bin/env bash
# Create the settings of a new server: prepare.sh <address without https://>
# Generates every secret here, on the server, and prints none of them. Refuses
# to run twice, so that it can't replace the secrets of a running site.
set -euo pipefail
STACK="${STACK:-/opt/tooltrack-v03-production}"
host="${1:-}"
[[ "$host" =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] || { echo "usage: prepare.sh <address without https://>" >&2; exit 2; }
cd "$STACK"
[ ! -e .env ] && [ ! -e backup-passphrase ] || { echo ".env or backup-passphrase exists already; nothing changed" >&2; exit 1; }

umask 077
secret() { openssl rand -hex 32; }
password=$(secret)
secret >backup-passphrase
set_value() { sed -i "s|^$1=.*|$1=$2|" .env.new; }
cp .env.example .env.new
set_value HOST "$host"
set_value POSTGRES_PASSWORD "$password"
set_value DATABASE_URL "postgresql://tooltrack:$password@postgres:5432/tooltrack"
set_value BETTER_AUTH_SECRET "$(secret)"
# The live site signs people in only through AccessLobby.
set_value ACCESSLOBBY_CLIENT_ID tool-tracker
set_value PASSWORD_SIGN_IN off
set_value BACKUP_PASSPHRASE_FILE "$STACK/backup-passphrase"
chmod 600 .env.new
mv .env.new .env
echo "settings created for https://$host/"
echo "next: ./connect-storage.sh box, or ./connect-storage.sh s3"

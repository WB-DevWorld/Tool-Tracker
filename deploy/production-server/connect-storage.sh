#!/usr/bin/env bash
# Connect the backups to storage away from this server, and prove that it works:
#   connect-storage.sh box   a Hetzner Storage Box, over SFTP
#   connect-storage.sh s3    a bucket that speaks S3
# It asks for the access details here. Secrets are not shown while typing, and
# are kept only in rclone.conf beside this script, readable by root. Nothing is
# saved unless a test file could be written, read back and deleted.
set -euo pipefail
STACK="${STACK:-/opt/tooltrack-v03-production}"
RCLONE_VERSION=1.73.0
RCLONE_SHA256=2a69bf23b6e937b03f4b6f71e97154543d81610b2e5d209e9a2b96b1f9c2d803
kind="${1:-}"
case "$kind" in box | s3) ;; *) echo "usage: connect-storage.sh box|s3" >&2; exit 2 ;; esac
cd "$STACK"
[ -f .env ] || { echo "run prepare.sh first" >&2; exit 1; }
umask 077
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

if ! command -v rclone >/dev/null; then
  echo "installing rclone $RCLONE_VERSION"
  name="rclone-v$RCLONE_VERSION-linux-amd64"
  curl -fsSL -o "$work/rclone.zip" "https://github.com/rclone/rclone/releases/download/v$RCLONE_VERSION/$name.zip"
  echo "$RCLONE_SHA256  $work/rclone.zip" | sha256sum -c --quiet
  python3 -m zipfile -e "$work/rclone.zip" "$work"
  install -m 755 "$work/$name/rclone" /usr/local/bin/rclone
fi

ask() { # variable, question, default
  local answer
  read -rp "$2${3:+ [$3]}: " answer
  printf -v "$1" '%s' "${answer:-${3:-}}"
  [ -n "${!1}" ] || { echo "nothing entered" >&2; exit 1; }
}
ask_secret() {
  local answer
  read -rsp "$2 (not shown): " answer
  echo
  [ -n "$answer" ] || { echo "nothing entered" >&2; exit 1; }
  printf -v "$1" '%s' "$answer"
}

if [ "$kind" = box ]; then
  ask host "Server, such as u12345.your-storagebox.de"
  ask user "Username" "${host%%.*}"
  ask_secret password "Password"
  ask folder "Folder" tooltrack-production
  port="${BOX_PORT:-22}"
  # Remember the box's key now, so that a later stranger at its address is refused.
  ssh-keyscan -p "$port" "$host" >"$work/known_hosts" 2>/dev/null
  [ -s "$work/known_hosts" ] || { echo "$host doesn't answer on port $port" >&2; exit 1; }
  {
    echo '[offsite]'
    echo 'type = sftp'
    echo "host = $host"
    echo "port = $port"
    echo "user = $user"
    echo "pass = $(printf '%s' "$password" | rclone obscure -)"
    echo "known_hosts_file = $STACK/storage-known-hosts"
    echo 'shell_type = none'
  } >"$work/rclone.conf"
  remote="offsite:$folder"
else
  ask endpoint "Endpoint, such as s3.eu-central-003.backblazeb2.com or fsn1.your-objectstorage.com"
  region="${endpoint#https://}" region="${region#s3.}"
  ask region "Region, such as eu-central-003 or fsn1" "${region%%.*}"
  ask bucket "Bucket"
  ask_secret key "Access key"
  ask_secret password "Secret key"
  {
    echo '[offsite]'
    echo 'type = s3'
    echo 'provider = Other'
    echo "endpoint = $endpoint"
    echo "region = $region"
    echo "access_key_id = $key"
    echo "secret_access_key = $password"
    echo 'no_check_bucket = true'
  } >"$work/rclone.conf"
  remote="offsite:$bucket/tooltrack-production"
fi

# The same three things a backup needs: write, read back, delete.
export RCLONE_CONFIG="$work/rclone.conf"
[ "$kind" = s3 ] || export RCLONE_SFTP_KNOWN_HOSTS_FILE="$work/known_hosts"
test="connection-test-$$-$RANDOM"
mkdir "$work/test"
openssl rand -hex 32 >"$work/test/$test"
rclone copy "$work/test" "$remote" --retries 1 --low-level-retries 2 --contimeout 20s
rclone check "$work/test" "$remote" --one-way --download -q
rclone deletefile "$remote/$test"

[ "$kind" = s3 ] || install -m 600 "$work/known_hosts" storage-known-hosts
install -m 600 "$work/rclone.conf" rclone.conf
sed -i "s|^BACKUP_REMOTE=.*|BACKUP_REMOTE=$remote|" .env
echo "connected: a test file was written to $remote, read back and deleted"

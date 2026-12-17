#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -ne 1 ]; then
  echo "usage: seaweedfs-write-identity.sh <root-only file>. Name the file to create, for example /etc/kore/seaweedfs/write-identity.json" >&2
  exit 2
fi

path=$1
dir=$(dirname -- "$path")

if [ ! -d "$dir" ]; then
  echo "refused: directory $dir does not exist, so nothing was written. Create it with mode 0700, then rerun." >&2
  exit 1
fi

if [ -e "$path" ] || [ -L "$path" ]; then
  echo "refused: $path already exists, so nothing was written. Move it aside or name another file, then rerun." >&2
  exit 1
fi

if ! access=$(openssl rand -hex 10) || ! secret=$(openssl rand -hex 20); then
  echo "failed: could not generate the key, so nothing was written. Check that openssl runs, then rerun." >&2
  exit 1
fi
json=$(printf '{"AWS_ACCESS_KEY_ID":"%s","AWS_SECRET_ACCESS_KEY":"%s"}' "$access" "$secret")

if ! (umask 077; set -C; : >"$path") 2>/dev/null; then
  echo "refused: $path was created by another process, so nothing was written. Name another file, then rerun." >&2
  exit 1
fi

if ! (umask 077; printf '%s\n' "$json" >"$path") || ! chmod 0400 -- "$path"; then
  rm -f -- "$path"
  echo "failed: could not write $path, so it was removed. Check the directory's permissions, then rerun." >&2
  exit 1
fi

mode=$(stat -c %a -- "$path")
if [ "$mode" != 400 ]; then
  rm -f -- "$path"
  echo "failed: $path has mode $mode, not 0400, so it was removed. Check that the file system keeps file modes, then rerun." >&2
  exit 1
fi

if [ "$(id -u)" -ne 0 ]; then
  echo "note: not running as root, so $path is owned by $(stat -c %U -- "$path") and not by root. Run it with sudo on the host for a root-owned file." >&2
fi

echo "wrote the SeaweedFS write identity to $path, mode 0400. The JSON follows once on stdout, for a pipe to the kore command; no copy rests anywhere else." >&2
printf '%s\n' "$json"

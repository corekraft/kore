#!/bin/sh
set -eu

path="${1:?give the identity path as the first argument}"
dir=$(dirname "$path")
keygen=$(find "${AGE_DIR:?set AGE_DIR to the install directory of the age tool}" -name age-keygen | head -n 1)
if [ -z "$keygen" ]; then
  echo "kore-drill-identity: no age-keygen under $AGE_DIR. Install the age tool for the agent account, then run this step again." >&2
  exit 1
fi
umask 077

if ! recipient=$("$keygen" -y "$path" 2>/dev/null); then
  if [ -e "$path" ]; then
    echo "kore-drill-identity: $path exists but holds no age identity. Remove that file, then run this step again." >&2
    exit 1
  fi
  tmp="$dir/.identity.$$"
  rm -f "$tmp"
  if ! "$keygen" -o "$tmp" >/dev/null 2>&1; then
    rm -f "$tmp"
    echo "kore-drill-identity: age-keygen could not make an identity in $dir. Check that $dir is writable by this account." >&2
    exit 1
  fi
  if ! ln "$tmp" "$path"; then
    rm -f "$tmp"
    echo "kore-drill-identity: $path appeared while this step ran. Run this step again." >&2
    exit 1
  fi
  rm -f "$tmp"
  recipient=$("$keygen" -y "$path")
fi
echo "$recipient"

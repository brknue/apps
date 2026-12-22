#!/bin/bash
# sign-apk.sh <file.apk>: signs it with the permanent key, because Android only installs a new version
# over the old one when both have the same key. Needs ANDROID_KEYSTORE (base64) and ANDROID_KEYSTORE_PASSWORD.
set -euo pipefail
cert=3d9aad770cfc68b36d204f067048de97313bf2ef72fbf58dd191e6caf41491a1 # the key's public fingerprint: another key must stop the build

if [[ -z "${ANDROID_KEYSTORE:-}" && "$GITHUB_REF" != refs/tags/* ]]; then
  echo "::warning::No signing key here (a pull request from a fork?), so $1 keeps its throwaway key"
  exit 0
fi
apksigner=$(ls "$ANDROID_HOME"/build-tools/*/apksigner | sort -V | tail -1)
key=$(mktemp)
trap 'rm -f "$key"' EXIT
base64 -d <<< "$ANDROID_KEYSTORE" > "$key"
"$apksigner" sign --v4-signing-enabled false --ks "$key" --ks-pass env:ANDROID_KEYSTORE_PASSWORD "$1" # v4 would leave an .idsig file next to the APK
"$apksigner" verify --print-certs "$1" | grep "$cert"

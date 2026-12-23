#!/bin/sh
set -eu
cd "$(dirname "$0")"
model=Spark-X2.6-1.7B-Q4_K_M.gguf
expected=7abd9859c10924be3c583945456fa9b25d0569484876105a7b7376f7938fffb7
rev=547ea7e236a6021ff027eab8e393f1bc38b6de81
check() {
    test "$(shasum -a 256 "$1" | cut -d' ' -f1)" = "$expected"
}
dest="${SPARK_GGUF:-../models/$model}"
if [ -f "$dest" ]; then
    check "$dest" || { echo "Existing GGUF differs. Nothing changed." >&2; exit 1; }
    echo "Verified existing local GGUF."
    exit 0
fi
printf '%s\n' 'Official Spark-X2.6-1.7B GGUF, 1,768,720,512 bytes (about 1.77 GB).'
printf 'Download from Hugging Face to %s? Type YES to proceed. ' "$dest"
read -r answer
test "$answer" = YES || { echo "No download."; exit 1; }
mkdir -p "$(dirname "$dest")"
tmp=$(mktemp "$dest.XXXXXX")
trap 'rm -f "$tmp"' EXIT
curl -fL --proto '=https' --proto-redir '=https' --retry 2 -o "$tmp" \
    "https://huggingface.co/XHToken/Spark-X2.6-1.7B-GGUF/resolve/$rev/$model"
check "$tmp" || { echo "Unexpected GGUF hash." >&2; exit 1; }
ln "$tmp" "$dest"
echo "Verified and installed."

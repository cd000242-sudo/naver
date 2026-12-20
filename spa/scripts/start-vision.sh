#!/usr/bin/env bash
# CPU-only, ephemeral runner. Pin the binaries and both parts of the image model.
set -euo pipefail
dir="$RUNNER_TEMP/homefeed-model"
mkdir -p "$dir"
asset() {
  local name="$1" digest="$2" url="$3"
  if ! test -f "$dir/$name"; then
    curl --fail --silent --show-error --location --max-time 420 --retry 2 --proto '=https' --proto-redir '=https' -o "$dir/$name" "$url"
  fi
  printf '%s  %s\n' "$digest" "$dir/$name" | sha256sum -c -
}
asset "llama.tar.gz" "517848f4ca9a4cee721bbfda48c410cc899716a2832d7dfb4edb7f57fdddde96" "https://github.com/ggml-org/llama.cpp/releases/download/b13526/llama-b13526-bin-ubuntu-x64.tar.gz"
asset "model.gguf" "66358cb18bb6b3b1b6675aa412c7a88ef01d228f481184d13668e5201c730a0a" "https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct-GGUF/resolve/1cd86afb9a95c410a6038ab3b40d8b578c892266/Qwen3VL-4B-Instruct-Q4_K_M.gguf?download=true"
asset "vision.gguf" "30ba2c7dd3127a4561b6cba9d13d0f711c91bdb38742e2f56d73c8cb596bd06d" "https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct-GGUF/resolve/1cd86afb9a95c410a6038ab3b40d8b578c892266/mmproj-Qwen3VL-4B-Instruct-Q8_0.gguf?download=true"
mkdir -p "$RUNNER_TEMP/photo-engine"
tar -xzf "$dir/llama.tar.gz" -C "$RUNNER_TEMP/photo-engine" --strip-components=1
engine="$RUNNER_TEMP/photo-engine"
LD_LIBRARY_PATH="$engine" "$engine/llama-server" -m "$dir/model.gguf" --mmproj "$dir/vision.gguf" --host 127.0.0.1 --port 18763 -np 1 -c 4096 --alias local --no-webui --no-warmup > "$RUNNER_TEMP/photo-inference.log" 2>&1 &
server_pid=$!
trap 'kill "$server_pid" 2>/dev/null || true' EXIT
for _ in {1..90}; do
  if curl -fs http://127.0.0.1:18763/health >/dev/null; then
    node spa/scripts/vision-batch.mjs
    exit 0
  fi
  if ! kill -0 "$server_pid" 2>/dev/null; then
    tail -n 12 "$RUNNER_TEMP/photo-inference.log"
    exit 1
  fi
  sleep 1
done
echo 'Model did not become ready' >&2
exit 1

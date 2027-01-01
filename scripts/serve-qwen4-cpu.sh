#!/usr/bin/env bash
# Serve Qwen4-35B-A3B (UD-IQ4_XS) with llama-server in Docker for the
# pf-planner AI Scenario Chat. CPU-only by default.
#
# Usage:   scripts/serve-qwen4-cpu.sh              # CPU only, listens on 0.0.0.0:8080
#          scripts/serve-qwen4-cpu.sh --gpu       # GPU mode (needs working nvidia driver)
#          PORT=8081 scripts/serve-qwen4-cpu.sh   # override port
#          NGL=30 scripts/serve-qwen4-cpu.sh --gpu  # offload 30 layers instead of all
#
# Then in the pf-planner AI Scenario Chat gear panel set:
#   endpoint:  http://localhost:8080/v1
#   model:     qwen4-35b-a3b   (any name works; llama-server ignores it)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
IMAGE="llama-qwen4:latest"

# Build the image if missing. It packages a prebuilt llama.cpp binary tree
# (with qwen4exp support, which the official ghcr.io image lacks). Point
# LLAMA_BUILD_DIR at a llama.cpp cmake build directory containing bin/.
LLAMA_BUILD_DIR="${LLAMA_BUILD_DIR:-$HOME/.unsloth/llama.cpp/build}"
if ! docker image inspect "$IMAGE" >/dev/null 2>&1; then
  if [ ! -x "$LLAMA_BUILD_DIR/bin/llama-server" ]; then
    echo "ERROR: image $IMAGE not found and no llama-server at $LLAMA_BUILD_DIR/bin" >&2
    echo "       Build llama.cpp with Qwen4 (qwen4exp) support, then rerun with:" >&2
    echo "         LLAMA_BUILD_DIR=/path/to/llama.cpp/build $0" >&2
    exit 1
  fi
  echo "Image $IMAGE not found; building from $LLAMA_BUILD_DIR ..."
  docker build -t "$IMAGE" -f "$SCRIPT_DIR/llama-qwen4/Dockerfile" "$LLAMA_BUILD_DIR"
fi

# Resolve the split GGUF on the host (shard 1 of 2; llama-server auto-loads
# shard 2). Override with: MODEL_PATH=/abs/path/to/shard1.gguf $0
HF_CACHE="${HF_HOME:-$HOME/.cache/huggingface}"
HF_ROOT="$HF_CACHE/hub/models--unsloth--Qwen4-35B-A3B-GGUF/snapshots"
MODEL="${MODEL_PATH:-}"
if [ -z "$MODEL" ]; then
  MODEL=$(find "$HF_ROOT" -name 'Qwen4-35B-A3B-UD-IQ4_XS-00001-of-*.gguf' 2>/dev/null | sort | head -1 || true)
fi
if [ -z "$MODEL" ] || [ ! -f "$MODEL" ]; then
  echo "ERROR: Qwen4-35B-A3B UD-IQ4_XS GGUF not found under $HF_ROOT" >&2
  echo "       Download it first (~32GB):" >&2
  echo "         hf download unsloth/Qwen4-35B-A3B-GGUF --include '*UD-IQ4_XS*'" >&2
  echo "       (or: huggingface-cli download unsloth/Qwen4-35B-A3B-GGUF --include '*UD-IQ4_XS*')" >&2
  echo "       Or point at an existing file: MODEL_PATH=/abs/path/to/...-00001-of-00002.gguf $0" >&2
  exit 1
fi
# Mount the directory containing the model at /models (read-only). For a
# MODEL_PATH outside the HF cache this mounts its parent directory instead.
if [ -n "${MODEL_PATH:-}" ]; then
  MOUNT_DIR="$(dirname "$MODEL")"
else
  MOUNT_DIR="$HF_CACHE"
fi
# Path as seen inside the container (MOUNT_DIR mounted read-only at /models).
CONTAINER_MODEL="/models/${MODEL#"$MOUNT_DIR"/}"

PORT="${PORT:-8080}"

# Optional --gpu flag: same image (it bundles libggml-cuda.so), but pass the
# GPU through and offload layers. NGL=-1 (default) offloads everything; set
# NGL to a lower number if VRAM is tight.
GPU_MODE=0
if [ "${1:-}" = "--gpu" ]; then
  GPU_MODE=1
fi

DOCKER_ARGS=(run --rm --name llama-qwen4 -p "$PORT":8080)
SERVER_ARGS=(--model "$CONTAINER_MODEL" --host 0.0.0.0 --port 8080 --ctx-size 16384 --parallel 1 --no-webui)
ENV_ARGS=(-e OLLAMA_ORIGINS='*')

if [ "$GPU_MODE" = "1" ]; then
  DOCKER_ARGS+=(--gpus all)
  SERVER_ARGS+=(--n-gpu-layers "${NGL:--1}")
  echo "Starting llama-qwen4 container (GPU, n-gpu-layers=${NGL:--1})"
else
  DOCKER_ARGS+=(-e CUDA_VISIBLE_DEVICES='-1' -e HIP_VISIBLE_DEVICES='-1')
  SERVER_ARGS+=(--n-gpu-layers 0)
  echo "Starting llama-qwen4 container (CPU only)"
fi

# Clear any leftover container from a previous run so the name is free.
if [ -n "$(docker ps -aq --filter name=llama-qwen4)" ]; then
  echo "Removing leftover container 'llama-qwen4' ..."
  docker rm -f llama-qwen4 >/dev/null
fi

echo "  model:  $MODEL"
echo "  listen: http://0.0.0.0:$PORT  (OpenAI-compatible at /v1)"

exec docker "${DOCKER_ARGS[@]}" \
  -v "$MOUNT_DIR:/models:ro" \
  "${ENV_ARGS[@]}" \
  "$IMAGE" \
  "${SERVER_ARGS[@]}"

# Packages a prebuilt llama.cpp binary tree (with Qwen4/qwen4exp support)
# into an isolated CPU-only server image for scripts/serve-qwen4-cpu.sh.
#
# The build context must contain bin/llama-server plus its shared libs, e.g.
# from a normal llama.cpp cmake build directory:
#   docker build -t llama-qwen4:latest \
#     -f scripts/llama-qwen4/Dockerfile /path/to/llama.cpp/build
FROM ubuntu:24.04
RUN apt-get update \
 && apt-get install -y --no-install-recommends libgomp1 \
 && rm -rf /var/lib/apt/lists/*
COPY bin /app
WORKDIR /app
EXPOSE 8080
ENTRYPOINT ["/app/llama-server"]
CMD ["--help"]

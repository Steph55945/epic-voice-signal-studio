# Epic Yo GPU worker. Build only after approval; nothing here runs or bills until deployed on RunPod.
#   docker build -t <registry>/epicyo-gpu:0.1 gpu-worker
FROM nvidia/cuda:12.4.1-cudnn-runtime-ubuntu22.04

ENV DEBIAN_FRONTEND=noninteractive PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 \
    INSIGHTFACE_HOME=/models/insightface
RUN apt-get update && apt-get install -y --no-install-recommends \
      python3.10 python3.10-dev python3-pip build-essential ffmpeg libgl1 libglib2.0-0 curl ca-certificates \
    && ln -sf /usr/bin/python3.10 /usr/bin/python \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN python -m pip install --upgrade pip && python -m pip install -r requirements.txt

# Detection/recognition pack (buffalo_l) is fetched at build time. Check its licence before commercial use.
RUN python -c "from insightface.app import FaceAnalysis; FaceAnalysis(name='buffalo_l', root='/models/insightface', providers=['CPUExecutionProvider']).prepare(ctx_id=-1)"

# The face swap model is NOT downloaded by default (licence restrictions, see README).
# Either pass a URL you are licensed to use, or mount it at /runpod-volume/models/inswapper_128.onnx.
ARG INSWAPPER_URL=""
RUN mkdir -p /models && if [ -n "$INSWAPPER_URL" ]; then curl -fsSL "$INSWAPPER_URL" -o /models/inswapper_128.onnx; fi

COPY *.py start.sh ./
EXPOSE 8765
CMD ["/app/start.sh"]

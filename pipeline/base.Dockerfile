FROM ghcr.io/astral-sh/uv:0.14.0 AS uv


FROM python:3.15-slim

RUN apt-get update && apt-get upgrade -y --no-install-recommends \
  && rm -rf /var/lib/apt/lists/*

COPY backend/ /app/backend/
COPY pipeline/ /app/pipeline/

ENV PYTHONPATH=/app/backend

WORKDIR /app/pipeline

RUN --mount=from=uv,source=/uv,target=/usr/local/bin/uv \
    uv export --project /app/backend --locked --no-dev --no-hashes --no-emit-project -o /tmp/backend-requirements.txt && \
    pip install --no-cache-dir -r /tmp/backend-requirements.txt -r /app/pipeline/requirements.txt && \
    rm /tmp/backend-requirements.txt && \
    pip uninstall -y pip

ENTRYPOINT ["python", "cli.py"]

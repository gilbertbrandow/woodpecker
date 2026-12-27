ARG BASE=ghcr.io/ci/woodpecker-backend:good
FROM ${BASE}
COPY server.py /app/broken_health.py
CMD ["python", "/app/broken_health.py"]

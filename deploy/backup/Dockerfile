FROM ghcr.io/astral-sh/uv:0.14.0 AS uv


FROM python:3.15-slim AS builder
COPY --from=uv /uv /usr/local/bin/uv
ENV UV_LOCKED=1 \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    UV_PROJECT_ENVIRONMENT=/opt/venv
WORKDIR /app
RUN --mount=type=cache,target=/root/.cache/uv \
    --mount=type=bind,source=uv.lock,target=uv.lock \
    --mount=type=bind,source=pyproject.toml,target=pyproject.toml \
    uv sync --no-dev


FROM python:3.15-slim
ENV PATH=/opt/venv/bin:$PATH \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
RUN apt-get update \
  && apt-get install -y --no-install-recommends postgresql-client \
  && apt-get upgrade -y --no-install-recommends \
  && rm -rf /var/lib/apt/lists/* \
  && python -m pip uninstall -y pip \
  && groupadd --system --gid 10001 app \
  && useradd --system --no-log-init --uid 10001 --gid app --create-home --shell /usr/sbin/nologin app
COPY --from=builder /opt/venv /opt/venv
WORKDIR /app
COPY backup.py /app/backup.py
USER 10001:10001
CMD ["python", "backup.py"]

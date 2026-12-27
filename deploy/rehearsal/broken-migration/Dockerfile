ARG BASE=ghcr.io/ci/woodpecker-backend:good
FROM ${BASE}
ARG DOWN_REVISION
ENV REHEARSAL_DOWN_REVISION=${DOWN_REVISION}
COPY broken_migration.py /app/migrations/versions/rehearsal_broken_migration.py

FROM woodpecker-pipeline-base:latest

RUN python -m ensurepip && \
    python -m pip install --no-cache-dir -r /app/pipeline/sources/lichess_tactics/requirements.txt && \
    python -m pip uninstall -y pip

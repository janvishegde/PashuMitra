FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
WORKDIR /app

# Dependencies come from pyproject.toml alone, so this layer is reused when only code changes.
COPY backend/pyproject.toml .
RUN python -c "import tomllib; print('\n'.join(tomllib.load(open('pyproject.toml','rb'))['project']['dependencies']))" > requirements.txt \
    && pip install -r requirements.txt

COPY backend/alembic.ini .
COPY backend/app app

RUN useradd --system --uid 10001 app
USER app
EXPOSE 8000
# One process on purpose: the rate limiter counts in memory and the timeout worker must run once.
# Uvicorn's access log is off because it records query strings (which can hold a location);
# the app writes its own request log instead. Only the web server can reach this port.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log", "--proxy-headers", "--forwarded-allow-ips", "*"]

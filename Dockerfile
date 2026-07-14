# Система — веб-версия. Один образ для Railway/Render/VPS.
FROM python:3.12-slim

WORKDIR /app

COPY server/requirements.txt server/requirements.txt
RUN pip install --no-cache-dir -r server/requirements.txt

COPY server/ server/
COPY web/ web/
COPY assets/sounds/ assets/sounds/

# PaaS подставляет PORT; локально по умолчанию 8000
ENV PORT=8000
CMD ["sh", "-c", "uvicorn server.main:app --host 0.0.0.0 --port ${PORT}"]

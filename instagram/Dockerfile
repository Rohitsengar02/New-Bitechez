# BiteChez Instagram agent (dashboard + MCP server). Built by docker compose as the "instagram" service.
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 IG_DATA_DIR=/data
# Reels need ffmpeg; the imageio-ffmpeg wheel (from instagrapi[video]) ships its own copy, so no apt packages.
WORKDIR /srv
COPY requirements.txt .
# moviepy pins an old Pillow, so it goes in without its dependencies (instagrapi[video] already brings them).
RUN pip install -r requirements.txt && pip install --no-deps moviepy==2.2.1
COPY app ./app
COPY skills ./skills
RUN useradd -r -u 10001 agent && mkdir -p /data && chown agent /data
USER agent
EXPOSE 8090
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD python -c "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8090/api/health',timeout=4)"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8090", "--proxy-headers", "--forwarded-allow-ips", "*"]

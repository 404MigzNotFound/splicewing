FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates ffmpeg python3-venv tini \
    && python3 -m venv /opt/media \
    && /opt/media/bin/python -m pip install --no-cache-dir "yt-dlp[default]" \
    && rm -rf /var/lib/apt/lists/*
ENV PATH="/opt/media/bin:${PATH}" NODE_ENV=production
WORKDIR /app
COPY hosted.mjs server.mjs companion.mjs story.js planner.js clips.js ./
USER node
EXPOSE 10000
ENTRYPOINT ["/usr/bin/tini","--"]
CMD ["node","hosted.mjs"]

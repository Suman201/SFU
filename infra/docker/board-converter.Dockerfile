FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends libreoffice-impress fonts-liberation fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
COPY board-converter.cjs /app/board-converter.cjs
USER node
CMD ["node", "/app/board-converter.cjs"]

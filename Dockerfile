FROM node:20-slim
RUN apt-get update && apt-get install -y --no-install-recommends yt-dlp ffmpeg ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm i --omit=dev || npm i --omit=dev
COPY proxy.js ./
EXPOSE 3000
ENV PORT=3000
CMD ["node","proxy.js"]

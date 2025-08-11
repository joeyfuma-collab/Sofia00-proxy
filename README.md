# Sofia 00 — YouTube Audio Proxy (Packaged)

A tiny Node/Express proxy that streams audio from YouTube (and many other sites that yt-dlp supports) to the **Sofia 00 Beatmaker** so it can learn from URLs.

> ⚠️ Use only with content you’re allowed to analyze or sample.

## Features
- `/fetchAudio?url=...` → streams best audio as MP3
- `/probe?url=...` → quick format check (doesn’t stream)
- `/health` + `/version`
- CORS (configurable), optional token guard, and a basic rate limiter
- Dockerfile included

## Prereqs
- Node 18+
- `yt-dlp` on the PATH
- (Recommended) `ffmpeg` on the PATH (for transcoding by yt-dlp)

On Ubuntu/Debian:
```bash
sudo apt-get update
sudo apt-get install -y yt-dlp ffmpeg
```

macOS (Homebrew):
```bash
brew install yt-dlp ffmpeg
```

Windows:
- Install yt-dlp from the official releases, and ffmpeg from ffmpeg.org or winget.

## Local Quick Start
```bash
npm i
npm run start
# default: http://localhost:3000
```

Test it:
```bash
curl -I "http://localhost:3000/fetchAudio?url=https://www.youtube.com/watch?v=XXXXXXXX"
```

## App Integration (Beatmaker)
In the beatmaker app’s **Proxy** field, paste your proxy base URL:
- Local: `http://<YOUR-IP>:3000`
- Hosted: `https://your-yt-proxy.example.com`

Then paste the YouTube URL into **Sample Source** or **Learn Bar** and press **Use as Sample** or **Learn**.

The app will call:
```
GET /fetchAudio?url=<YOUTUBE_URL>
```

### Optional: Token
Set `PROXY_TOKEN` in your environment, then add `X-Proxy-Token: <token>` header or `?token=<token>` to requests.

## Environment Variables
- `PORT` (default: 3000)
- `ALLOW_ORIGINS` (default: `*`, comma-separated list to restrict CORS)
- `PROXY_TOKEN` (default: none; if set, required)
- `YTDLP_BIN` (default: `yt-dlp`)
- `YTDLP_ARGS` (default: `-f bestaudio -o - --extract-audio --audio-format mp3`)
- `RATE_LIMIT_WINDOW_MS` (default: 60000)
- `RATE_LIMIT_MAX` (default: 60)

## Deploy: Docker
```
docker build -t sofia00-proxy .
docker run -p 3000:3000 --env PORT=3000 sofia00-proxy
```

## Deploy: Railway (or Render/Fly)
1) Create a new service from this repo.
2) Set environment variables as needed (e.g., `PROXY_TOKEN`).
3) Ensure the build uses the provided Dockerfile (includes `yt-dlp` + `ffmpeg`).

## Ngrok (share your local proxy)
```bash
ngrok http 3000
# copy the https URL, paste it into the Beatmaker Proxy field
```

## Endpoints
- `GET /health` → `{ ok: true }`
- `GET /version` → `{ version: "1.0.0" }`
- `GET /probe?url=...` → text output from `yt-dlp -F`
- `GET /fetchAudio?url=...` → audio stream (audio/mpeg)

## License
MIT

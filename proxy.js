import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import { execFile } from "child_process";

const app = express();

// --- Config ---
const PORT = process.env.PORT || 3000;
const ALLOW_ORIGINS = (process.env.ALLOW_ORIGINS || "*").split(",");
const REQUIRE_TOKEN = process.env.PROXY_TOKEN || "";
const YTDLP_BIN = process.env.YTDLP_BIN || "yt-dlp";
const YTDLP_ARGS = (process.env.YTDLP_ARGS || "-f bestaudio -o - --extract-audio --audio-format mp3").split(" ");

// Basic in-memory rate limiter
const RATE_LIMIT_WINDOW_MS = parseInt(process.env.RATE_LIMIT_WINDOW_MS || "60000", 10);
const RATE_LIMIT_MAX = parseInt(process.env.RATE_LIMIT_MAX || "60", 10);
const buckets = new Map();
function rateLimit(req, res, next) {
  const ip = req.headers["x-forwarded-for"]?.toString().split(",")[0].trim() || req.ip || "unknown";
  const now = Date.now();
  const bucket = buckets.get(ip) || { count: 0, start: now };
  if (now - bucket.start > RATE_LIMIT_WINDOW_MS) {
    bucket.count = 0;
    bucket.start = now;
  }
  bucket.count++;
  buckets.set(ip, bucket);
  if (bucket.count > RATE_LIMIT_MAX) {
    return res.status(429).json({ error: "rate_limited", window_ms: RATE_LIMIT_WINDOW_MS });
  }
  next();
}

// CORS
app.use(cors({
  origin: (origin, cb) => {
    if (!origin) return cb(null, true);
    if (ALLOW_ORIGINS.includes("*") || ALLOW_ORIGINS.includes(origin)) return cb(null, true);
    return cb(new Error("CORS blocked"), false);
  }
}));
app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(morgan("tiny"));

// Token guard
function tokenGuard(req, res, next) {
  if (!REQUIRE_TOKEN) return next();
  const token = req.headers["x-proxy-token"] || req.query.token;
  if (token === REQUIRE_TOKEN) return next();
  return res.status(401).json({ error: "unauthorized" });
}

// Health
app.get("/health", (req, res) => res.json({ ok: true }));
app.get("/version", (req, res) => res.json({ version: "1.0.0" }));

// Probe (does NOT stream, just checks the extractor)
app.get("/probe", rateLimit, tokenGuard, (req, res) => {
  const url = req.query.url;
  if (!url) return res.status(400).json({ error: "missing url" });
  execFile(YTDLP_BIN, ["-F", url], { maxBuffer: 1024 * 1024 * 5 }, (err, stdout, stderr) => {
    if (err) return res.status(500).json({ error: "yt-dlp error", detail: stderr?.toString().slice(0,400) });
    res.type("text/plain").send(stdout || "ok");
  });
});

// Main stream endpoint
app.get("/fetchAudio", rateLimit, tokenGuard, (req, res) => {
  const url = req.query.url;
  if (!url) return res.status(400).send("missing url");
  const args = [...YTDLP_ARGS, url];
  const child = execFile(YTDLP_BIN, args, { maxBuffer: 1024 * 1024 * 200 });

  let contentTypeSet = false;
  child.stdout.on("data", (chunk) => {
    if (!contentTypeSet) {
      res.set("Content-Type", "audio/mpeg");
      contentTypeSet = true;
    }
    res.write(chunk);
  });

  child.stderr.on("data", (d) => {
    // optional: log verbose info
  });

  child.on("error", () => {
    if (!res.headersSent) res.status(500).send("yt-dlp spawn error");
    res.end();
  });

  child.on("close", (code) => {
    if (code !== 0 && !res.headersSent) {
      res.status(500).send("yt-dlp exited with code " + code);
    }
    res.end();
  });
});

app.listen(PORT, () => {
  console.log(`Sofia 00 proxy listening on :${PORT}`);
});

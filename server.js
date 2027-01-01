import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

const ALLOWED_ROOT_FILES = new Set([
  '/index.html',
  '/quick-add.html',
  '/manifest.json',
  '/sw.js',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/badge-96.png'
]);

const STATIC_EXT_REGEX = /\.(?:js|mjs|css|json|md|lock|gradle|xml|yml|yaml|svg|png|jpg|jpeg|webp|ico|woff2?|ttf|map)$/i;
const BLOCKED_PREFIXES = ['/android', '/scripts', '/node_modules', '/www', '/api'];

app.disable('x-powered-by');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.tailwindcss.com https://cdn.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com https://accounts.google.com; style-src 'self' 'unsafe-inline' https://accounts.google.com; img-src 'self' data: blob: https://*.googleusercontent.com https://www.googleapis.com; font-src 'self' data:; connect-src 'self' https://www.googleapis.com https://accounts.google.com https://oauth2.googleapis.com https://api.github.com https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://unpkg.com https://cdn.tailwindcss.com; worker-src 'self' blob: https://cdnjs.cloudflare.com; frame-src 'self' https://accounts.google.com; object-src 'none'; base-uri 'self'; form-action 'self'"
  );

  const safePath = path.posix.normalize(req.path || '/');
  if (safePath === '/sw.js') {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Service-Worker-Allowed', '/');
  }

  const lowerPath = safePath.toLowerCase();
  const isRootAllowed = safePath === '/' || ALLOWED_ROOT_FILES.has(safePath);
  const isJsAllowed = safePath.startsWith('/js/') && !safePath.includes('..') && safePath.endsWith('.js');
  const hasBlockedPrefix = BLOCKED_PREFIXES.some(p => lowerPath === p || lowerPath.startsWith(p + '/'));
  const isBlocked = safePath.startsWith('/.') || hasBlockedPrefix || (!isRootAllowed && !isJsAllowed && STATIC_EXT_REGEX.test(safePath));

  if (isBlocked) {
    return res.status(404).end();
  }

  if (isRootAllowed || isJsAllowed) {
    if (safePath === '/' || safePath.endsWith('.html') || safePath.endsWith('.js') || safePath.endsWith('.json')) {
      if (safePath !== '/sw.js') {
        res.setHeader('Cache-Control', 'no-cache');
      }
    } else {
      res.setHeader('Cache-Control', 'public, max-age=604800');
    }
    const targetRel = safePath === '/' ? 'index.html' : safePath.slice(1);
    return res.sendFile(path.join(__dirname, targetRel), (err) => {
      if (err && !res.headersSent) {
        res.status(err.statusCode === 404 ? 404 : 500).end();
      }
    });
  }

  next();
});

app.use((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.status(405).end();
  }
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`FinTrack server listening on http://0.0.0.0:${PORT}`);
});


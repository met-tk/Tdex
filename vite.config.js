import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LIBRARY_JSON_PATH = path.resolve(__dirname, 'public/data/library-content.json');
const UPLOADS_DIR = path.resolve(__dirname, 'public/assets/uploads');
const MAX_BODY_BYTES = 32 * 1024 * 1024;

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('Request payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function libraryPersistencePlugin() {
  return {
    name: 'library-persistence-plugin',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const reqUrl = (req.url || '').split('?')[0];

        if (reqUrl === '/__library_api/status' && req.method === 'GET') {
          sendJson(res, 200, { ok: true, writable: true, dataFile: 'public/data/library-content.json' });
          return;
        }

        if (reqUrl === '/__library_api/save' && req.method === 'POST') {
          try {
            const payload = await readJsonBody(req);
            if (!payload || typeof payload !== 'object') {
              sendJson(res, 400, { ok: false, error: 'Invalid library JSON payload' });
              return;
            }
            const nextPayload = {
              ...payload,
              version: 1,
              updatedAt: new Date().toISOString(),
            };
            fs.mkdirSync(path.dirname(LIBRARY_JSON_PATH), { recursive: true });
            const tmpPath = `${LIBRARY_JSON_PATH}.tmp`;
            fs.writeFileSync(tmpPath, `${JSON.stringify(nextPayload, null, 2)}\n`, 'utf8');
            fs.renameSync(tmpPath, LIBRARY_JSON_PATH);
            sendJson(res, 200, { ok: true, savedAt: nextPayload.updatedAt });
          } catch (err) {
            sendJson(res, 500, { ok: false, error: err?.message || 'Save failed' });
          }
          return;
        }

        if (reqUrl === '/__library_api/upload-image' && req.method === 'POST') {
          try {
            const body = await readJsonBody(req);
            const dataUrl = String(body?.dataUrl || '');
            const match = /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl);
            if (!match) {
              sendJson(res, 400, { ok: false, error: 'Unsupported image format or malformed dataUrl' });
              return;
            }
            const rawExt = match[1].toLowerCase();
            const ext = rawExt === 'jpeg' ? 'jpg' : rawExt === 'svg+xml' ? 'svg' : rawExt;
            const rawBase = path
              .basename(String(body?.filename || 'illustration'), path.extname(String(body?.filename || '')))
              .replace(/[^a-zA-Z0-9_-]/g, '_')
              .slice(0, 36);
            const safeBase = rawBase || 'illustration';
            const savedName = `${Date.now()}-${safeBase}.${ext}`;
            fs.mkdirSync(UPLOADS_DIR, { recursive: true });
            const outPath = path.join(UPLOADS_DIR, savedName);
            fs.writeFileSync(outPath, Buffer.from(match[2], 'base64'));
            sendJson(res, 200, { ok: true, url: `/assets/uploads/${savedName}` });
          } catch (err) {
            sendJson(res, 500, { ok: false, error: err?.message || 'Image upload failed' });
          }
          return;
        }

        next();
      });
    },
  };
}

export default defineConfig(({ command }) => ({
  base: command === 'build' ? (process.env.VITE_BASE_PATH || './') : '/',
  plugins: [libraryPersistencePlugin()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    watch: {
      ignored: [
        '**/public/data/library-content.json',
        '**/public/data/library-content.json.tmp',
        '**/public/assets/uploads/**',
      ],
    },
  },
}));

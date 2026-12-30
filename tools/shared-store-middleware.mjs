// Shared installation store for the Vite dev server (the add-on serves the same
// paths from nginx, see 3dash-addon/nginx.conf). Every browser reads the latest
// published configuration, model and imported objects; writing needs the PIN.
import { createReadStream, promises as fs } from 'node:fs';
import { timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { pipeline } from 'node:stream';

// Objects are 3D files and pictures only (same list in nginx.conf): a page stored
// here would run at the dashboard's own address, next to the stored HA token.
const FILE = /^(state\.json|model\.glb|objects\/[A-Za-z0-9_-]{1,80}\.(glb|gltf|obj|stl|fbx|jpe?g|png|webp))$/;
const TYPES = { json: 'application/json', glb: 'model/gltf-binary', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const MAX_BYTES = 512 * 1024 * 1024;
// Wrong PINs answered per client address and minute (nginx limits them in the add-on).
const PIN_TRIES = 10;
const PIN_WINDOW_MS = 60_000;

function send(res, status) {
  res.statusCode = status;
  res.end();
}

function pinMatches(expected, given) {
  if (!expected || typeof given !== 'string') return false;
  const a = Buffer.from(expected), b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * @param {{ base: string, dir: string, pin?: string }} options
 * `base` is the app base path ("/HomeTwin3D/"); files live below `${base}shared/`.
 * Without a PIN the store is read-only.
 * After too many wrong PINs even the right one gets 429 until the minute is over;
 * otherwise the answer would still tell a guesser which one is right.
 */
export function createSharedStoreMiddleware({ base, dir, pin }) {
  const prefix = `${base.replace(/\/?$/, '/')}shared/`;
  const wrongPins = new Map();
  /** 204: right PIN, 403: wrong, 429: too many wrong ones from this address. */
  const checkPin = req => {
    const now = Date.now(), address = req.socket.remoteAddress;
    for (const [key, entry] of wrongPins) if (entry.until <= now) wrongPins.delete(key);
    const tries = wrongPins.get(address) ?? { count: 0, until: now + PIN_WINDOW_MS };
    if (tries.count >= PIN_TRIES) return 429;
    if (pinMatches(pin, req.headers['x-hometwin-pin'])) return 204;
    tries.count++;
    wrongPins.set(address, tries);
    return 403;
  };
  return async (req, res, next) => {
    // An error here would be an unhandled rejection and end the whole dev server.
    if (!URL.canParse(req.url, 'http://localhost')) return send(res, 400);
    const url = new URL(req.url, 'http://localhost');
    if (!url.pathname.startsWith(prefix)) return next();
    let rel;
    try { rel = decodeURIComponent(url.pathname.slice(prefix.length)); } catch { return send(res, 400); }
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (rel === 'check-pin') return send(res, checkPin(req));
    if (!FILE.test(rel)) return send(res, 404);
    const file = path.join(dir, ...rel.split('/'));
    try {
      if (req.method === 'GET' || req.method === 'HEAD') {
        const stat = await fs.stat(file).catch(() => null);
        if (!stat?.isFile()) return send(res, 404);
        const etag = `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
        res.setHeader('ETag', etag);
        if (req.headers['if-none-match'] === etag) return send(res, 304);
        res.setHeader('Content-Type', TYPES[rel.split('.').pop()] ?? 'application/octet-stream');
        res.setHeader('Content-Length', String(stat.size));
        if (req.method === 'HEAD') return res.end();
        // Also covers a file replaced or removed while it is read and a client that leaves.
        pipeline(createReadStream(file), res, () => {});
        return;
      }
      if (req.method !== 'PUT' && req.method !== 'DELETE') return send(res, 405);
      const allowed = checkPin(req);
      if (allowed !== 204) return send(res, allowed);
      if (req.method === 'DELETE') {
        await fs.rm(file, { force: true });
        return send(res, 204);
      }
      await fs.mkdir(path.dirname(file), { recursive: true });
      // Write beside the target and rename, so readers never see a partial file.
      const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
      const handle = await fs.open(temp, 'w');
      let size = 0;
      try {
        for await (const chunk of req) {
          size += chunk.length;
          if (size > MAX_BYTES) throw Object.assign(new Error('too large'), { status: 413 });
          await handle.write(chunk);
        }
      } catch (error) {
        await handle.close();
        await fs.rm(temp, { force: true });
        return send(res, error.status ?? 500);
      }
      await handle.close();
      await fs.rename(temp, file);
      return send(res, 204);
    } catch {
      return send(res, 500);
    }
  };
}

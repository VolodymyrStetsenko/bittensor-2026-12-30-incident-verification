/**
 * HTTP JSON-RPC provider that caches every successful response under data/.
 * OFFLINE=1 serves only the cache and fails on a miss, so CI can re-run
 * without contacting the network.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class CachedHttpProvider {
  constructor({ url, fallbackUrls = [], cacheDir, offline = false, live = false, retries = 8, userAgent, minIntervalMs = 80 }) {
    this.url = url;
    this.fallbackUrls = fallbackUrls;
    this.cacheDir = cacheDir;
    this.offline = offline;
    this.live = live;
    this.retries = retries;
    this.userAgent = userAgent || "bittensor-2026-12-30-incident-verification/1.0";
    this.minIntervalMs = minIntervalMs;
    this.connected = false;
    this.hits = 0;
    this.misses = 0;
    this.queue = Promise.resolve();
    this.nextSlot = 0;
  }

  get hasSubscriptions() {
    return false;
  }

  get isConnected() {
    // HttpProvider reports connected immediately; ApiPromise only starts
    // initialisation when this is already true at construction.
    return true;
  }

  async connect() {
    this.connected = true;
  }

  async disconnect() {
    this.connected = false;
  }

  clone() {
    return new CachedHttpProvider({
      url: this.url,
      fallbackUrls: this.fallbackUrls,
      cacheDir: this.cacheDir,
      offline: this.offline,
      live: this.live,
      retries: this.retries,
      userAgent: this.userAgent,
      minIntervalMs: this.minIntervalMs,
    });
  }

  on() {
    return () => {};
  }

  cachePath(method, params) {
    const key = createHash("sha256")
      .update(JSON.stringify({ method, params }))
      .digest("hex");
    return path.join(this.cacheDir, method, `${key}.json.gz`);
  }

  readCache(method, params) {
    const file = this.cachePath(method, params);
    if (!fs.existsSync(file)) return undefined;
    this.hits += 1;
    return JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString("utf8"));
  }

  writeCache(method, params, result) {
    const file = this.cachePath(method, params);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, zlib.gzipSync(Buffer.from(JSON.stringify(result))));
    fs.renameSync(tmp, file);
  }

  async send(method, params) {
    // Live mode never reads the snapshot cache. Replay/offline never writes it.
    if (!this.live) {
      const cached = this.readCache(method, params);
      if (cached !== undefined) return cached;
    }
    if (this.offline && !this.live) {
      throw new Error(`OFFLINE cache miss: ${method} ${JSON.stringify(params).slice(0, 180)}`);
    }
    this.misses += 1;
    const urls = [this.url, ...this.fallbackUrls];
    let lastError;
    for (let attempt = 0; attempt < this.retries; attempt += 1) {
      const endpoint = urls[attempt % urls.length];
      try {
        await this.throttle();
        const response = await fetch(endpoint, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "user-agent": this.userAgent,
          },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        });
        if (response.status === 429 || response.status === 403 || response.status >= 500) {
          throw new Error(`HTTP ${response.status} for ${method}`);
        }
        if (!response.ok) {
          throw new Error(`HTTP ${response.status} for ${method}`);
        }
        const body = await response.json();
        if (body.id !== 1) {
          throw new Error(`${method}: unexpected JSON-RPC id ${body.id}`);
        }
        if (body.error) {
          throw new Error(`${method}: ${JSON.stringify(body.error)}`);
        }
        if (!this.live) this.writeCache(method, params, body.result);
        return body.result;
      } catch (error) {
        lastError = error;
        const rateLimited = String(error.message || error).includes("HTTP 429");
        const wait = rateLimited
          ? Math.min(60000, 8000 * (attempt + 1))
          : Math.min(20000, 1000 * 2 ** attempt);
        await sleep(wait);
      }
    }
    throw new Error(`${method} failed after ${this.retries} attempts: ${lastError}`);
  }

  throttle() {
    const run = this.queue.then(async () => {
      const now = Date.now();
      const wait = Math.max(0, this.nextSlot - now);
      this.nextSlot = Math.max(now, this.nextSlot) + this.minIntervalMs;
      if (wait) await sleep(wait);
    });
    this.queue = run.catch(() => {});
    return run;
  }
}

export async function cachedJsonRpc(provider, method, params) {
  return provider.send(method, params);
}

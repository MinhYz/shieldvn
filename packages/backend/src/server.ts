import { randomBytes } from 'node:crypto';
import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { createDatabase } from './db.js';
import { syncAllFeeds } from './services/feeds.js';

const PORT = Number(process.env.PORT ?? '8787');
const DB_PATH = process.env.DB_PATH ?? './data/shieldvn.sqlite';
let adminApiKey = process.env.ADMIN_API_KEY ?? '';

if (!adminApiKey) {
  adminApiKey = randomBytes(16).toString('hex');
  console.warn(`[ShieldVN Backend] ADMIN_API_KEY not set — generated ephemeral dev key: ${adminApiKey}`);
}

const db = await createDatabase(DB_PATH);
const app = createApp(db, {
  adminApiKey,
  vtApiKey: process.env.VIRUSTOTAL_API_KEY,
  gsbApiKey: process.env.GOOGLE_SAFE_BROWSING_KEY,
  rateLimitPerMinute: Number(process.env.RATE_LIMIT_PER_MIN ?? '120'),
});

if (process.env.ENABLE_FEED_CRON === 'true') {
  const intervalMs = 6 * 3600_000;
  setInterval(() => {
    void syncAllFeeds(db).then((res) => console.log('[ShieldVN Feed Sync]', res));
  }, intervalMs);
}

serve({ fetch: app.fetch, port: PORT, hostname: '127.0.0.1' }, (info) => {
  console.log(`[ShieldVN Backend] listening on http://127.0.0.1:${info.port}`);
});

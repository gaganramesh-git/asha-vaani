// Zero-dependency server: static files, an optional Sarvam speech relay (the API key never reaches the browser),
// and accounts + sync stored in one SQLite file. All routes live in lib/app.js.
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './lib/app.js';

const PORT = Number(process.env.PORT) || 3000;
const KEY = process.env.SARVAM_API_KEY?.trim() || '';
const DATA_DIR = resolve(process.env.DATA_DIR || join(fileURLToPath(new URL('.', import.meta.url)), 'data'));
mkdirSync(DATA_DIR, { recursive: true });

const app = createApp({
  dbPath: join(DATA_DIR, 'asha-vaani.db'),
  sarvamKey: KEY,
  sarvamUrl: process.env.SARVAM_URL || undefined, // only for testing against a stand-in
  sarvamModel: process.env.SARVAM_MODEL?.trim() || '',
  sarvamTtsUrl: process.env.SARVAM_TTS_URL || undefined, // only for testing against a stand-in
  sarvamSpeaker: process.env.SARVAM_SPEAKER?.trim() || '', // optional Sarvam voice name; empty uses Sarvam's default
  secureCookies: process.env.COOKIE_SECURE === '1',
});
app.server.listen(PORT, '0.0.0.0', () => {
  console.log(`ASHA Vaani running at http://localhost:${PORT}`);
  console.log(KEY ? 'Speech: Sarvam (with the phone\'s own speech recognition as the fallback); replies use Sarvam\'s voice where the phone has none' : 'Sarvam key not set: the phone\'s own speech recognition will be used');
  console.log(`Accounts and sync: data in ${DATA_DIR}`);
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => app.close().then(() => process.exit(0)));

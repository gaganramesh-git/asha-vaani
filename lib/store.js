// Accounts, sessions and synced records in one SQLite file (node:sqlite, built into Node 22.13+). No other dependency.
import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('anm', 'asha')),
    pass TEXT NOT NULL,
    supervisor_id INTEGER REFERENCES users(id),
    last_sync_at INTEGER,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS records (
    owner_id INTEGER NOT NULL REFERENCES users(id),
    kind TEXT NOT NULL CHECK (kind IN ('patient', 'visit')),
    id TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    data TEXT NOT NULL,
    seq INTEGER NOT NULL,
    PRIMARY KEY (owner_id, kind, id)
  );
  CREATE INDEX IF NOT EXISTS records_by_seq ON records (owner_id, seq);
  CREATE TABLE IF NOT EXISTS counter (id INTEGER PRIMARY KEY CHECK (id = 1), seq INTEGER NOT NULL);
  INSERT OR IGNORE INTO counter (id, seq) VALUES (1, 0);
`;

const publicUser = u => (u ? { id: u.id, username: u.username, name: u.name, role: u.role } : null);
const asRecord = r => ({ kind: r.kind, id: r.id, updatedAt: r.updated_at, data: JSON.parse(r.data) });

export function openStore(path) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 2000;');
  db.exec(SCHEMA);

  const q = {
    userByName: db.prepare('SELECT * FROM users WHERE username = ?'),
    userById: db.prepare('SELECT * FROM users WHERE id = ?'),
    addUser: db.prepare('INSERT INTO users (username, name, role, pass, supervisor_id, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING *'),
    ashasOf: db.prepare("SELECT * FROM users WHERE supervisor_id = ? AND role = 'asha' ORDER BY name"),
    touchSync: db.prepare('UPDATE users SET last_sync_at = ? WHERE id = ?'),
    addSession: db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)'),
    session: db.prepare('SELECT * FROM sessions WHERE token_hash = ?'),
    dropSession: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
    dropExpired: db.prepare('DELETE FROM sessions WHERE expires_at <= ?'),
    nextSeq: db.prepare('UPDATE counter SET seq = seq + 1 WHERE id = 1 RETURNING seq'),
    currentSeq: db.prepare('SELECT seq FROM counter WHERE id = 1'),
    record: db.prepare('SELECT * FROM records WHERE owner_id = ? AND kind = ? AND id = ?'),
    insert: db.prepare('INSERT INTO records (owner_id, kind, id, updated_at, data, seq) VALUES (?, ?, ?, ?, ?, ?)'),
    update: db.prepare('UPDATE records SET updated_at = ?, data = ?, seq = ? WHERE owner_id = ? AND kind = ? AND id = ?'),
    since: db.prepare('SELECT * FROM records WHERE owner_id = ? AND seq > ? ORDER BY seq'),
    all: db.prepare('SELECT * FROM records WHERE owner_id = ? ORDER BY seq'),
  };

  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const out = fn(); db.exec('COMMIT'); return out; }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  }

  // One record from a phone. The newer copy wins; a visit's "referred" never goes back to false.
  function upsert(ownerId, rec) {
    const row = q.record.get(ownerId, rec.kind, rec.id);
    if (!row) {
      q.insert.run(ownerId, rec.kind, rec.id, rec.updatedAt, JSON.stringify(rec.data), q.nextSeq.get().seq);
      return;
    }
    const stored = JSON.parse(row.data);
    const keepReferred = rec.kind === 'visit' && stored.referred === true;
    if (rec.updatedAt > row.updated_at) {
      const data = keepReferred ? { ...rec.data, referred: true } : rec.data;
      q.update.run(rec.updatedAt, JSON.stringify(data), q.nextSeq.get().seq, ownerId, rec.kind, rec.id);
    } else if (rec.kind === 'visit' && rec.data.referred === true && !keepReferred) {
      q.update.run(row.updated_at, JSON.stringify({ ...stored, referred: true }), q.nextSeq.get().seq, ownerId, rec.kind, rec.id);
    }
  }

  return {
    findUser: username => q.userByName.get(username),
    getUser: id => q.userById.get(id),
    addUser: ({ username, name, role, pass, supervisorId = null }, now) => q.addUser.get(username, name, role, pass, supervisorId, now),
    ashasOf: anmId => q.ashasOf.all(anmId),
    publicUser,

    addSession: (tokenHash, userId, expiresAt) => q.addSession.run(tokenHash, userId, expiresAt),
    session: tokenHash => q.session.get(tokenHash),
    dropSession: tokenHash => q.dropSession.run(tokenHash),
    dropExpired: now => q.dropExpired.run(now),

    // Apply what the phone sent, then return everything newer than its cursor plus the winning copy of each record it sent.
    sync(ownerId, since, incoming, now) {
      return transaction(() => {
        for (const rec of incoming) upsert(ownerId, rec);
        q.touchSync.run(now, ownerId);
        const out = new Map(q.since.all(ownerId, since).map(r => [`${r.kind}:${r.id}`, asRecord(r)]));
        for (const rec of incoming) {
          const key = `${rec.kind}:${rec.id}`;
          if (!out.has(key)) out.set(key, asRecord(q.record.get(ownerId, rec.kind, rec.id)));
        }
        return { cursor: q.currentSeq.get().seq, records: [...out.values()] };
      });
    },
    recordsOf: ownerId => q.all.all(ownerId).map(asRecord),
    close: () => db.close(),
  };
}

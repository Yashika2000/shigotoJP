const { Pool } = require('pg');
const { createHash, randomUUID } = require('node:crypto');
const Data = require('../public/js/learning-data');
const digest = value => createHash('sha256').update(value).digest('hex');

class PostgresStore {
  constructor(connectionString, options = {}) {
    const { pool, ...connectionOptions } = options;
    this.pool = pool || new Pool({ connectionString, max: 5, connectionTimeoutMillis: 5000, statement_timeout: 15000, ...connectionOptions });
    this.pool.on('error', () => console.error('Learning database connection interrupted.'));
  }
  async initialize() {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS shigoto_users (
        id UUID PRIMARY KEY, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
        recovery_hash TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS shigoto_sessions (
        token_hash TEXT PRIMARY KEY, user_id UUID NOT NULL REFERENCES shigoto_users(id) ON DELETE CASCADE,
        expires_at TIMESTAMPTZ NOT NULL
      );
      CREATE INDEX IF NOT EXISTS shigoto_sessions_expiry ON shigoto_sessions(expires_at);
      CREATE TABLE IF NOT EXISTS shigoto_translations (
        user_id UUID NOT NULL REFERENCES shigoto_users(id) ON DELETE CASCADE,
        entry_hash TEXT NOT NULL, data JSONB NOT NULL,
        PRIMARY KEY (user_id, entry_hash)
      );
      CREATE TABLE IF NOT EXISTS shigoto_recall (
        user_id UUID NOT NULL REFERENCES shigoto_users(id) ON DELETE CASCADE,
        word_hash TEXT NOT NULL, word TEXT NOT NULL, remembered BOOLEAN NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL, PRIMARY KEY (user_id, word_hash)
      );
      CREATE TABLE IF NOT EXISTS shigoto_auth_limits (
        key TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires_at TIMESTAMPTZ NOT NULL
      );
    `);
  }
  async findUser(username) {
    return (await this.pool.query('SELECT id, username, password_hash, recovery_hash FROM shigoto_users WHERE username = $1', [username])).rows[0];
  }
  async createUser(username, passwordHash, recoveryHash) {
    return (await this.pool.query('INSERT INTO shigoto_users(id, username, password_hash, recovery_hash) VALUES ($1,$2,$3,$4) RETURNING id, username', [randomUUID(), username, passwordHash, recoveryHash])).rows[0];
  }
  async createSession(userId, tokenHash, expiresAt) {
    await this.pool.query('DELETE FROM shigoto_sessions WHERE expires_at < now()');
    await this.pool.query('INSERT INTO shigoto_sessions(token_hash, user_id, expires_at) VALUES ($1,$2,$3)', [tokenHash, userId, expiresAt]);
  }
  async sessionUser(tokenHash) {
    return (await this.pool.query('SELECT u.id, u.username FROM shigoto_sessions s JOIN shigoto_users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at > now()', [tokenHash])).rows[0];
  }
  async deleteSession(tokenHash) { await this.pool.query('DELETE FROM shigoto_sessions WHERE token_hash=$1', [tokenHash]); }
  async recoverUser(userId, recoveryHash, passwordHash, nextRecoveryHash) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const updated = await client.query('UPDATE shigoto_users SET password_hash=$1, recovery_hash=$2 WHERE id=$3 AND recovery_hash=$4 RETURNING id', [passwordHash, nextRecoveryHash, userId, recoveryHash]);
      if (!updated.rowCount) { await client.query('ROLLBACK'); return false; }
      await client.query('DELETE FROM shigoto_sessions WHERE user_id=$1', [userId]);
      await client.query('COMMIT'); return true;
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  }
  async allowAuth(key) {
    await this.pool.query('DELETE FROM shigoto_auth_limits WHERE expires_at < now()');
    const { rows } = await this.pool.query(`INSERT INTO shigoto_auth_limits(key, attempts, expires_at) VALUES ($1,1,now()+interval '15 minutes')
      ON CONFLICT (key) DO UPDATE SET attempts=shigoto_auth_limits.attempts+1 RETURNING attempts`, [key]);
    return rows[0].attempts <= 20;
  }
  async readProgress(userId, executor = this.pool) {
    const translations = (await executor.query('SELECT data FROM shigoto_translations WHERE user_id=$1', [userId])).rows.map(r => r.data);
    const recall = (await executor.query('SELECT word, remembered, updated_at FROM shigoto_recall WHERE user_id=$1', [userId])).rows.map(r => ({ word: r.word, remembered: r.remembered, updatedAt: r.updated_at.toISOString() }));
    return Data.normalize({ translations: translations.sort((a, b) => a.savedAt.localeCompare(b.savedAt)), learned: [], recall });
  }
  async mergeProgress(userId, incoming) {
    const bank = Data.normalize(incoming), client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      // Serialize writes for this user only; merging never replaces another device's history.
      await client.query('SELECT id FROM shigoto_users WHERE id=$1 FOR UPDATE', [userId]);
      if (bank.translations.length) await client.query(`INSERT INTO shigoto_translations(user_id, entry_hash, data)
        SELECT $1, x.entry_hash, x.data FROM jsonb_to_recordset($2::jsonb) AS x(entry_hash TEXT, data JSONB)
        ON CONFLICT (user_id, entry_hash) DO NOTHING`, [userId, JSON.stringify(bank.translations.map(t => ({ entry_hash: digest(Data.identity(t)), data: t })))]);
      if (bank.recall.length) await client.query(`INSERT INTO shigoto_recall(user_id, word_hash, word, remembered, updated_at)
        SELECT $1, x.word_hash, x.word, x.remembered, x.updated_at FROM jsonb_to_recordset($2::jsonb) AS x(word_hash TEXT, word TEXT, remembered BOOLEAN, updated_at TIMESTAMPTZ)
        ON CONFLICT (user_id, word_hash) DO UPDATE SET remembered=EXCLUDED.remembered, updated_at=EXCLUDED.updated_at
        WHERE EXCLUDED.updated_at > shigoto_recall.updated_at OR (EXCLUDED.updated_at = shigoto_recall.updated_at AND NOT EXCLUDED.remembered)`, [userId, JSON.stringify(bank.recall.map(r => ({ word_hash: digest(r.word), word: r.word, remembered: r.remembered, updated_at: r.updatedAt })))]);
      const merged = await this.readProgress(userId, client);
      await client.query('COMMIT'); return merged;
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  }
  async health() { await this.pool.query('SELECT 1'); }
  async close() { await this.pool.end(); }
}
module.exports = { PostgresStore, digest };

const path = require('node:path');
const fs = require('node:fs/promises');
const { PostgresStore } = require('./progress-store');

// A single embedded PostgreSQL connection needs an exclusive lease for transactions.
// Ordinary queries also take the lease so they cannot run inside another request's transaction.
function embeddedPool(db) {
  let tail = Promise.resolve();
  async function acquire() {
    const previous = tail;
    let release;
    tail = new Promise(resolve => { release = resolve; });
    await previous;
    return release;
  }
  async function query(sql, parameters) {
    const results = parameters === undefined ? await db.exec(sql) : [await db.query(sql, parameters)];
    const result = results[results.length - 1] || { rows: [], affectedRows: 0 };
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  }
  return {
    on() {},
    async query(sql, parameters) {
      const release = await acquire();
      try { return await query(sql, parameters); } finally { release(); }
    },
    async connect() {
      const unlock = await acquire();
      let released = false;
      return { query, release() { if (!released) { released = true; unlock(); } } };
    },
    async end() {
      const release = await acquire();
      try { await db.close(); } finally { release(); }
    }
  };
}
async function createLocalStore(directory = path.join(__dirname, '..', '.data', 'shigotojp')) {
  // The embedded engine is installed with development dependencies, never used on Render.
  const { PGlite } = require('@electric-sql/pglite');
  const resolved = path.resolve(directory);
  await fs.mkdir(resolved, { recursive: true });
  const db = new PGlite(resolved);
  const store = new PostgresStore(null, { pool: embeddedPool(db) });
  try { await store.initialize(); return store; }
  catch (error) { await store.close(); throw error; }
}
function canUseLocalStore(env = process.env) {
  return !env.DATABASE_URL && env.NODE_ENV !== 'production' && !env.RENDER && !env.RENDER_EXTERNAL_URL;
}
module.exports = { embeddedPool, createLocalStore, canUseLocalStore };

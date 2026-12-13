const express = require('express');
const { randomBytes, scrypt: scryptCallback, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');
const { digest } = require('./progress-store');
const Data = require('../public/js/learning-data');
const scrypt = promisify(scryptCallback);
const COOKIE = 'shigotojp_session';
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const derived = await scrypt(password, salt, 64);
  return `scrypt:${salt}:${derived.toString('hex')}`;
}
async function verifyPassword(password, encoded) {
  const [, salt, hash] = encoded.split(':');
  if (!salt || !/^[a-f0-9]{128}$/.test(hash || '')) return false;
  const derived = await scrypt(password, salt, 64);
  return timingSafeEqual(derived, Buffer.from(hash, 'hex'));
}
function passwordValid(password) { return typeof password === 'string' && password.length >= 12 && password.length <= 128; }
function sessionToken(req) { return (req.headers.cookie || '').match(/(?:^|;\s*)shigotojp_session=([a-zA-Z0-9_-]{43})(?:;|$)/)?.[1]; }
function accountRouter({ store, production = process.env.NODE_ENV === 'production', appOrigin = process.env.APP_ORIGIN || process.env.RENDER_EXTERNAL_URL } = {}) {
  const router = express.Router();
  const smallBody = express.json({ limit: '16kb' });
  const wrap = fn => async (req, res, next) => { try { await fn(req, res); } catch (error) { next(error); } };
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method === 'POST') {
      if (!req.is('application/json')) return res.status(415).json({ error: 'Send this request as JSON.' });
      const origin = req.headers.origin;
      const expected = appOrigin ? new URL(appOrigin).origin : `${req.protocol}://${req.get('host')}`;
      if (req.headers['sec-fetch-site'] === 'cross-site' || origin && origin !== expected) return res.status(403).json({ error: 'This request came from a different site. Refresh this page and try again.' });
    }
    next();
  });
  const requireStore = (req, res, next) => store ? next() : res.status(503).json({ error: 'Cloud accounts are not configured yet. Browser saving and backups are still available.' });
  const authenticated = async (req, res, next) => {
    try {
      const token = sessionToken(req);
      const user = token && await store.sessionUser(digest(token));
      if (!user) return res.status(401).json({ error: 'Please sign in to sync your learning progress.' });
      if (req.method === 'POST' && req.get('X-Shigoto-Account') !== user.id) return res.status(409).json({ error: 'The signed-in account changed. Refresh this page before syncing.' });
      req.user = user; next();
    } catch (error) { next(error); }
  };
  async function establish(res, user) {
    const token = randomBytes(32).toString('base64url');
    await store.createSession(user.id, digest(token), new Date(Date.now() + SESSION_MS));
    res.cookie(COOKIE, token, { httpOnly: true, secure: production, sameSite: 'lax', path: '/', maxAge: SESSION_MS });
  }
  const throttle = async (req, res, next) => {
    try {
      if (!await store.allowAuth(digest(`auth:${req.ip}`))) return res.status(429).json({ error: 'Too many account attempts. Please wait 15 minutes and try again.' });
      next();
    } catch (error) { next(error); }
  };
  router.get('/auth/session', wrap(async (req, res) => {
    if (!store) return res.json({ available: false, user: null });
    const token = sessionToken(req);
    const user = token && await store.sessionUser(digest(token));
    res.json({ available: true, user: user || null });
  }));
  router.post('/auth/register', requireStore, smallBody, throttle, wrap(async (req, res) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    if (!/^[a-z0-9_]{3,32}$/.test(username)) return res.status(400).json({ error: 'Use 3–32 letters, numbers or underscores for your username.' });
    if (!passwordValid(req.body.password)) return res.status(400).json({ error: 'Use a password between 12 and 128 characters.' });
    const recoveryCode = randomBytes(32).toString('base64url');
    let user;
    try { user = await store.createUser(username, await hashPassword(req.body.password), digest(recoveryCode)); }
    catch (error) { if (error.code === '23505') return res.status(409).json({ error: 'This username is already taken. Choose another or sign in.' }); throw error; }
    await establish(res, user);
    res.status(201).json({ user, recoveryCode });
  }));
  router.post('/auth/login', requireStore, smallBody, throttle, wrap(async (req, res) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    const password = req.body?.password;
    if (!/^[a-z0-9_]{3,32}$/.test(username) || typeof password !== 'string' || password.length > 128) return res.status(400).json({ error: 'Enter your username and password.' });
    const user = await store.findUser(username);
    // Perform a password derivation even for unknown usernames.
    const valid = await verifyPassword(password, user?.password_hash || `scrypt:${'0'.repeat(32)}:${'0'.repeat(128)}`);
    if (!user || !valid) return res.status(401).json({ error: 'The username or password is incorrect.' });
    const publicUser = { id: user.id, username: user.username };
    await establish(res, publicUser); res.json({ user: publicUser });
  }));
  router.post('/auth/logout', requireStore, smallBody, wrap(async (req, res) => {
    const token = sessionToken(req);
    if (token) await store.deleteSession(digest(token));
    res.clearCookie(COOKIE, { httpOnly: true, secure: production, sameSite: 'lax', path: '/' });
    res.json({ ok: true });
  }));
  router.post('/auth/recover', requireStore, smallBody, throttle, wrap(async (req, res) => {
    if (!passwordValid(req.body?.password) || typeof req.body?.recoveryCode !== 'string' || !/^[\w-]{43}$/.test(req.body.recoveryCode) || typeof req.body?.username !== 'string') return res.status(400).json({ error: 'Enter your username, recovery code, and a new password of 12–128 characters.' });
    const user = await store.findUser(req.body.username.trim().toLowerCase());
    const recoveryHash = digest(req.body.recoveryCode);
    if (!user || !timingSafeEqual(Buffer.from(recoveryHash), Buffer.from(user.recovery_hash))) return res.status(401).json({ error: 'The username or recovery code is incorrect.' });
    const recoveryCode = randomBytes(32).toString('base64url');
    const updated = await store.recoverUser(user.id, recoveryHash, await hashPassword(req.body.password), digest(recoveryCode));
    if (!updated) return res.status(401).json({ error: 'This recovery code has already been used.' });
    await establish(res, user); res.json({ user: { id: user.id, username: user.username }, recoveryCode });
  }));
  router.get('/progress', requireStore, authenticated, wrap(async (req, res) => res.json({ progress: await store.readProgress(req.user.id) })));
  router.post('/progress', requireStore, authenticated, express.json({ limit: '10mb' }), wrap(async (req, res) => {
    let progress;
    try { progress = Data.normalize(req.body); } catch (error) { return res.status(400).json({ error: error.message }); }
    res.json({ progress: await store.mergeProgress(req.user.id, progress) });
  }));
  return router;
}
module.exports = { accountRouter, hashPassword, verifyPassword };

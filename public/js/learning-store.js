(() => {
  'use strict';
  const D = window.LearningData;
  const GUEST_KEY = 'shigotojp.learning.v1';
  const ACTIVE_KEY = 'shigotojp.active-account.v1';
  let user = null, verified = false, available = false, progress = D.empty(), storageKey = GUEST_KEY;
  let connectionState = 'checking';
  let revision = 0, syncedRevision = -1, running = null, message = 'Checking account storage…', storageError = '';
  const listeners = new Set();
  try {
    const cached = JSON.parse(localStorage.getItem(ACTIVE_KEY));
    if (cached && /^[a-f0-9-]{36}$/i.test(cached.id) && typeof cached.username === 'string') user = cached;
  } catch {}
  if (user) storageKey = `shigotojp.learning.account.${user.id}`;
  function notify() {
    const status = document.querySelector('#cloudStatus');
    if (status) status.textContent = message;
    document.querySelectorAll('[data-account-link]').forEach(link => { link.textContent = user ? `Account: ${user.username}` : 'Sign in to sync progress'; });
    const retry = document.querySelector('#retrySync');
    if (retry) retry.hidden = !user || syncedRevision >= revision;
    if (storageError) {
      const warning = document.querySelector('#storageWarning');
      if (warning) { warning.hidden = false; warning.textContent = storageError; }
    }
    for (const callback of listeners) callback();
  }
  function readKey(key) {
    const raw = localStorage.getItem(key);
    return raw ? D.normalize(JSON.parse(raw)) : D.empty();
  }
  function load() {
    try {
      const disk = readKey(storageKey);
      progress = D.merge(progress, disk);
      return progress;
    } catch {
      storageError = 'This browser’s learning history could not be read. Existing data has been kept. Export a backup if possible before changing browser storage.';
      const warning = document.querySelector('#storageWarning');
      if (warning) { warning.hidden = false; warning.textContent = storageError; }
      return null;
    }
  }
  function persist(next) {
    try { localStorage.setItem(storageKey, JSON.stringify(next)); storageError = ''; return true; }
    catch {
      storageError = 'Browser storage is full or blocked. Keep this page open and export a backup. Signed-in progress will still be sent to your account when connected.';
      return false;
    }
  }
  function save(next) {
    // Merge a fresh disk copy before writing so another tab's additions are retained.
    const disk = load();
    if (!disk) return false;
    progress = D.merge(disk, next); revision++;
    const saved = persist(progress);
    message = user ? 'Progress is waiting to sync…' : 'Saved in this browser. Sign in for cross-device saving.';
    notify();
    if (user && verified) void sync();
    return saved;
  }
  async function request(url, options = {}) {
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch(url, { credentials: 'same-origin', ...options, signal: controller.signal });
      let body;
      try { body = await response.json(); } catch { throw new Error(response.status === 404 ? 'The running server is outdated. Restart it to enable accounts and syncing.' : 'The server returned an unreadable response. Please retry shortly.'); }
      if (!response.ok) { const error = new Error(body.error || 'The request failed. Please try again.'); error.status = response.status; throw error; }
      return body;
    } catch (error) {
      if (error.name === 'AbortError') throw new Error('The connection timed out. Your browser copy is kept; retry syncing when connected.');
      if (error instanceof TypeError) throw new Error('Could not connect. Your browser copy is kept; retry when connected.');
      throw error;
    } finally { clearTimeout(timer); }
  }
  const json = value => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) });
  async function sync() {
    if (running) return running;
    if (!user || !verified) { message = user ? 'Sign in again to sync pending progress. Your browser copy is kept.' : 'Saved in this browser. Sign in for cross-device saving.'; notify(); return false; }
    const owner = user.id;
    running = (async () => {
      try {
        do {
          const snapshot = load();
          if (!snapshot) return false;
          const sentRevision = revision;
          message = 'Syncing learning progress…'; notify();
          const response = await request('/api/progress', { ...json(snapshot), headers: { 'Content-Type': 'application/json', 'X-Shigoto-Account': owner } });
          if (!user || user.id !== owner) return false;
          const latest = load();
          if (!latest) return false;
          progress = D.merge(latest, response.progress);
          persist(progress); syncedRevision = sentRevision;
        } while (syncedRevision < revision);
        message = `Saved to ${user.username}’s account. Up to date on this device.`;
        notify(); return true;
      } catch (error) {
        if (error.status === 401) verified = false;
        message = `Sync incomplete. ${error.message}`; notify(); return false;
      }
    })().finally(() => { running = null; });
    return running;
  }
  function setUser(next) {
    user = next; verified = true; available = true;
    storageKey = user ? `shigotojp.learning.account.${user.id}` : GUEST_KEY;
    progress = D.empty(); revision = 0; syncedRevision = -1; storageError = '';
    try {
      if (user) localStorage.setItem(ACTIVE_KEY, JSON.stringify(user));
      else localStorage.removeItem(ACTIVE_KEY);
    } catch {}
    load(); notify();
  }
  async function refreshSession() {
    try {
      const session = await request('/api/auth/session');
      if (user?.id !== session.user?.id) setUser(session.user);
      else { user = session.user; verified = true; }
      available = session.available;
      connectionState = available ? 'ready' : 'unconfigured';
      load();
      if (user) await sync();
      else { message = available ? 'Saved in this browser. Sign in for cross-device saving.' : 'Cloud accounts are not configured. Browser saving and backups are available.'; notify(); }
    } catch (error) {
      connectionState = 'unreachable';
      verified = false; load(); message = `${error.message} ${user ? 'Showing this account’s browser copy.' : 'Browser saving and backups are available.'}`; notify();
    }
  }
  async function authenticate(action, credentials) {
    if (running) await running;
    const result = await request(`/api/auth/${action}`, json(credentials));
    setUser(result.user);
    void sync(); return result;
  }
  async function logout() {
    if (user) await sync();
    await request('/api/auth/logout', json({}));
    setUser(null); message = 'Signed out. Showing this browser’s guest history.'; notify();
  }
  async function migrate() {
    if (!user || !verified) throw new Error('Sign in before uploading this browser’s guest history.');
    const guest = readKey(GUEST_KEY);
    if (!save(D.merge(load(), guest))) throw new Error('Could not save the merged browser copy. Export a backup before continuing.');
    return sync();
  }
  function download(contents, filename, type = 'application/json') {
    const url = URL.createObjectURL(new Blob([contents], { type }));
    const link = document.createElement('a'); link.href = url; link.download = filename;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  window.ShigotoLearning = {
    load, save, sync, refreshSession, authenticate, logout, migrate, request, download,
    get user() { return user; }, get available() { return available; },
    get verified() { return verified; }, get message() { return message; },
    get connectionState() { return connectionState; },
    guestCount() { try { return readKey(GUEST_KEY).translations.length; } catch { return 0; } },
    subscribe(callback) { listeners.add(callback); return () => listeners.delete(callback); }
  };
  const ready = refreshSession();
  window.ShigotoLearning.ready = ready;
  document.querySelector('#retrySync')?.addEventListener('click', () => refreshSession());
  window.addEventListener('online', () => refreshSession());
  window.addEventListener('storage', event => {
    if (event.key === storageKey) { load(); notify(); }
    if (event.key === ACTIVE_KEY) { location.reload(); }
  });
  load();
})();

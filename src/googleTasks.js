import { CONFIG } from './config.js';
import { extractDueTimeFromNotes, packNotesWithDueTime } from './lifecycle.js';

const TASKS_API_BASE = 'https://tasks.googleapis.com/tasks/v1';

/**
 * Browser-side Google Tasks REST API v1 + Google Identity Services (OAuth 2.0) client.
 * Scoped to accounts in CONFIG.ALLOWED_DOMAIN (@tabanag.com).
 */
export class GoogleTasksClient {
  constructor() {
    this.tokenClient = null;
    this.accessToken = null;
    this.tokenExpiry = 0;
    this.userEmail = null;
    this._restoreSession();
  }

  getClientId() {
    const saved = localStorage.getItem(CONFIG.STORAGE_KEYS.CLIENT_ID);
    return (saved || CONFIG.DEFAULT_GOOGLE_CLIENT_ID || '').trim();
  }

  setClientId(clientId) {
    const trimmed = (clientId || '').trim();
    if (trimmed) {
      localStorage.setItem(CONFIG.STORAGE_KEYS.CLIENT_ID, trimmed);
    } else {
      localStorage.removeItem(CONFIG.STORAGE_KEYS.CLIENT_ID);
    }
    this.tokenClient = null;
  }

  _restoreSession() {
    try {
      const token = localStorage.getItem(CONFIG.STORAGE_KEYS.TOKEN);
      const expiry = Number(localStorage.getItem(CONFIG.STORAGE_KEYS.TOKEN_EXPIRY) || 0);
      const email = localStorage.getItem(CONFIG.STORAGE_KEYS.USER_EMAIL);
      this.userEmail = email || null;
      if (token && expiry > Date.now() + 30_000) {
        this.accessToken = token;
        this.tokenExpiry = expiry;
      } else {
        // Keep userEmail & CONNECTED_MODE intact so we can silently refresh
        this.clearAccessTokenOnly();
      }
    } catch {
      // localStorage unavailable
    }
  }

  _saveSession(token, expiresInSeconds, email) {
    this.accessToken = token;
    this.tokenExpiry = Date.now() + Math.max(60, Number(expiresInSeconds || 3600)) * 1000;
    if (email !== undefined && email !== null) {
      this.userEmail = email;
    }
    try {
      localStorage.setItem(CONFIG.STORAGE_KEYS.TOKEN, this.accessToken);
      localStorage.setItem(CONFIG.STORAGE_KEYS.TOKEN_EXPIRY, String(this.tokenExpiry));
      localStorage.setItem(CONFIG.STORAGE_KEYS.CONNECTED_MODE, 'true');
      if (this.userEmail) {
        localStorage.setItem(CONFIG.STORAGE_KEYS.USER_EMAIL, this.userEmail);
      }
    } catch {
      // ignore storage errors
    }
  }

  clearAccessTokenOnly() {
    this.accessToken = null;
    this.tokenExpiry = 0;
    try {
      localStorage.removeItem(CONFIG.STORAGE_KEYS.TOKEN);
      localStorage.removeItem(CONFIG.STORAGE_KEYS.TOKEN_EXPIRY);
    } catch {
      // ignore
    }
  }

  clearSession() {
    this.clearAccessTokenOnly();
    this.userEmail = null;
    try {
      localStorage.removeItem(CONFIG.STORAGE_KEYS.USER_EMAIL);
      localStorage.removeItem(CONFIG.STORAGE_KEYS.CONNECTED_MODE);
      localStorage.removeItem(CONFIG.STORAGE_KEYS.CACHED_GOOGLE_DATA);
    } catch {
      // ignore
    }
  }

  isConnectedPreference() {
    try {
      return localStorage.getItem(CONFIG.STORAGE_KEYS.CONNECTED_MODE) === 'true' || this.isSignedIn();
    } catch {
      return this.isSignedIn();
    }
  }

  getCachedData() {
    try {
      const raw = localStorage.getItem(CONFIG.STORAGE_KEYS.CACHED_GOOGLE_DATA);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed?.lists) && Array.isArray(parsed?.tasks)) {
        return parsed;
      }
    } catch {
      // ignore malformed cache
    }
    return null;
  }

  saveCachedData({ lists, tasks }) {
    try {
      localStorage.setItem(
        CONFIG.STORAGE_KEYS.CACHED_GOOGLE_DATA,
        JSON.stringify({ lists, tasks, cachedAt: Date.now() })
      );
    } catch {
      // ignore quota errors
    }
  }

  isSignedIn() {
    return Boolean(this.accessToken && this.tokenExpiry > Date.now() + 15_000);
  }

  isExpiringSoon(withinMs = 5 * 60 * 1000) {
    return !this.accessToken || this.tokenExpiry <= Date.now() + withinMs;
  }

  async waitForGsi(timeoutMs = 8000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (window.google && window.google.accounts && window.google.accounts.oauth2) {
        return true;
      }
      await new Promise((r) => setTimeout(r, 120));
    }
    throw new Error(
      'Google Identity Services script failed to load. Check your internet connection or ad blocker.'
    );
  }

  /**
   * Launches Google OAuth popup scoped to CONFIG.ALLOWED_DOMAIN (@tabanag.com).
   * Pass `prompt: ''` to silently refresh an existing authorized account.
   */
  async signIn({ prompt = 'select_account', loginHint = '' } = {}) {
    const clientId = this.getClientId();
    if (!clientId) {
      throw new Error('Please enter your Google Cloud OAuth 2.0 Web Client ID first.');
    }

    await this.waitForGsi();
    const allowedDomain = (CONFIG.ALLOWED_DOMAIN || '').trim().toLowerCase();
    const effectiveHint = (loginHint || (prompt === '' ? this.userEmail : '') || '').trim();

    const tokenResponse = await new Promise((resolve, reject) => {
      try {
        const initOpts = {
          client_id: clientId,
          scope: CONFIG.GOOGLE_TASKS_SCOPES,
          callback: (resp) => {
            if (resp && resp.error) {
              reject(new Error(resp.error_description || resp.error));
            } else if (resp && resp.access_token) {
              resolve(resp);
            } else {
              reject(new Error('Google did not return an access token.'));
            }
          },
          error_callback: (err) => {
            reject(
              new Error(
                err?.message ||
                  'Sign-in popup was closed or blocked. Please allow popups for this site and try again.'
              )
            );
          },
        };
        if (allowedDomain) {
          initOpts.hosted_domain = allowedDomain;
        }
        if (effectiveHint) {
          initOpts.hint = effectiveHint;
        }
        this.tokenClient = window.google.accounts.oauth2.initTokenClient(initOpts);

        const reqOpts = { prompt };
        if (allowedDomain) {
          reqOpts.hd = allowedDomain;
        }
        if (effectiveHint) {
          reqOpts.login_hint = effectiveHint;
        }
        this.tokenClient.requestAccessToken(reqOpts);
      } catch (err) {
        reject(err);
      }
    });

    this._saveSession(tokenResponse.access_token, tokenResponse.expires_in, undefined);

    // Verify authenticated user's email belongs to the authorized domain
    try {
      const infoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${this.accessToken}` },
      });
      if (infoRes.ok) {
        const info = await infoRes.json();
        if (info?.email) {
          if (
            allowedDomain &&
            !info.email.toLowerCase().endsWith(`@${allowedDomain}`)
          ) {
            this.signOut();
            throw new Error(
              `Signed in as ${info.email}, but only @${allowedDomain} accounts are authorized.`
            );
          }
          this._saveSession(this.accessToken, tokenResponse.expires_in, info.email);
        }
      }
    } catch (err) {
      if (err?.message?.includes('only @')) {
        throw err;
      }
      // Non-fatal if userinfo network lookup fails
    }

    return { email: this.userEmail };
  }

  /**
   * Attempts to renew the Google OAuth access token without showing account chooser/consent.
   */
  async refreshTokenSilently() {
    return this.signIn({ prompt: '', loginHint: this.userEmail || '' });
  }

  signOut() {
    const token = this.accessToken;
    this.clearSession();
    if (token && window.google?.accounts?.oauth2?.revoke) {
      try {
        window.google.accounts.oauth2.revoke(token, () => {});
      } catch {
        // ignore revoke failures
      }
    }
  }

  async _apiFetch(path, options = {}) {
    if (!this.isSignedIn()) {
      const err = new Error('Google session expired. Please reconnect.');
      err.code = 'AUTH_EXPIRED';
      throw err;
    }

    const res = await fetch(`${TASKS_API_BASE}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });

    if (res.status === 401) {
      // Clear only the expired token — preserve connected mode & email for silent renewal
      this.clearAccessTokenOnly();
      const err = new Error('Google access token expired. Click Sync to refresh.');
      err.code = 'AUTH_EXPIRED';
      throw err;
    }

    if (res.status === 204) {
      return null;
    }

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = data?.error?.message || `Google Tasks API error (${res.status})`;
      throw new Error(msg);
    }

    return data;
  }

  async listTaskLists() {
    const lists = [];
    let pageToken = '';
    do {
      const qs = new URLSearchParams({ maxResults: '100' });
      if (pageToken) qs.set('pageToken', pageToken);
      const data = await this._apiFetch(`/users/@me/lists?${qs.toString()}`);
      if (Array.isArray(data?.items)) {
        lists.push(...data.items);
      }
      pageToken = data?.nextPageToken || '';
    } while (pageToken);
    return lists;
  }

  async listTasksForList(listId, listTitle = '') {
    const tasks = [];
    let pageToken = '';
    do {
      const qs = new URLSearchParams({
        showCompleted: 'true',
        showHidden: 'true',
        maxResults: '100',
      });
      if (pageToken) qs.set('pageToken', pageToken);
      const data = await this._apiFetch(
        `/lists/${encodeURIComponent(listId)}/tasks?${qs.toString()}`
      );
      if (Array.isArray(data?.items)) {
        for (const item of data.items) {
          if (item.deleted) continue;
          if (!item.title || !item.title.trim()) continue;
          const { cleanNotes, dueTime } = extractDueTimeFromNotes(item.notes || '');
          tasks.push({
            id: item.id,
            listId,
            listTitle,
            title: item.title,
            notes: cleanNotes,
            due: item.due || null,
            dueTime: item.due ? dueTime : '',
            status: item.status === 'completed' ? 'completed' : 'needsAction',
            completed: item.completed || null,
            updated: item.updated || null,
          });
        }
      }
      pageToken = data?.nextPageToken || '';
    } while (pageToken);
    return tasks;
  }

  async fetchAllListsAndTasks() {
    const rawLists = await this.listTaskLists();
    const lists = rawLists.map((l) => ({ id: l.id, title: l.title || 'Untitled List' }));
    const taskArrays = await Promise.all(
      lists.map((l) => this.listTasksForList(l.id, l.title))
    );
    const tasks = taskArrays.flat();
    return { lists, tasks };
  }

  async createTask(listId, { title, notes = '', due = null, dueTime = '' }) {
    const body = { title: title.trim() };
    const packedNotes = packNotesWithDueTime(notes, due ? dueTime : '');
    if (packedNotes) body.notes = packedNotes;
    if (due) body.due = due;

    const item = await this._apiFetch(`/lists/${encodeURIComponent(listId)}/tasks`, {
      method: 'POST',
      body: JSON.stringify(body),
    });

    const parsed = extractDueTimeFromNotes(item.notes || '');
    return {
      id: item.id,
      listId,
      title: item.title,
      notes: parsed.cleanNotes,
      due: item.due || null,
      dueTime: item.due ? parsed.dueTime : '',
      status: item.status === 'completed' ? 'completed' : 'needsAction',
      completed: item.completed || null,
      updated: item.updated || null,
    };
  }

  async updateTask(listId, taskId, updates) {
    const body = {};
    if (updates.title !== undefined) body.title = updates.title.trim();
    if (updates.notes !== undefined || updates.dueTime !== undefined) {
      const effectiveDue = updates.due !== undefined ? updates.due : true;
      body.notes = packNotesWithDueTime(
        updates.notes !== undefined ? updates.notes : '',
        effectiveDue ? updates.dueTime || '' : ''
      );
    }
    if (updates.due !== undefined) body.due = updates.due || null;
    if (updates.status !== undefined) {
      body.status = updates.status;
      if (updates.status === 'needsAction') {
        body.completed = null;
      }
    }

    const item = await this._apiFetch(
      `/lists/${encodeURIComponent(listId)}/tasks/${encodeURIComponent(taskId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      }
    );

    const parsed = extractDueTimeFromNotes(item.notes || '');
    return {
      id: item.id,
      listId,
      title: item.title,
      notes: parsed.cleanNotes,
      due: item.due || null,
      dueTime: item.due ? parsed.dueTime : '',
      status: item.status === 'completed' ? 'completed' : 'needsAction',
      completed: item.completed || null,
      updated: item.updated || null,
    };
  }

  async deleteTask(listId, taskId) {
    await this._apiFetch(
      `/lists/${encodeURIComponent(listId)}/tasks/${encodeURIComponent(taskId)}`,
      { method: 'DELETE' }
    );
  }
}

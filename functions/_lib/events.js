// shipsite_events ingestion — Pages Functions helper.
//
// This repository binds no D1 database today. The route therefore answers
// 503 { error: 'events_unavailable' } for valid events instead of 404;
// when the owner creates a D1 database and binds it as DB, VTA_DB or
// SITE_DB, the same route inserts into shipsite_events. No cleanup runs
// here: rows older than 90 days are cleared only by a separate,
// owner-authorized maintenance action.

const ALLOWED_EVENTS = new Set([
  'page_view',
  'task_start',
  'task_complete',
  'task_error',
  'export',
  'cta_click',
  'paywall_shown',
  'tool_job',
  'first_paid_use',
]);

const MAX_BODY_CHARS = 32 * 1024;
const MAX_PROP_KEYS = 20;
const MAX_PROP_STRING = 120;
const MAX_PATH = 300;
const MAX_SID = 64;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

function cleanString(value, max) {
  if (typeof value !== 'string') return '';
  let out = '';
  for (const ch of value) {
    const code = ch.charCodeAt(0);
    if (code >= 32 && code !== 127) out += ch;
  }
  return out.trim().slice(0, max);
}

function parseBody(raw) {
  const text = raw.trim();
  if (!text) return null;
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    return { name: text, path: '', props: {}, sid: '' };
  }
  if (typeof value === 'string') return { name: value, path: '', props: {}, sid: '' };
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return { name: value.name, path: value.path, props: value.props, sid: value.sid };
}

function sanitizeProps(value) {
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return '{}';
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return '{}';
  const out = {};
  let count = 0;
  for (const [key, raw] of Object.entries(value)) {
    if (count >= MAX_PROP_KEYS) break;
    if (!/^[a-z0-9_]{1,40}$/.test(key)) continue;
    if (typeof raw === 'string') out[key] = cleanString(raw, MAX_PROP_STRING);
    else if (typeof raw === 'number' && Number.isFinite(raw)) out[key] = raw;
    else if (typeof raw === 'boolean') out[key] = raw;
    else continue;
    count += 1;
  }
  return JSON.stringify(out);
}

function normalizeEvent(body) {
  if (!body) return null;
  const name = cleanString(body.name, 40);
  if (!/^[a-z][a-z0-9_]{1,39}$/.test(name) || !ALLOWED_EVENTS.has(name)) return null;
  return {
    name,
    path: cleanString(body.path, MAX_PATH),
    props: sanitizeProps(body.props),
    sid: cleanString(body.sid, MAX_SID),
  };
}

function d1Handle(env) {
  for (const binding of ['DB', 'VTA_DB', 'SITE_DB']) {
    const db = env && env[binding];
    if (db && typeof db.prepare === 'function') return db;
  }
  return null;
}

function eventId() {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let hex = '';
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
  return 'evt_' + hex;
}

export async function handleSiteEvents(request, env) {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  let raw;
  try {
    raw = await request.text();
  } catch {
    return json({ error: 'invalid_event' }, 400);
  }
  if (raw.length > MAX_BODY_CHARS) return json({ error: 'invalid_event' }, 400);

  const event = normalizeEvent(parseBody(raw));
  if (!event) return json({ error: 'invalid_event' }, 400);

  const db = d1Handle(env);
  if (!db) return json({ error: 'events_unavailable' }, 503);

  try {
    await db
      .prepare('INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(eventId(), event.name, event.path, event.props, new Date().toISOString(), event.sid)
      .run();
  } catch {
    return json({ error: 'events_unavailable' }, 503);
  }
  return json({ ok: true }, 202);
}

// Video to Audio (videotoaudio.site) API surface — Pages Functions.
//
// Adapted from the Speech to Text backend (Google OAuth + HMAC session,
// Waffo dual-mode test/prod with owner-only test checkout, subscription
// events, reconcile, capped pro_until, pay/status), with storage in the
// VTA_KV namespace and conversion counting instead of cloud minutes.
// Conversion itself runs locally in the browser (FFmpeg.wasm, zero server
// cost); the server only owns accounts, entitlements and the monthly
// conversion counter that signed-in users are charged against:
//
//   user:<email>                 account + entitlement record
//   usage:<email>:<YYYY-MM>      conversions used that month
//   waffo:setup-test|setup-live  Waffo store setup record per mode
//   waffo:order:<id>             pending/credited checkout orders
//   waffo:dedup:<env>-<eventId>  webhook idempotency markers
//
// Every route answers honestly for the environment it runs in: with no
// Google credentials or no Waffo key bound, the affected paths say so
// (sign_in_ready=false / store_not_ready) instead of pretending to work.

const SITE_ORIGIN = "https://videotoaudio.site";
const PRICING_PATH = "/#/pricing";
const WAFFO_SUCCESS_URL = `${SITE_ORIGIN}/?waffo_success=1#/pricing`;
const WAFFO_WEBHOOK_URL = `${SITE_ORIGIN}/api/waffo/webhook`;

// Pricing contract (2026-12-13): conversion is local and zero-cost, so
// the tiers gate volume and capability, not server spend. Free 5
// conversions/month, single file up to 10 minutes, MP3 128 kbps only,
// one file at a time, no trim. Pro Monthly ($4.99): 200/month, single
// file up to 1 hour, MP3 up to 320 kbps + WAV/FLAC/AAC, batch 5, trim.
// Pro Yearly ($39): unlimited, single file up to 3 hours, batch 10.
// Signed-in usage is counted server-side in KV; guests get the Free
// allowance counted in their browser (clearing site data resets it —
// the same trade-off Video Compressor makes).
const CONVERSION_LIMITS = { free: 5, monthly: 200, yearly: null }; // per month, null = unlimited
const FILE_MAX_MIN = { free: 10, monthly: 60, yearly: 180 }; // single file, minutes
const BATCH_MAX = { free: 1, monthly: 5, yearly: 10 }; // files per run
const FORMATS = { free: ["mp3"], monthly: ["mp3", "wav", "flac", "aac"], yearly: ["mp3", "wav", "flac", "aac"] };
const MAX_BITRATE_KBPS = { free: 128, monthly: 320, yearly: 320 }; // MP3/AAC ceiling
const TRIM_ALLOWED = { free: false, monthly: true, yearly: true };

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...extraHeaders },
  });
}

function wantsBrowser(request) {
  return (request.headers.get("accept") ?? "").includes("text/html");
}

// --- Rate limiting (in-memory; one isolate serves many requests) ----------
const hitWindows = new Map();
function rateLimited(key, limit, windowMs) {
  const now = Date.now();
  const entry = hitWindows.get(key);
  if (!entry || now - entry.start > windowMs) {
    hitWindows.set(key, { start: now, count: 1 });
    return false;
  }
  entry.count += 1;
  return entry.count > limit;
}

function clientIp(request) {
  return request.headers.get("cf-connecting-ip") ?? "unknown";
}

// --- KV storage -------------------------------------------------------------
const kvBound = (env) => Boolean(env.VTA_KV);
const userKey = (email) => `user:${email.toLowerCase()}`;
const monthOf = () => new Date().toISOString().slice(0, 7);
const usageKey = (email) => `usage:${email.toLowerCase()}:${monthOf()}`;

async function kvJson(env, key) {
  if (!kvBound(env)) return null;
  const raw = await env.VTA_KV.get(key);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}
async function kvPut(env, key, value) {
  await env.VTA_KV.put(key, JSON.stringify(value));
}
function kvNotBound() {
  return json({ error: "kv_not_bound", hint: "Bind the VTA_KV namespace (wrangler.toml kv_namespaces id) first." }, 503);
}

// --- Auth -------------------------------------------------------------------
// Google OAuth + HMAC session cookie. plan/pro_until/pro_source on the user
// record are the entitlement fields the Waffo webhook sets.
const SESSION_COOKIE = "vta_session";
const HINT_COOKIE = "shipsite_session_hint";
const STATE_COOKIE = "vta_oauth_state";

export function googleConnected(env) {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.SESSION_SECRET);
}

const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64urlJson = (obj) => b64url(new TextEncoder().encode(JSON.stringify(obj)));
function unb64url(str) {
  const pad = str.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (str.length % 4)) % 4);
  return Uint8Array.from(atob(pad), (c) => c.charCodeAt(0));
}
async function hmac(env, data) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.SESSION_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data)));
}
async function makeSession(env, email) {
  const payload = b64urlJson({ email, exp: Date.now() + 30 * 24 * 3600 * 1000 });
  return `${payload}.${await hmac(env, payload)}`;
}
async function readSession(request, env) {
  if (!env.SESSION_SECRET) return null;
  const cookie = request.headers.get("cookie") ?? "";
  let token = null;
  for (const part of cookie.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === SESSION_COOKIE) token = decodeURIComponent(v.join("="));
  }
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if ((await hmac(env, payload)) !== sig) return null;
  try {
    const data = JSON.parse(new TextDecoder().decode(unb64url(payload)));
    if (!data.email || data.exp < Date.now()) return null;
    return data;
  } catch { return null; }
}
function sessionCookies(token) {
  return [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${30 * 24 * 3600}`,
    `${HINT_COOKIE}=1; Path=/; Secure; SameSite=Lax; Max-Age=${30 * 24 * 3600}`,
  ];
}
function clearCookies() {
  return [
    `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`,
    `${HINT_COOKIE}=; Path=/; Secure; SameSite=Lax; Max-Age=0`,
  ];
}
function safeReturnTo(value) {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? value : "/";
}

function planOf(user, env) {
  if (user?.plan !== "pro") return "free";
  // A Pro granted by a Waffo TEST payment (pro_source/pro_environment=test)
  // must not carry into production: once WAFFO_ENVIRONMENT=prod it reads as
  // free again until a real payment credits it. The record itself is left
  // untouched so test history stays auditable.
  const testGranted = user.pro_source === "test" || user.pro_environment === "test";
  if (testGranted && env && String(env.WAFFO_ENVIRONMENT || "test").trim().toLowerCase() === "prod") return "free";
  if (!user.pro_until || user.pro_until > Date.now()) return "pro";
  return "free";
}

// Entitlement tier: "free" | "monthly" | "yearly". The billing period is
// written on the user record by the Waffo webhook / reconcile
// (waffo_plan + billing_period); a legacy Pro record without a period
// reads as monthly (the smaller allowance), never yearly.
function tierOf(user, env) {
  if (planOf(user, env) !== "pro") return "free";
  return (user.waffo_plan === "yearly" || user.billing_period === "yearly") ? "yearly" : "monthly";
}

function entitlementsOf(tier) {
  return {
    conversions_limit: tier in CONVERSION_LIMITS ? CONVERSION_LIMITS[tier] : CONVERSION_LIMITS.free, // null = unlimited
    file_max_minutes: FILE_MAX_MIN[tier] ?? FILE_MAX_MIN.free,
    batch_max: BATCH_MAX[tier] ?? BATCH_MAX.free,
    formats: FORMATS[tier] ?? FORMATS.free,
    max_bitrate_kbps: MAX_BITRATE_KBPS[tier] ?? MAX_BITRATE_KBPS.free,
    trim_allowed: TRIM_ALLOWED[tier] ?? TRIM_ALLOWED.free,
  };
}

async function usageOf(env, email, tier) {
  const rec = await kvJson(env, usageKey(email));
  const used = rec?.conversions_used ?? 0;
  const ent = entitlementsOf(tier);
  return {
    conversions_used: used,
    conversions_limit: ent.conversions_limit,
    conversions_remaining: ent.conversions_limit == null ? null : Math.max(0, ent.conversions_limit - used),
    file_max_minutes: ent.file_max_minutes,
    batch_max: ent.batch_max,
    formats: ent.formats,
    max_bitrate_kbps: ent.max_bitrate_kbps,
    trim_allowed: ent.trim_allowed,
    tier,
    month: monthOf(),
  };
}

async function loadUser(env, email) {
  return (await kvJson(env, userKey(email))) ?? { email: email.toLowerCase(), plan: "free" };
}

async function authMe(request, env) {
  const session = await readSession(request, env);
  if (!session) return json({ signedIn: false, error: "no_session" }, 401);
  const user = await loadUser(env, session.email);
  const plan = planOf(user, env);
  const tier = tierOf(user, env);
  const usage = await usageOf(env, user.email, tier);
  const proUntil = plan === "pro" ? (user.pro_until ?? null) : null;
  return json({
    signedIn: true,
    user: { email: user.email, name: user.name ?? null, picture: user.picture ?? null },
    // Flat mirrors of the entitlement fields so the account panel (and any
    // other client) can read them without digging into user/usage.
    email: user.email,
    name: user.name ?? null,
    picture: user.picture ?? null,
    plan,
    tier,
    billing_period: plan === "pro" ? tier : null,
    pro_until: proUntil,
    pro_until_iso: proUntil ? new Date(proUntil).toISOString() : null,
    waffo_plan: plan === "pro" ? tier : null,
    subscription: plan === "pro",
    conversions_used: usage.conversions_used,
    conversions_limit: usage.conversions_limit, // null = unlimited (yearly)
    conversions_remaining: usage.conversions_remaining,
    file_max_minutes: usage.file_max_minutes,
    batch_max: usage.batch_max,
    formats: usage.formats,
    max_bitrate_kbps: usage.max_bitrate_kbps,
    trim_allowed: usage.trim_allowed,
    usage,
  });
}

async function logout(request) {
  const headers = new Headers();
  for (const c of clearCookies()) headers.append("set-cookie", c);
  if (wantsBrowser(request) && request.headers.get("x-requested-with") !== "fetch") {
    headers.set("location", new URL("/", request.url).toString());
    return new Response(null, { status: 303, headers });
  }
  headers.set("content-type", "application/json; charset=utf-8");
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
}

async function googleStart(request, env, url) {
  if (!googleConnected(env)) {
    if (wantsBrowser(request)) return Response.redirect(new URL("/?sign_in=google_auth_not_configured", request.url).toString(), 302);
    return json({ error: "google_auth_not_configured", sign_in_ready: false }, 409);
  }
  const state = crypto.randomUUID();
  const returnTo = safeReturnTo(url.searchParams.get("returnTo") || "/");
  const google = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  google.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
  google.searchParams.set("redirect_uri", `${url.origin}/api/auth/google/callback`);
  google.searchParams.set("response_type", "code");
  google.searchParams.set("scope", "openid email profile");
  google.searchParams.set("state", state);
  const headers = new Headers({ location: google.toString() });
  headers.append("set-cookie", `${STATE_COOKIE}=${encodeURIComponent(b64urlJson({ state, returnTo }))}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`);
  return new Response(null, { status: 302, headers });
}

async function googleCallback(request, env, url) {
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookie = request.headers.get("cookie") ?? "";
  let expected = null, returnTo = "/";
  for (const part of cookie.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === STATE_COOKIE) {
      try { const d = JSON.parse(new TextDecoder().decode(unb64url(decodeURIComponent(v.join("="))))); expected = d.state; returnTo = d.returnTo || "/"; } catch { /* invalid */ }
    }
  }
  if (!code || !state || state !== expected) return json({ error: "oauth_state_invalid" }, 400);
  if (!googleConnected(env)) return json({ error: "google_auth_not_configured", sign_in_ready: false }, 400);
  if (!kvBound(env)) return kvNotBound();
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: `${url.origin}/api/auth/google/callback`,
      grant_type: "authorization_code",
    }),
  });
  if (!tokenRes.ok) return json({ error: "google_token_exchange_failed" }, 502);
  const tokens = await tokenRes.json();
  const infoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { authorization: `Bearer ${tokens.access_token}` },
  });
  if (!infoRes.ok) return json({ error: "google_userinfo_failed" }, 502);
  const info = await infoRes.json();
  if (!info.email || info.email_verified === false) return json({ error: "google_email_unverified" }, 403);
  const existing = await kvJson(env, userKey(info.email));
  // Spread the existing record so entitlement fields (plan, pro_until,
  // pro_source, pro_environment, waffo_*) survive re-login untouched.
  const user = {
    ...(existing ?? {}),
    email: info.email.toLowerCase(),
    name: info.name ?? null,
    picture: info.picture ?? null,
    plan: existing?.plan ?? "free",
    pro_until: existing?.pro_until ?? null,
    created_at: existing?.created_at ?? new Date().toISOString(),
    last_login_at: new Date().toISOString(),
  };
  await kvPut(env, userKey(user.email), user);
  const headers = new Headers({ location: new URL(safeReturnTo(returnTo), url.origin).toString() });
  for (const c of sessionCookies(await makeSession(env, user.email))) headers.append("set-cookie", c);
  headers.append("set-cookie", `${STATE_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
  return new Response(null, { status: 302, headers });
}

// --- Usage ------------------------------------------------------------------
async function usageGet(request, env) {
  if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "method_not_allowed" }, 405);
  const session = await readSession(request, env);
  if (!session) return json({ error: "auth_required" }, 401);
  const user = await loadUser(env, session.email);
  const plan = planOf(user, env);
  const tier = tierOf(user, env);
  const usage = await usageOf(env, session.email, tier);
  return json({ ok: true, plan, tier, usage, ...usage });
}

// --- Conversion counting ----------------------------------------------------
// POST /api/usage/consume { files, max_duration_sec?, format?, bitrate_kbps?,
// trim? } — signed-in only. Validates the declared run against the tier
// entitlements (batch size, single-file duration, format, bitrate, trim)
// and charges the monthly counter before the browser starts converting;
// POST /api/usage/refund { files } gives the charge back when a run fails
// or is cancelled, so users are only counted for conversions that finish.
// Guests never reach here: their Free allowance is counted in the browser.
function parseRun(body) {
  const files = Number(body?.files ?? 1);
  if (!Number.isInteger(files) || files < 1 || files > 50) return null;
  const maxDurationSec = body?.max_duration_sec == null ? null : Number(body.max_duration_sec);
  if (maxDurationSec != null && (!Number.isFinite(maxDurationSec) || maxDurationSec <= 0)) return null;
  const format = String(body?.format || "mp3").toLowerCase();
  const bitrate = body?.bitrate_kbps == null ? null : Number(body.bitrate_kbps);
  return { files, maxDurationSec, format, bitrate, trim: Boolean(body?.trim) };
}

function runViolation(tier, run, usage) {
  const ent = entitlementsOf(tier);
  const upgrade = tier === "free"
    ? "Upgrade to Pro: Monthly ($4.99/month) includes 200 conversions a month, single files up to 1 hour, MP3 up to 320 kbps plus WAV/FLAC/AAC, batch 5 and trimming; Yearly ($39/year) is unlimited with single files up to 3 hours and batch 10."
    : "Pro Yearly ($39/year) is unlimited, with single files up to 3 hours and batch 10.";
  if (run.files > ent.batch_max) {
    return { status: 403, body: { error: "batch_too_large", tier, batch_max: ent.batch_max, hint: `Your plan converts up to ${ent.batch_max} file${ent.batch_max === 1 ? "" : "s"} at a time. ${upgrade}` } };
  }
  if (run.maxDurationSec != null && run.maxDurationSec > ent.file_max_minutes * 60) {
    return { status: 403, body: { error: "duration_too_long", tier, max_duration_sec: ent.file_max_minutes * 60, hint: `Your plan covers single files up to ${ent.file_max_minutes >= 60 ? `${ent.file_max_minutes / 60} hour${ent.file_max_minutes === 60 ? "" : "s"}` : `${ent.file_max_minutes} minutes`}. ${upgrade}` } };
  }
  if (!ent.formats.includes(run.format)) {
    return { status: 403, body: { error: "format_not_in_plan", tier, formats: ent.formats, hint: `The Free plan exports MP3 only. ${upgrade}` } };
  }
  if (run.bitrate != null && run.bitrate > ent.max_bitrate_kbps) {
    return { status: 403, body: { error: "bitrate_not_in_plan", tier, max_bitrate_kbps: ent.max_bitrate_kbps, hint: `The Free plan exports MP3 at 128 kbps. ${upgrade}` } };
  }
  if (run.trim && !ent.trim_allowed) {
    return { status: 403, body: { error: "trim_not_in_plan", tier, hint: `Trimming is a Pro feature. ${upgrade}` } };
  }
  if (usage.conversions_limit != null && usage.conversions_used + run.files > usage.conversions_limit) {
    return { status: 402, body: { error: "conversion_limit_reached", tier, usage, files_required: run.files, hint: tier === "free" ? `The Free plan includes 5 conversions a month. ${upgrade}` : `Pro Monthly includes 200 conversions a month; the allowance resets next month. ${upgrade}` } };
  }
  return null;
}

async function usageConsume(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const session = await readSession(request, env);
  if (!session) return json({ error: "auth_required", sign_in: "/api/auth/google/start" }, 401);
  if (!kvBound(env)) return kvNotBound();
  if (rateLimited(`consume:${session.email.toLowerCase()}`, 600, 60 * 60 * 1000)) {
    return json({ error: "rate_limited" }, 429);
  }
  let body = {}; try { body = await request.json(); } catch { /* defaults */ }
  const run = parseRun(body);
  if (!run) return json({ error: "invalid_run", hint: "Send { files, max_duration_sec, format, bitrate_kbps, trim }." }, 400);
  const user = await loadUser(env, session.email);
  const plan = planOf(user, env);
  const tier = tierOf(user, env);
  const usage = await usageOf(env, session.email, tier);
  const violation = runViolation(tier, run, usage);
  if (violation) return json({ ...violation.body, plan }, violation.status);
  const nextUsed = usage.conversions_used + run.files;
  await kvPut(env, usageKey(session.email), {
    conversions_used: nextUsed,
    month: usage.month,
    updated_at: new Date().toISOString(),
  });
  return json({
    ok: true,
    plan,
    tier,
    charged: run.files,
    usage: {
      ...usage,
      conversions_used: nextUsed,
      conversions_remaining: usage.conversions_limit == null ? null : Math.max(0, usage.conversions_limit - nextUsed),
    },
  });
}

async function usageRefund(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const session = await readSession(request, env);
  if (!session) return json({ error: "auth_required" }, 401);
  if (!kvBound(env)) return kvNotBound();
  let body = {}; try { body = await request.json(); } catch { /* defaults */ }
  const files = Number(body?.files ?? 1);
  if (!Number.isInteger(files) || files < 1 || files > 50) return json({ error: "invalid_run" }, 400);
  const user = await loadUser(env, session.email);
  const tier = tierOf(user, env);
  const usage = await usageOf(env, session.email, tier);
  const nextUsed = Math.max(0, usage.conversions_used - files);
  await kvPut(env, usageKey(session.email), {
    conversions_used: nextUsed,
    month: usage.month,
    updated_at: new Date().toISOString(),
  });
  return json({ ok: true, refunded: files, usage: { ...usage, conversions_used: nextUsed } });
}

// --- Waffo subscription checkout --------------------------------------------
// Sealed until the owner runs /api/waffo/admin-setup (creates Pro
// monthly/yearly subscription products + webhook in the Waffo store, setup
// record in KV). Dual mode via WAFFO_ENVIRONMENT=test|prod (default test):
//   test: WAFFO_TEST_PRIVATE_KEY (secret) + WAFFO_TEST_STORE_ID (var),
//         setup record waffo:setup-test, test webhook (testMode:true).
//         Test checkout/webhook credit ONLY the owner email, source=test.
//   prod: WAFFO_PRIVATE_KEY (secret) + WAFFO_STORE_ID (var),
//         setup record waffo:setup-live, live webhook.
// WAFFO_MERCHANT_ID is account-wide. Store ID may also come from
// ?storeId=STO_... on the first admin-setup run of that mode.
const WAFFO_OWNER = "yufe99@gmail.com";
function waffoMode(env) {
  const test = String(env.WAFFO_ENVIRONMENT || "test").trim().toLowerCase() !== "prod";
  return {
    test,
    environment: test ? "test" : "prod",
    privateKey: test ? env.WAFFO_TEST_PRIVATE_KEY : env.WAFFO_PRIVATE_KEY,
    privateKeyName: test ? "WAFFO_TEST_PRIVATE_KEY" : "WAFFO_PRIVATE_KEY",
    storeId: test ? env.WAFFO_TEST_STORE_ID : env.WAFFO_STORE_ID,
    storeIdName: test ? "WAFFO_TEST_STORE_ID" : "WAFFO_STORE_ID",
    setupKey: test ? "waffo:setup-test" : "waffo:setup-live",
  };
}
const WAFFO_PRODUCTS = {
  monthly: { name: "Video to Audio Pro — monthly", amount: "4.99", billingPeriod: "monthly", days: 31 },
  yearly: { name: "Video to Audio Pro — yearly", amount: "39.00", billingPeriod: "yearly", days: 366 },
};
// Waffo's currentPeriodEnd is not trustworthy as an entitlement expiry (a
// monthly TEST subscription reported +13 months, 2026-12-13), so cap it:
// monthly at most base+31d, yearly at most base+366d. Renewals extend from
// max(now, old expiry) under the same cap. A test-granted expiry never seeds
// a production credit (and vice versa the caller guards prod records).
function cappedProUntil(planKey, periodEnd, user, creditEnv, extend) {
  const now = Date.now();
  const testGranted = user?.pro_source === "test" || user?.pro_environment === "test";
  const existing = testGranted && creditEnv === "prod" ? 0 : (user?.pro_until || 0);
  const base = extend ? Math.max(now, existing) : now;
  const cap = base + WAFFO_PRODUCTS[planKey].days * 24 * 3600 * 1000;
  const candidate = Number.isFinite(periodEnd) && periodEnd > now ? periodEnd : cap;
  return Math.min(Math.max(candidate, Math.min(existing, cap)), cap);
}
const WAFFO_WEBHOOK_EVENTS = ["order.completed", "subscription.activated", "subscription.payment_succeeded", "subscription.renewed", "subscription.recovered", "subscription.plan_changed", "subscription.canceling", "subscription.canceled", "subscription.past_due", "refund.succeeded"];
const waffoConfigured = (env) => Boolean(env.WAFFO_MERCHANT_ID && String(waffoMode(env).privateKey || "").trim());
async function readWaffoSetup(env) { try { return await kvJson(env, waffoMode(env).setupKey); } catch { return null; } }
async function waffoReady(env) {
  if (!waffoConfigured(env) || !kvBound(env)) return null;
  const setup = await readWaffoSetup(env);
  return setup?.ready && setup.products?.monthly && setup.products?.yearly ? setup : null;
}
function waffoKeyBytes(raw) {
  const s = String(raw || "").replace(/-----BEGIN [^-]+-----/g, "").replace(/-----END [^-]+-----/g, "").replace(/\s+/g, "");
  const bin = atob(s); return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
async function waffoPost(env, path, bodyObj) {
  const bodyStr = JSON.stringify(bodyObj);
  const ts = Math.floor(Date.now() / 1000).toString();
  const hash = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(bodyStr))).replace(/-/g, "+").replace(/_/g, "/");
  const hashB64 = hash + "=".repeat((4 - (hash.length % 4)) % 4);
  const key = await crypto.subtle.importKey("pkcs8", waffoKeyBytes(waffoMode(env).privateKey), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`POST\n${path}\n${ts}\n${hashB64}`));
  const sigB64 = btoa(String.fromCharCode(...new Uint8Array(sig)));
  const res = await fetch(`https://api.waffo.ai${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Merchant-Id": env.WAFFO_MERCHANT_ID, "X-Timestamp": ts, "X-Signature": sigB64 },
    body: bodyStr, signal: AbortSignal.timeout(20000),
  });
  return { status: res.status, data: await res.json().catch(() => null) };
}
const unwrap = (e) => (e && typeof e === "object" ? (e.data && typeof e.data === "object" ? e.data : e) : null);

async function waffoAdminSetup(request, env, url) {
  const session = await readSession(request, env);
  if (!session) return json({ error: "not_signed_in" }, 401);
  if (session.email.toLowerCase() !== WAFFO_OWNER) return json({ error: "forbidden" }, 403);
  if (!kvBound(env)) return kvNotBound();
  const mode = waffoMode(env);
  if (!waffoConfigured(env)) return json({ ok: false, error: "waffo_not_configured", environment: mode.environment, hint: `Set ${mode.privateKeyName} secret (${mode.environment} key) on the Pages project first.` }, 503);
  const existing = (await readWaffoSetup(env)) || {};
  const storeId = url.searchParams.get("storeId") || mode.storeId || existing.store_id || null;
  if (!storeId) return json({ ok: false, error: "store_id_required", environment: mode.environment, hint: `Set ${mode.storeIdName} var, or visit /api/waffo/admin-setup?storeId=STO_xxx signed in as owner.` }, 503);
  const products = { ...(existing.products || {}) };
  const createdNow = [];
  for (const [planKey, plan] of Object.entries(WAFFO_PRODUCTS)) {
    if (products[planKey]) continue;
    const created = await waffoPost(env, "/v1/actions/subscription-product/create-product", {
      storeId, name: mode.test ? `${plan.name} (test)` : plan.name, billingPeriod: plan.billingPeriod,
      prices: { USD: { amount: plan.amount, taxCategory: "saas" } },
      successUrl: WAFFO_SUCCESS_URL,
    });
    const d = unwrap(created.data); const product = (d && (d.product || d)) || {};
    if (created.status >= 300 || !product.id) return json({ ok: false, step: `create_${planKey}`, http_status: created.status, response: created.data }, 502);
    const pub = await waffoPost(env, "/v1/actions/subscription-product/publish-product", { id: product.id });
    if (pub.status >= 300) products[planKey + "_publish_warning"] = pub.status;
    products[planKey] = product.id; createdNow.push(planKey);
  }
  let webhookRegistered = Boolean(existing.webhook_registered && existing.store_id === storeId && existing.webhook_events_v === 2);
  if (!webhookRegistered) {
    const hook = await waffoPost(env, "/v1/actions/store/add-webhook", {
      storeId, channel: "http", url: WAFFO_WEBHOOK_URL,
      events: WAFFO_WEBHOOK_EVENTS, testMode: mode.test,
    });
    if (hook.status >= 300) return json({ ok: false, step: "add_webhook", http_status: hook.status, response: hook.data }, 502);
    webhookRegistered = true;
  }
  const setup = {
    store_id: storeId, products, ready: Boolean(products.monthly && products.yearly),
    webhook_url: WAFFO_WEBHOOK_URL, webhook_registered: webhookRegistered, webhook_events_v: 2, webhook_events: WAFFO_WEBHOOK_EVENTS,
    environment: mode.environment, test_mode: mode.test, at: new Date().toISOString(),
  };
  await kvPut(env, mode.setupKey, setup);
  return json({ ok: true, environment: mode.environment, test_mode: mode.test, created_now: createdNow, setup });
}

async function waffoCheckout(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const session = await readSession(request, env);
  if (!session) return json({ error: "auth_required", sign_in: `/api/auth/google/start?returnTo=${PRICING_PATH}` }, 401);
  let body = {}; try { body = await request.json(); } catch { /* default */ }
  const alias = { pro: "monthly", "pro-annual": "yearly", annual: "yearly" };
  const planKey = alias[body.plan] || body.plan || "monthly";
  if (!WAFFO_PRODUCTS[planKey]) return json({ error: "unknown_plan" }, 400);
  const mode = waffoMode(env);
  if (mode.test && session.email.toLowerCase() !== WAFFO_OWNER) {
    return json({ error: "test_mode_owner_only", environment: "test" }, 403);
  }
  const setup = await waffoReady(env);
  if (!setup) return json({ error: "store_not_ready", environment: mode.environment }, 503);
  const orderId = `ord_${Date.now().toString(36)}_${crypto.randomUUID().slice(0, 8)}`;
  const order = {
    id: orderId, email: session.email.toLowerCase(), plan: planKey,
    amount: WAFFO_PRODUCTS[planKey].amount, status: "pending", created_at: new Date().toISOString(),
    environment: mode.environment, test_mode: mode.test, source: mode.test ? "test" : "waffo",
  };
  await kvPut(env, `waffo:order:${orderId}`, order);
  const sess = await waffoPost(env, "/v1/actions/checkout/create-session", {
    productId: setup.products[planKey], currency: "USD", buyerEmail: order.email,
    orderMerchantExternalId: orderId, metadata: { plan: planKey, email: order.email, environment: mode.environment },
  });
  const d = unwrap(sess.data);
  const checkoutUrl = d && (d.checkoutUrl || (d.session && d.session.checkoutUrl));
  if (sess.status >= 300 || !checkoutUrl) return json({ error: "checkout_failed", http_status: sess.status, response: sess.data }, 502);
  order.waffo_session_id = d.sessionId || null;
  await kvPut(env, `waffo:order:${orderId}`, order);
  return json({ checkout_url: checkoutUrl, order_id: orderId, plan: planKey, environment: mode.environment, test_mode: mode.test });
}

// Waffo platform public keys (from official SDK; test then production).
const WAFFO_WEBHOOK_KEYS = [
  "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAxnmRY6yMMA3lVqmAU6ZGb1sjL/+r/z6E+ZjkXaDAKiqOhk9rpazni0bNsGXwmftTPk9jy2wn+j6JHODD/WH/SCnSfvKkLIjy4Hk7BuCgB174C0ydan7J+KgXLkOwgCAxxB68t2tezldwo74ZpXgnF49opzMvQ9prEwIAWOE+kV9iK6gx/AckSMtHIHpUesoPDkldpmFHlB2qpf1vsFTZ5kD6DmGl+2GIVK01aChy2lk8pLv0yUMu18v44sLkO5M44TkGPJD9qG09wrvVG2wpOTVCn1n5pP8P+HRLcgzbUB3OlZVfdFurn6EZwtyL4ZD9kdkQ4EZE/9inKcp3c1h4xwIDAQAB",
  "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAz+xApdTIb4ua+DgZKQ54iBsD82ybyhGCLRETONW4Jgbb3A8DUM1LqBk6r/CmTOCHqLalTQHNigvP3R5zkDNXiRJz6gA4MJ/+8K0+mnEE2RISQzN+Qu65TNd6svb+INm/kMaftY4uIXr6y6kchtTJdwnQhcKdAL2v7h7IFnkVelQsKxDdb2PqX8xX/qwd01iXvMcpCCaXovUwZsxH2QN5ZKBTseJivbhUeyJCco4fdUyxOMHe2ybCVhyvim2uxAl1nkvL5L8RCWMCAV55LLo09OhmLahz/DYNu13YLVP6dvIT09ZFBYU6Owj1NxdinTynlJCFS9VYwBgmftosSE1UdwIDAQAB",
];
async function verifyWaffoWebhook(raw, header) {
  // Returns "test"/"prod" by which platform key verifies, or null.
  if (!header) return null;
  let t = "", v1 = "";
  for (const pair of header.split(",")) {
    const i = pair.indexOf("="); if (i < 0) continue;
    const k = pair.slice(0, i).trim(), v = pair.slice(i + 1).trim();
    if (k === "t") t = v; else if (k === "v1") v1 = v;
  }
  if (!t || !v1) return null;
  const ts = Number(t);
  if (!Number.isNaN(ts) && Math.abs(Date.now() - ts) > 5 * 60 * 1000) return null;
  let sig; try { sig = waffoKeyBytes(v1); } catch { return null; }
  for (let i = 0; i < WAFFO_WEBHOOK_KEYS.length; i++) {
    try {
      const key = await crypto.subtle.importKey("spki", waffoKeyBytes(WAFFO_WEBHOOK_KEYS[i]), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
      if (await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, sig, new TextEncoder().encode(`${t}.${raw}`))) return i === 0 ? "test" : "prod";
    } catch { /* next key */ }
  }
  return null;
}

async function waffoWebhook(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const raw = await request.text();
  const hookEnv = await verifyWaffoWebhook(raw, request.headers.get("X-Waffo-Signature"));
  if (!hookEnv) return new Response("invalid signature", { status: 401 });
  if (!kvBound(env)) return kvNotBound(); // 503 so Waffo retries once KV is bound
  let evt; try { evt = JSON.parse(raw); } catch { return new Response("bad json", { status: 400 }); }
  const type = evt.eventType || request.headers.get("X-Waffo-Event") || evt.type || "";
  const done = (result, extra = {}) => json({ received: true, result, ...extra });
  if (!["order.completed", "subscription.activated", "subscription.payment_succeeded", "subscription.renewed", "subscription.recovered", "subscription.plan_changed"].includes(type)) return done("ignored_type", { ignored: type });
  const d = (evt.data && typeof evt.data === "object") ? evt.data : {};
  const externalId = d.orderMerchantExternalId || d.merchantExternalId || (d.order && d.order.merchantExternalId) || evt.orderMerchantExternalId || null;
  const eventId = evt.id || d.orderId || externalId;
  if (eventId) {
    const dedupKey = `waffo:dedup:${hookEnv}-${eventId}`;
    if (await kvJson(env, dedupKey).catch(() => null)) return done("duplicate");
    await kvPut(env, dedupKey, { at: new Date().toISOString(), type });
  }
  let order = externalId ? await kvJson(env, `waffo:order:${externalId}`).catch(() => null) : null;
  if (order?.status === "credited" && !["subscription.renewed", "subscription.recovered"].includes(type)) return done("already_credited");
  const meta = d.orderMetadata || d.metadata || {};
  const email = (order?.email || d.buyerEmail || meta.email || "").toLowerCase();
  const planKey = order?.plan || meta.plan || (String(d.amount || d.chargedAmount || "").startsWith("39") ? "yearly" : "monthly");
  if (!email || !WAFFO_PRODUCTS[planKey]) return done("no_buyer_or_plan", { warning: "no_buyer_or_plan" });
  // Test-mode payments credit only the owner, so a test checkout can never
  // hand a real visitor a free Pro. Marked source=test for easy cleanup.
  if (hookEnv === "test" && email !== WAFFO_OWNER) return done("ignored_test_non_owner", { environment: "test" });
  const user = await loadUser(env, email);
  if (!user.created_at) user.created_at = new Date().toISOString();
  if (hookEnv === "test" && user.pro_environment === "prod" && user.plan === "pro") return done("ignored_test_over_prod", { environment: "test" });
  const periodEnd = Date.parse(d.currentPeriodEnd || d.current_period_end || (d.subscription && d.subscription.currentPeriodEnd) || "");
  user.plan = "pro";
  user.pro_until = cappedProUntil(planKey, periodEnd, user, hookEnv, ["subscription.renewed", "subscription.recovered"].includes(type));
  user.waffo_plan = planKey;
  user.billing_period = planKey;
  user.pro_source = hookEnv === "test" ? "test" : "waffo";
  user.pro_environment = hookEnv;
  user.updated_at = new Date().toISOString();
  await kvPut(env, userKey(email), user);
  if (order) {
    order.status = "credited"; order.credited_at = new Date().toISOString();
    await kvPut(env, `waffo:order:${order.id}`, order);
  }
  return done("credited", { plan: planKey, pro_until: user.pro_until, environment: hookEnv, source: user.pro_source });
}

async function waffoReconcile(request, env) {
  const session = await readSession(request, env);
  if (!session) return json({ error: "auth_required" }, 401);
  const email = session.email.toLowerCase();
  const mode = waffoMode(env);
  if (mode.test && email !== WAFFO_OWNER) return json({ error: "test_mode_owner_only" }, 403);
  const setup = await waffoReady(env);
  if (!setup) return json({ ok: false, error: "store_not_ready", environment: mode.environment }, 503);
  const query = `query ($storeId: String!) { subscriptionOrders(storeId: $storeId) { id buyerEmail status billingPeriod currentPeriodStart currentPeriodEnd testMode createdAt subscriptionProduct { id name } } }`;
  const res = await waffoPost(env, "/v1/graphql", { query, variables: { storeId: setup.store_id } });
  const orders = res.data?.data?.subscriptionOrders || res.data?.subscriptionOrders || [];
  if (res.status >= 300 || !Array.isArray(orders)) return json({ ok: false, error: "waffo_query_failed", http_status: res.status, response: res.data }, 502);
  const productIds = new Set([setup.products.monthly, setup.products.yearly]);
  const mine = orders.filter((o) => String(o.buyerEmail || "").toLowerCase() === email && productIds.has(o.subscriptionProduct?.id) && Boolean(o.testMode) === mode.test);
  const paid = mine.filter((o) => !["canceled", "cancelled", "pending", "incomplete", "failed", "expired"].includes(String(o.status || "").toLowerCase()));
  if (!paid.length) return json({ ok: true, upgraded: false, found: mine.length, environment: mode.environment });
  paid.sort((a, b) => Date.parse(b.currentPeriodEnd || b.createdAt || 0) - Date.parse(a.currentPeriodEnd || a.createdAt || 0));
  const best = paid[0];
  const planKey = best.subscriptionProduct?.id === setup.products.yearly || String(best.billingPeriod).toLowerCase().includes("year") ? "yearly" : "monthly";
  const user = await loadUser(env, email);
  if (!user.created_at) user.created_at = new Date().toISOString();
  if (mode.test && user.pro_environment === "prod" && user.plan === "pro") return json({ ok: true, upgraded: false, reason: "prod_record_kept", environment: mode.environment });
  const periodEnd = Date.parse(best.currentPeriodEnd || "");
  user.plan = "pro";
  user.pro_until = cappedProUntil(planKey, periodEnd, user, mode.environment, false);
  user.waffo_plan = planKey; user.billing_period = planKey; user.waffo_subscription_id = best.id;
  user.pro_source = mode.test ? "test" : "waffo"; user.pro_environment = mode.environment;
  user.updated_at = new Date().toISOString();
  await kvPut(env, userKey(email), user);
  return json({ ok: true, upgraded: true, plan: "pro", waffo_plan: planKey, pro_until: user.pro_until, environment: mode.environment, status: best.status });
}

// --- Payments ---------------------------------------------------------------
async function payStatus(env) {
  const mode = waffoMode(env);
  const setup = await waffoReady(env);
  return json({
    keysBound: waffoConfigured(env),
    ready: Boolean(setup),
    environment: mode.environment,
    test_mode: mode.test,
    mode: setup ? (mode.test ? "test" : "live") : "setup",
    provider: "waffo",
    products: setup
      ? Object.entries(WAFFO_PRODUCTS).map(([plan, p]) => ({ plan, name: p.name, amount: p.amount, currency: "USD", billingPeriod: p.billingPeriod }))
      : [],
    limits: {
      free: entitlementsOf("free"),
      monthly: entitlementsOf("monthly"),
      yearly: entitlementsOf("yearly"),
    },
  });
}


// --- Email capture ----------------------------------------------------------
// Optional result-page signup. Stored in the same KV namespace as user
// records under lead:<email>; never required to convert or download.
async function leadCapture(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!kvBound(env)) return kvNotBound();
  if (rateLimited(`lead:${clientIp(request)}`, 10, 60 * 60 * 1000)) {
    return json({ error: "rate_limited" }, 429);
  }
  let body;
  try { body = await request.json(); } catch { return json({ error: "invalid_json" }, 400); }
  if (body && typeof body.hp === "string" && body.hp.trim()) {
    return json({ ok: true }); // honeypot: silently accept bots
  }
  const email = String((body && body.email) || "").trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return json({ error: "invalid_email" }, 400);
  }
  const source = String((body && body.source) || "/").slice(0, 200);
  const key = `lead:${email}`;
  const existing = await kvJson(env, key);
  await kvPut(env, key, {
    email,
    source,
    created_at: (existing && existing.created_at) || new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });
  return json({ ok: true });
}

// --- Router -----------------------------------------------------------------
export async function handleApi(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method;

  if (path === "/api/auth/config") {
    return json({
      sign_in_ready: googleConnected(env),
      google: googleConnected(env) ? { clientId: env.GOOGLE_CLIENT_ID } : null,
      limits: {
        free: entitlementsOf("free"),
        monthly: entitlementsOf("monthly"),
        yearly: entitlementsOf("yearly"),
      },
    });
  }
  if (path === "/api/auth/google/start" || path === "/api/auth/google") return googleStart(request, env, url);
  if (path === "/api/auth/google/callback") return googleCallback(request, env, url);
  if (path === "/api/auth/me") {
    if (method !== "GET" && method !== "HEAD") return json({ error: "method_not_allowed" }, 405);
    return authMe(request, env);
  }
  if (path === "/api/auth/logout") return logout(request);
  if (path === "/api/usage") return usageGet(request, env);
  if (path === "/api/usage/consume") return usageConsume(request, env);
  if (path === "/api/usage/refund") return usageRefund(request, env);
  if (path === "/api/pay/status") return payStatus(env);
  if (path === "/api/lead") return leadCapture(request, env);
  if (path === "/api/waffo/admin-setup") return waffoAdminSetup(request, env, url);
  if (path === "/api/waffo/checkout" || path === "/api/pay/checkout") return waffoCheckout(request, env);
  if (path === "/api/waffo/webhook") return waffoWebhook(request, env);
  if (path === "/api/pay/reconcile" || path === "/api/waffo/reconcile") return waffoReconcile(request, env);
  return json({ error: "not_found" }, 404);
}

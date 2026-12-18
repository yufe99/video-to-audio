/* Video to Audio — account area + Pro checkout buttons (shared by the
   single-page site; header account area + pricing cards).
   Backend contract (Pages Functions):
     GET  /api/auth/config   -> { sign_in_ready: boolean, limits }
     GET  /api/auth/me       -> { signedIn, user: { email, name, picture }, email, plan: "free"|"pro",
                                  tier: "free"|"monthly"|"yearly", billing_period, pro_until,
                                  conversions_used, conversions_limit (null = unlimited),
                                  conversions_remaining, file_max_minutes, batch_max,
                                  formats, max_bitrate_kbps, trim_allowed,
                                  usage: { conversions_used, conversions_limit, ... } }
                                  (Free 5/month, Monthly 200, Yearly unlimited)
     POST /api/auth/logout   -> ends the session
     GET  /api/pay/status    -> { ready: boolean, test_mode: boolean }
     POST /api/waffo/checkout { plan: "monthly"|"yearly" } -> { checkout_url }
     GET  /api/pay/reconcile -> called once when returning with ?waffo_success=1
   Pro is live (Free 5/month, Monthly $4.99, Yearly $39). Buttons ship
   with the purchase price as their initial label and stay disabled
   until /api/pay/status confirms checkout is ready; if sign-in or
   payments are ever unavailable they degrade to a neutral
   "unavailable" label instead of an expired pre-launch one.
   The converter (assets/app.js) reads window.VTAAccount.getState() and
   listens for "vta:account" events to gate formats/batch/duration. */
(function () {
  "use strict";

  var state = {
    status: "loading",        // loading | signed-out | signed-in
    signInReady: false,
    user: null,
    plan: "free",
    tier: "free",             // free | monthly | yearly (billing period)
    proUntil: null,
    usage: null,              // { used, limit } conversions this month, limit null = unlimited
    fileMaxMinutes: 10,       // single-file cap for the current tier
    batchMax: 1,              // files per run for the current tier
    formats: ["mp3"],         // output formats for the current tier
    maxBitrate: 128,          // MP3/AAC ceiling kbps for the current tier
    trimAllowed: false,
    panelOpen: false,
    payReady: false,
    payTest: false,
    billing: "monthly"
  };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function fmtNum(n) {
    n = Number(n) || 0;
    return (Math.round(n * 10) / 10).toLocaleString("en-US");
  }
  function conversionLimit() {
    if (state.usage && state.usage.limit !== undefined) return state.usage.limit;
    return state.tier === "yearly" ? null : state.tier === "monthly" ? 200 : 5;
  }
  function planLabel() {
    if (state.plan !== "pro") return "Free";
    return state.tier === "yearly" ? "Pro Yearly" : "Pro Monthly";
  }
  function publish() {
    try {
      document.dispatchEvent(new CustomEvent("vta:account", { detail: state }));
    } catch (e) { /* older browsers: the converter also polls getState() */ }
  }

  /* ---------- styles (injected once; uses each page's CSS variables) ---------- */
  function injectStyles() {
    if ($("vta-account-style")) return;
    var css =
      "#account-area{position:relative;display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap}" +
      ".vta-signin{display:inline-flex;align-items:center;min-height:2.75rem;padding:0 16px;border:1px solid var(--primary,#0b5fff);border-radius:5px;background:var(--primary,#0b5fff);color:#fff;font-weight:700;font-size:.92rem;text-decoration:none;cursor:pointer;font-family:inherit;white-space:nowrap}" +
      ".vta-signin:disabled{opacity:.55;cursor:not-allowed}" +
      ".vta-user{display:inline-flex;align-items:center;gap:8px;min-height:2.75rem;padding:4px 10px 4px 4px;border:1px solid transparent;border-radius:99px;background:none;color:var(--ink,#101828);font-family:inherit;cursor:pointer}" +
      ".vta-user:hover{border-color:var(--line,#d7dde5);background:var(--surface,#fff)}" +
      ".vta-user:focus-visible{outline:2px solid var(--primary,#0b5fff);outline-offset:2px}" +
      ".vta-avatar{flex:none;width:32px;height:32px;border-radius:50%;overflow:hidden;display:inline-grid;place-items:center;background:var(--primary,#0b5fff);color:#fff;font-weight:700;font-size:.85rem}" +
      ".vta-avatar img{width:100%;height:100%;object-fit:cover;display:block}" +
      ".vta-avatar.lg{width:44px;height:44px;font-size:1.05rem}" +
      ".vta-name{font-weight:700;font-size:.92rem;max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
      ".vta-badge{font-size:.72rem;font-weight:800;letter-spacing:.04em;text-transform:uppercase;border:1.5px solid var(--primary,#0b5fff);color:var(--primary,#0b5fff);border-radius:99px;padding:2px 9px;white-space:nowrap}" +
      ".vta-usage{font-size:.85rem;color:var(--muted,#526071);font-variant-numeric:tabular-nums;white-space:nowrap}" +
      ".vta-chev{flex:none;width:14px;height:14px;color:var(--muted,#526071);transition:transform .15s}" +
      ".vta-user[aria-expanded='true'] .vta-chev{transform:rotate(180deg)}" +
      ".vta-panel{position:absolute;top:calc(100% + 10px);right:0;z-index:80;width:min(340px,calc(100vw - 24px));background:var(--surface,#fff);border:1px solid var(--line,#d7dde5);border-radius:12px;box-shadow:0 16px 40px rgba(0,0,0,.16);padding:18px;color:var(--ink,#101828);text-align:left}" +
      ".vta-panel[hidden]{display:none}" +
      ".vta-panel-head{display:flex;align-items:center;gap:12px;margin-bottom:14px}" +
      ".vta-panel-name{font-weight:800;font-size:1rem;line-height:1.3;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
      ".vta-panel-email{font-size:.86rem;color:var(--muted,#526071);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
      ".vta-rows{border-top:1px solid var(--line,#d7dde5)}" +
      ".vta-row{display:flex;justify-content:space-between;align-items:baseline;gap:16px;padding:9px 0;border-bottom:1px solid var(--line,#d7dde5);font-size:.92rem}" +
      ".vta-row dt{color:var(--muted,#526071);flex:none}" +
      ".vta-row dd{margin:0;font-weight:700;text-align:right;font-variant-numeric:tabular-nums}" +
      ".vta-row dd small{display:block;font-weight:500;color:var(--muted,#526071);font-size:.8rem}" +
      ".vta-bar{height:8px;border-radius:99px;background:var(--line,#d7dde5);overflow:hidden;margin:4px 0 2px}" +
      ".vta-bar i{display:block;height:100%;background:var(--primary,#0b5fff);border-radius:99px}" +
      ".vta-panel-actions{display:grid;gap:8px;margin-top:14px}" +
      ".vta-panel-btn{display:flex;align-items:center;justify-content:center;min-height:2.75rem;padding:0 14px;border-radius:6px;border:1px solid var(--primary,#0b5fff);background:var(--primary,#0b5fff);color:#fff;font-family:inherit;font-weight:700;font-size:.92rem;cursor:pointer;text-decoration:none}" +
      ".vta-panel-btn.secondary{background:none;color:var(--primary,#0b5fff)}" +
      ".vta-panel-btn:disabled{opacity:.55;cursor:not-allowed}" +
      ".vta-signout{background:none;border:1px solid var(--line,#d7dde5);border-radius:6px;color:var(--ink,#101828);font-family:inherit;font-weight:600;font-size:.9rem;min-height:2.75rem;cursor:pointer;width:100%}" +
      ".pay-notice{display:none;margin-top:12px;font-size:.92rem;line-height:1.55;color:var(--primary,#0b5fff)}" +
      ".pay-notice.show{display:block}" +
      "@media (max-width:640px){.vta-name{display:none}.vta-usage{display:none}" +
      ".vta-panel{position:fixed;top:64px;left:12px;right:12px;width:auto;max-height:calc(100vh - 80px);overflow:auto}}";
    var el = document.createElement("style");
    el.id = "vta-account-style";
    el.textContent = css;
    document.head.appendChild(el);
  }

  /* ---------- account area + entitlement panel ---------- */
  function avatarHtml(cls) {
    var name = (state.user && (state.user.name || (state.user.email || "").split("@")[0])) || "Account";
    if (state.user && state.user.picture && /^https:\/\//.test(state.user.picture)) {
      return '<span class="vta-avatar' + (cls || "") + '"><img src="' + esc(state.user.picture) +
        '" alt="" referrerpolicy="no-referrer" /></span>';
    }
    return '<span class="vta-avatar' + (cls || "") + '" aria-hidden="true">' +
      esc(name.charAt(0).toUpperCase()) + "</span>";
  }
  function fmtDate(ts) {
    var d = new Date(ts);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
  }
  function fmtFileMax(min) {
    min = Number(min) || 10;
    if (min >= 60) {
      var h = min / 60;
      return (Math.round(h * 10) / 10) + (h === 1 ? " hour" : " hours");
    }
    return min + " minutes";
  }
  function panelHtml() {
    var name = state.user.name || (state.user.email || "").split("@")[0] || "Account";
    var used = state.usage ? state.usage.used : 0;
    var limit = conversionLimit();
    var remaining = limit == null ? null : Math.max(0, limit - used);
    var pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
    var isPro = state.plan === "pro";
    var untilRow = "";
    if (isPro && state.proUntil) {
      var days = Math.ceil((state.proUntil - Date.now()) / 86400000);
      untilRow = '<div class="vta-row"><dt>Pro until</dt><dd>' + esc(fmtDate(state.proUntil)) +
        "<small>" + (days > 0 ? days + (days === 1 ? " day" : " days") + " left" : "expires today") +
        "</small></dd></div>";
    } else if (isPro) {
      untilRow = '<div class="vta-row"><dt>Pro until</dt><dd>Active</dd></div>';
    }
    var actions = "";
    if (!state.payReady) {
      actions = '<button type="button" class="vta-panel-btn" disabled>Payments unavailable — try again soon</button>';
    } else if (isPro) {
      var period = state.tier === "yearly" ? "yearly" : "monthly";
      actions =
        '<button type="button" class="vta-panel-btn" data-panel-checkout="' + period + '">' +
          (state.payTest ? "Test renew — " : "Renew Pro — ") + priceLabel(period) + "</button>" +
        (period === "monthly"
          ? '<button type="button" class="vta-panel-btn secondary" data-panel-checkout="yearly">' +
            (state.payTest ? "Test switch to yearly — " : "Switch to yearly — ") + priceLabel("yearly") + "</button>"
          : "");
    } else {
      actions =
        '<button type="button" class="vta-panel-btn" data-panel-checkout="yearly">' +
          (state.payTest ? "Test checkout — " : "Upgrade to Pro — ") + priceLabel("yearly") + " (best value)</button>" +
        '<button type="button" class="vta-panel-btn secondary" data-panel-checkout="monthly">' +
          (state.payTest ? "Test checkout — " : "Upgrade to Pro — ") + priceLabel("monthly") + "</button>";
    }
    return '<div class="vta-panel" id="vtaPanel" role="dialog" aria-label="Your account and plan"' +
      (state.panelOpen ? "" : " hidden") + ">" +
      '<div class="vta-panel-head">' + avatarHtml(" lg") +
        '<div style="min-width:0"><div class="vta-panel-name">' + esc(name) + "</div>" +
        '<div class="vta-panel-email">' + esc(state.user.email || "") + "</div></div>" +
        '<span class="vta-badge" style="margin-left:auto">' + planLabel() + "</span></div>" +
      '<dl class="vta-rows" style="margin:0">' +
        '<div class="vta-row"><dt>Current plan</dt><dd>' + planLabel() + "</dd></div>" +
        untilRow +
        '<div class="vta-row"><dt>Conversions</dt><dd>' + fmtNum(used) + " / " +
          (limit == null ? "Unlimited" : fmtNum(limit)) +
          "<small>" + (limit == null ? "unlimited conversions" : fmtNum(remaining) + " left this month") + "</small></dd></div>" +
        (limit == null ? "" : '<div class="vta-bar" aria-hidden="true"><i style="width:' + pct + '%"></i></div>') +
        '<div class="vta-row"><dt>Single file</dt><dd>Up to ' + fmtFileMax(state.fileMaxMinutes) + "</dd></div>" +
        '<div class="vta-row"><dt>Batch</dt><dd>' + fmtNum(state.batchMax) + (state.batchMax === 1 ? " file" : " files") + " at a time</dd></div>" +
        '<div class="vta-row"><dt>Formats</dt><dd>' + esc(state.formats.map(function (f) { return f.toUpperCase(); }).join(", ")) +
          "<small>MP3/AAC up to " + fmtNum(state.maxBitrate) + " kbps" + (state.trimAllowed ? " · trimming included" : "") + "</small></dd></div>" +
      "</dl>" +
      '<div class="vta-panel-actions">' + actions +
        '<button type="button" class="vta-signout" id="vtaSignOut" data-shipsite-sign-out="true">Sign out</button>' +
      "</div></div>";
  }
  function setPanel(open) {
    state.panelOpen = !!open;
    var panel = $("vtaPanel"), btn = $("vtaAccountBtn");
    if (panel) panel.hidden = !state.panelOpen;
    if (btn) btn.setAttribute("aria-expanded", state.panelOpen ? "true" : "false");
  }
  function renderAccount() {
    var area = $("account-area");
    if (!area) return;
    if (state.status === "signed-in" && state.user) {
      var name = state.user.name || (state.user.email || "").split("@")[0] || "Account";
      var used = state.usage ? state.usage.used : 0;
      area.innerHTML =
        '<button type="button" class="vta-user" id="vtaAccountBtn" data-shipsite-account="signed-in" ' +
          'aria-haspopup="dialog" aria-expanded="' + (state.panelOpen ? "true" : "false") +
          '" aria-label="Account: ' + esc(name) + ", " + planLabel() + '">' + avatarHtml("") +
        '<span class="vta-name">' + esc(name) + "</span>" +
        '<span class="vta-badge">' + planLabel() + "</span>" +
        '<span class="vta-usage" title="Conversions used this month">' +
          fmtNum(used) + "/" + (conversionLimit() == null ? "∞" : fmtNum(conversionLimit())) + " conversions</span>" +
        '<svg class="vta-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" ' +
          'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>' +
        panelHtml();
      var toggle = $("vtaAccountBtn");
      if (toggle) toggle.addEventListener("click", function (e) {
        e.stopPropagation();
        setPanel(!state.panelOpen);
      });
      var panel = $("vtaPanel");
      if (panel) panel.addEventListener("click", function (e) { e.stopPropagation(); });
      Array.prototype.forEach.call(area.querySelectorAll("[data-panel-checkout]"), function (b) {
        b.addEventListener("click", function () { checkout(b.getAttribute("data-panel-checkout")); });
      });
      var btn = $("vtaSignOut");
      if (btn) btn.addEventListener("click", signOut);
    } else if (state.signInReady) {
      var here = window.location.pathname + window.location.search;
      area.innerHTML =
        '<a class="vta-signin" data-shipsite-google-login="true" href="/api/auth/google/start?returnTo=' +
        encodeURIComponent(here) + '">Sign in</a>';
    } else {
      area.innerHTML =
        '<button type="button" class="vta-signin" data-shipsite-google-login="true" disabled>' +
        (state.status === "loading" ? "Sign in" : "Sign-in unavailable") + "</button>";
    }
  }

  function signOut() {
    fetch("/api/auth/logout", {
      method: "POST",
      credentials: "same-origin",
      headers: { "x-requested-with": "fetch" }
    }).catch(function () { /* session cookie is cleared server-side either way */ })
      .then(function () {
        state.status = "signed-out";
        state.user = null;
        state.plan = "free";
        state.tier = "free";
        state.proUntil = null;
        state.usage = null;
        state.fileMaxMinutes = 10;
        state.batchMax = 1;
        state.formats = ["mp3"];
        state.maxBitrate = 128;
        state.trimAllowed = false;
        state.panelOpen = false;
        renderAccount();
        renderProButton();
        publish();
      });
  }

  /* ---------- Pro checkout button ---------- */
  function priceLabel(plan) {
    return plan === "yearly" ? "$39/year" : "$4.99/month";
  }
  function checkoutButtons() {
    var btns = Array.prototype.slice.call(document.querySelectorAll("[data-checkout-plan]"));
    var legacy = $("proCheckoutBtn");
    if (legacy && btns.indexOf(legacy) === -1) btns.push(legacy);
    return btns;
  }
  function renderProButton() {
    checkoutButtons().forEach(function (btn) {
      var plan = btn.getAttribute("data-checkout-plan") || state.billing;
      if (state.status === "signed-in" && state.plan === "pro") {
        btn.disabled = true;
        btn.textContent = "Current plan: " + planLabel();
        return;
      }
      if (!state.payReady) {
        // Initial / not-yet-confirmed state: keep the live purchase
        // price as the label, disabled until pay status confirms.
        btn.disabled = true;
        btn.textContent = "Upgrade to Pro — " + priceLabel(plan) + (plan === "yearly" ? " (best value)" : "");
        return;
      }
      btn.disabled = false;
      btn.textContent = state.payTest
        ? "Test checkout — " + priceLabel(plan) + (plan === "yearly" ? " (best value)" : "")
        : "Upgrade to Pro — " + priceLabel(plan) + (plan === "yearly" ? " (best value)" : "");
    });
  }
  function payNotice(msg) {
    var els = document.querySelectorAll(".pay-notice");
    for (var i = 0; i < els.length; i++) {
      els[i].textContent = msg || "";
      els[i].classList.toggle("show", !!msg);
    }
  }
  function checkout(plan) {
    plan = plan === "yearly" ? "yearly" : "monthly";
    state.billing = plan;
    if (state.status === "signed-out") {
      if (state.signInReady) {
        window.location.href = "/api/auth/google/start?returnTo=/%23/pricing";
      } else {
        payNotice("Payments are temporarily unavailable — please try again soon.");
      }
      return;
    }
    checkoutButtons().forEach(function (b) { b.disabled = true; });
    payNotice("");
    fetch("/api/waffo/checkout", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ plan: plan })
    }).then(function (r) {
      if (r.status === 401) {
        window.location.href = "/api/auth/google/start?returnTo=/%23/pricing";
        return null;
      }
      return r.json().catch(function () { return {}; });
    }).then(function (d) {
      if (!d) return;
      if (d.checkout_url) { window.location.href = d.checkout_url; return; }
      payNotice("Payments are temporarily unavailable — please try again soon.");
      renderProButton();
    }).catch(function () {
      payNotice("Payments are temporarily unavailable — please try again soon.");
      renderProButton();
    });
  }

  /* ---------- data ---------- */
  function readUsage(data) {
    var u = data.usage && typeof data.usage === "object" ? data.usage : null;
    var used = u ? (u.conversions_used != null ? u.conversions_used : u.used) : null;
    var limit = u && "conversions_limit" in u ? u.conversions_limit : (u ? u.limit : undefined);
    if (used == null && data.conversions_used != null) used = data.conversions_used;
    if (limit === undefined && "conversions_limit" in data) limit = data.conversions_limit;
    if (used == null && limit === undefined) return null;
    return { used: Number(used) || 0, limit: limit == null ? null : Number(limit) };
  }
  function applyMe(data) {
    var outer = data && typeof data === "object" ? data : null;
    var d = outer && outer.data && typeof outer.data === "object" ? outer.data : outer;
    if (!d || d.signedIn === false || d.authenticated === false) return false;
    var raw = d.user && typeof d.user === "object" ? d.user : null;
    var email = String((raw && raw.email) || d.email || "").trim();
    if (!email && !(raw && raw.name)) return false;
    state.status = "signed-in";
    state.user = {
      email: email,
      name: raw && raw.name ? String(raw.name) : null,
      picture: raw && typeof raw.picture === "string" ? raw.picture : null
    };
    state.plan = String(d.plan || (raw && raw.plan) || "free").toLowerCase() === "pro" ? "pro" : "free";
    var tier = String(d.tier || d.billing_period || d.waffo_plan || "").toLowerCase();
    state.tier = state.plan === "pro" ? (tier === "yearly" ? "yearly" : "monthly") : "free";
    state.proUntil = typeof d.pro_until === "number" ? d.pro_until
      : (d.pro_until_iso ? (Date.parse(d.pro_until_iso) || null) : null);
    state.usage = readUsage(d);
    var u = d.usage && typeof d.usage === "object" ? d.usage : {};
    var pick = function (key) { return d[key] !== undefined ? d[key] : u[key]; };
    var fileMax = pick("file_max_minutes");
    state.fileMaxMinutes = fileMax != null ? Number(fileMax)
      : (state.tier === "yearly" ? 180 : state.tier === "monthly" ? 60 : 10);
    var batchMax = pick("batch_max");
    state.batchMax = batchMax != null ? Number(batchMax)
      : (state.tier === "yearly" ? 10 : state.tier === "monthly" ? 5 : 1);
    var formats = pick("formats");
    state.formats = Array.isArray(formats) && formats.length ? formats
      : (state.plan === "pro" ? ["mp3", "wav", "flac", "aac"] : ["mp3"]);
    var maxBitrate = pick("max_bitrate_kbps");
    state.maxBitrate = maxBitrate != null ? Number(maxBitrate) : (state.plan === "pro" ? 320 : 128);
    var trimAllowed = pick("trim_allowed");
    state.trimAllowed = trimAllowed !== undefined ? !!trimAllowed : state.plan === "pro";
    return true;
  }
  function fetchJson(url, opts) {
    return fetch(url, opts || { credentials: "same-origin", headers: { accept: "application/json" }, cache: "no-store" })
      .then(function (r) { return r.ok ? r.json().catch(function () { return null; }) : null; })
      .catch(function () { return null; });
  }

  function refresh() {
    var params = new URLSearchParams(window.location.search);
    var returned = params.get("waffo_success") === "1";
    var reconcile = returned
      ? fetch("/api/pay/reconcile", { credentials: "same-origin", cache: "no-store" }).catch(function () { return null; })
      : Promise.resolve(null);
    if (returned) payNotice("Payment received — activating your Pro plan…");

    var config = fetchJson("/api/auth/config").then(function (d) {
      state.signInReady = !!(d && (d.sign_in_ready || d.ready || d.configured));
    });
    var pay = fetchJson("/api/pay/status").then(function (d) {
      state.payReady = !!(d && d.ready);
      state.payTest = !!(d && d.test_mode);
    });
    var me = reconcile.then(function () { return fetchJson("/api/auth/me"); }).then(function (d) {
      if (!applyMe(d)) {
        state.status = "signed-out";
        state.user = null;
        state.plan = "free";
        state.tier = "free";
        state.usage = null;
      }
      if (returned) {
        payNotice(state.plan === "pro"
          ? "Pro is active — thank you."
          : "Payment received. If Pro does not appear in a minute, refresh this page.");
      }
    });
    return Promise.all([config, pay, me]).then(function () {
      renderAccount();
      renderProButton();
      publish();
    });
  }

  function init() {
    injectStyles();
    checkoutButtons().forEach(function (btn) {
      btn.addEventListener("click", function () {
        checkout(btn.getAttribute("data-checkout-plan") || state.billing);
      });
    });
    document.addEventListener("click", function () { if (state.panelOpen) setPanel(false); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && state.panelOpen) setPanel(false);
    });
    renderAccount();
    renderProButton();
    refresh();
    window.addEventListener("pageshow", function (e) { if (e.persisted) refresh(); });
  }

  window.VTAAccount = {
    getState: function () { return state; },
    refresh: refresh
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();

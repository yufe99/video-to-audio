"use strict";

// Shipsite event helper. assets/app.js reports the page view and the tool's
// key events through track(); every event is one POST to the site's own
// Worker. A failed send (offline, 404, 503) is swallowed so the page and the
// conversion never break. This file creates no script elements and names no
// vendor address.
(function () {
  const ENDPOINT = "/api/_site/events";
  const NAME_PATTERN = /^[a-z][a-z0-9_]{1,39}$/;
  let sid = "";

  // The visit id is made once per page load and reused for every event of
  // that load. It is random, kept only in memory and never derived from the
  // address or the browser.
  function sessionId() {
    if (sid) return sid;
    try {
      const bytes = new Uint8Array(8);
      window.crypto.getRandomValues(bytes);
      sid = Array.prototype.map.call(bytes, function (byte) {
        return byte.toString(16).padStart(2, "0");
      }).join("");
    } catch (_) {
      sid = "";
    }
    return sid;
  }

  function track(name, props) {
    const eventName = String(name || "");
    if (!NAME_PATTERN.test(eventName)) return;
    const path = (window.location && window.location.pathname) || "/";
    const safeProps = props && typeof props === "object" ? props : {};
    try {
      (window.__shipsiteEvents = window.__shipsiteEvents || []).push({
        name: eventName,
        path: path,
        at: new Date().toISOString()
      });
    } catch (_) { /* in-memory copy only */ }
    try {
      if (typeof window.fetch !== "function") return;
      window.fetch(ENDPOINT, {
        method: "POST",
        credentials: "same-origin",
        keepalive: true,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: eventName, path: path, props: safeProps, sid: sessionId() })
      }).catch(function () { /* a refused or missing route changes nothing on the page */ });
    } catch (_) { /* keepalive unsupported or fetch threw: ignore */ }
  }

  window.track = track;
  window.ShipsiteEvents = window.ShipsiteEvents || {};
  window.ShipsiteEvents.track = track;

  // assets/app.js may have reported an event before this file ran.
  try {
    const queued = window.__shipsiteQueue;
    if (Array.isArray(queued)) {
      window.__shipsiteQueue = [];
      queued.forEach(function (item) {
        if (item) track(item.name, item.props);
      });
    }
  } catch (_) { /* nothing queued */ }
})();

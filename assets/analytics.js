"use strict";

// Shipsite measurement loader.
//
// Reads the owner's analytics ids from assets/site-config.json (key
// analyticsTags) and appends the vendor tags to document.head. It runs on the
// production host only and only for tags that are configured, so preview
// deployments, local files and empty settings stay unmeasured. Nothing here
// removes or replaces Cloudflare's own cloudflareinsights injection.
(function () {
  var PRODUCTION_HOST = "videotoaudio.site";
  var CONFIG_PATH = "/assets/site-config.json";
  var GA4_SRC = "https://www.googletagmanager.com/gtag/js?id=";
  var GTM_SRC = "https://www.googletagmanager.com/gtm.js?id=";
  var CLARITY_SRC = "https://www.clarity.ms/tag/";
  var CLOUDFLARE_SRC = "https://static.cloudflareinsights.com/beacon.min.js";

  if (location.hostname !== PRODUCTION_HOST) return;
  if (window.__shipsiteAnalyticsLoaded) return;
  window.__shipsiteAnalyticsLoaded = true;

  function tagValue(value) {
    return typeof value === "string" ? value.trim() : "";
  }

  // A tag already in the page (an inline snippet or Cloudflare's own beacon)
  // is not added a second time.
  function alreadyLoaded(src) {
    var absolute;
    try {
      absolute = new URL(src, location.href).href;
    } catch (_) {
      return false;
    }
    var scripts = document.getElementsByTagName("script");
    for (var i = 0; i < scripts.length; i++) {
      if (scripts[i].src === absolute) return true;
    }
    return false;
  }

  function appendScript(src, attributes) {
    if (!src || alreadyLoaded(src)) return;
    var script = document.createElement("script");
    script.async = true;
    script.src = src;
    if (attributes) {
      Object.keys(attributes).forEach(function (name) {
        script.setAttribute(name, attributes[name]);
      });
    }
    document.head.appendChild(script);
  }

  function loadGa4(id) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag("js", new Date());
    window.gtag("config", id);
    appendScript(GA4_SRC + encodeURIComponent(id));
  }

  function loadGtm(id) {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
    appendScript(GTM_SRC + encodeURIComponent(id));
  }

  function loadClarity(id) {
    window.clarity = window.clarity || function () {
      (window.clarity.q = window.clarity.q || []).push(arguments);
    };
    appendScript(CLARITY_SRC + encodeURIComponent(id));
  }

  function loadCloudflare(token) {
    appendScript(CLOUDFLARE_SRC, { "data-cf-beacon": JSON.stringify({ token: token }) });
  }

  function loadPlausible(plausible) {
    if (!plausible || typeof plausible !== "object") return;
    var src = tagValue(plausible.src);
    var domain = tagValue(plausible.domain);
    appendScript(src, domain ? { "data-domain": domain } : null);
  }

  function loadAnalyticsTags(tags) {
    if (!tags || typeof tags !== "object") return;
    var ga4 = tagValue(tags.ga4);
    if (ga4) loadGa4(ga4);
    var gtm = tagValue(tags.gtm);
    if (gtm) loadGtm(gtm);
    var clarity = tagValue(tags.clarity);
    if (clarity) loadClarity(clarity);
    var cloudflare = tagValue(tags.cloudflare);
    if (cloudflare) loadCloudflare(cloudflare);
    loadPlausible(tags.plausible);
  }

  fetch(CONFIG_PATH)
    .then(function (response) {
      return response.ok ? response.json() : null;
    })
    .then(function (config) {
      if (!config || typeof config !== "object") return;
      loadAnalyticsTags(config.analyticsTags);
    })
    .catch(function () { /* no readable config, no tags */ });
})();

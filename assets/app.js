"use strict";

(function () {
  const MAX_FILE_SIZE = 1024 * 1024 * 1024;
  const VIDEO_EXTENSIONS = ["mp4", "mov", "webm", "avi", "mkv", "m4v", "mpeg", "mpg", "3gp", "ogv"];
  const AUDIO_EXTENSIONS = ["wav", "m4a", "flac", "ogg", "aac", "mp3", "opus", "aiff", "aif", "wma"];
  const SUPPORTED_EXTENSIONS = VIDEO_EXTENSIONS.concat(AUDIO_EXTENSIONS);
  // The @ffmpeg/ffmpeg UMD library and its worker chunk are vendored
  // same-origin under assets/ffmpeg/ (see the README there): passing a CDN
  // classWorkerURL forces a module worker where importScripts() is
  // unavailable, and the UMD chunk's import fallback is a webpack stub, so
  // the engine could never load. Only the core JS/WASM come from CDNs, and
  // they must be the UMD build for the classic worker's importScripts().
  const LIB_URL = "/assets/ffmpeg/ffmpeg.js";
  const MIRRORS = [
    {
      coreJS: "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd/ffmpeg-core.js",
      coreWasm: "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd/ffmpeg-core.wasm"
    },
    {
      coreJS: "https://unpkg.com/@ffmpeg/core@0.12.10/dist/umd/ffmpeg-core.js",
      coreWasm: "https://unpkg.com/@ffmpeg/core@0.12.10/dist/umd/ffmpeg-core.wasm"
    },
    {
      coreJS: "https://registry.npmmirror.com/@ffmpeg/core/0.12.10/files/dist/umd/ffmpeg-core.js",
      coreWasm: "https://registry.npmmirror.com/@ffmpeg/core/0.12.10/files/dist/umd/ffmpeg-core.wasm"
    }
  ];

  const pageMeta = {
    home: {
      title: "Video to Audio — Free Video to MP3 Converter, No Upload",
      description: "Convert video to audio in your browser. Extract MP3, WAV, FLAC or AAC from MP4, MOV, WebM, AVI and MKV. Free, no signup, files never leave your device.",
      canonical: "https://videotoaudio.site/"
    },
    convert: {
      title: "Video to Audio Converter — Extract MP3, WAV, FLAC & AAC",
      description: "Extract audio from video locally in your browser. Choose MP4, MOV, WebM, AVI or MKV, convert to MP3 (WAV, FLAC and AAC on Pro), then preview and download.",
      canonical: "https://videotoaudio.site/convert/"
    },
    pricing: {
      title: "Pricing — Video to Audio Converter",
      description: "Free: 5 conversions a month, MP3 128 kbps. Pro Monthly $4.99 (200 conversions, WAV/FLAC/AAC, batch 5, trimming) and Pro Yearly $39 (unlimited, batch 10). Conversion stays in your browser.",
      canonical: "https://videotoaudio.site/pricing/"
    },
    refund: {
      title: "Refund Policy — Video to Audio",
      description: "Pro subscriptions come with a 14-day refund window. Read how refunds, renewals and duplicate charges are handled.",
      canonical: "https://videotoaudio.site/refund/"
    },
    legal: {
      title: "Legal — Video to Audio",
      description: "Read the Video to Audio privacy policy and terms of use, including how media is processed locally in your browser.",
      canonical: "https://videotoaudio.site/legal/"
    },
    privacy: {
      title: "Privacy Policy — Video to Audio",
      description: "Learn how Video to Audio processes media locally in your browser and what page-view, advertising and contact data the site handles.",
      canonical: "https://videotoaudio.site/privacy/"
    },
    terms: {
      title: "Terms of Use — Video to Audio",
      description: "Read the terms for using the Video to Audio browser-based media conversion tool.",
      canonical: "https://videotoaudio.site/terms/"
    },
    contact: {
      title: "Contact — Video to Audio",
      description: "Contact Video to Audio for converter support, bug reports, format requests and copyright notices. Do not send video or audio files.",
      canonical: "https://videotoaudio.site/contact/"
    },
    "mp4-to-mp3": {
      title: "MP4 to MP3 Converter — Free, In Your Browser",
      description: "Extract MP3 audio from an MP4 video locally in your browser. No signup, no upload, preview and download the converted audio.",
      canonical: "https://videotoaudio.site/mp4-to-mp3/"
    },
    "mov-to-mp3": {
      title: "MOV to MP3 Converter — Free, In Your Browser",
      description: "Turn iPhone, iPad and Mac MOV recordings into MP3 audio locally in your browser. Preview and download without uploading the video.",
      canonical: "https://videotoaudio.site/mov-to-mp3/"
    },
    "webm-to-mp3": {
      title: "WebM to MP3 Converter — Free, In Your Browser",
      description: "Extract MP3 audio from WebM screen recordings locally in your browser. Convert, preview and download without uploading the video.",
      canonical: "https://videotoaudio.site/webm-to-mp3/"
    },
    "mkv-to-mp3": {
      title: "MKV to MP3 Converter — Free, In Your Browser, No Upload",
      description: "Extract MP3 audio from an MKV video locally in your browser. No signup, no upload \u2014 5 free conversions a month. Pro adds WAV, FLAC, AAC, batch and trimming.",
      canonical: "https://videotoaudio.site/mkv-to-mp3/"
    },
    "avi-to-mp3": {
      title: "AVI to MP3 Converter — Free, In Your Browser, No Upload",
      description: "Extract MP3 audio from an AVI video locally in your browser. No signup, no upload \u2014 convert old camera and capture files, preview and download.",
      canonical: "https://videotoaudio.site/avi-to-mp3/"
    },
    "video-to-mp3": {
      title: "Video to MP3 Converter — Free, No Upload, In Your Browser",
      description: "Convert any video to MP3 free in your browser. MP4, MOV, WebM, MKV and AVI supported, no signup, files never leave your device. Pro adds WAV, FLAC, AAC and 320 kbps.",
      canonical: "https://videotoaudio.site/video-to-mp3/"
    },
    "mp3-converter": {
      title: "MP3 Converter — Free, In Your Browser, No Upload",
      description: "Convert video or audio files to MP3 free in your browser: MP4, MOV, WebM, WAV, M4A, FLAC, OGG and AAC. No signup, no upload — 5 free conversions a month.",
      canonical: "https://videotoaudio.site/mp3-converter/"
    },
    "wav-to-mp3": {
      title: "WAV to MP3 Converter — Free, In Your Browser, No Upload",
      description: "Shrink big WAV recordings to MP3 locally in your browser. No signup, no upload — 5 free conversions a month, MP3 at 128 kbps. Pro adds 320 kbps, batch and trimming.",
      canonical: "https://videotoaudio.site/wav-to-mp3/"
    },
    "m4a-to-mp3": {
      title: "M4A to MP3 Converter — Free, In Your Browser, No Upload",
      description: "Convert iPhone voice memos and other M4A audio to MP3 locally in your browser, so it plays on Windows, in cars and on older devices. No signup, no upload.",
      canonical: "https://videotoaudio.site/m4a-to-mp3/"
    },
    "flac-to-mp3": {
      title: "FLAC to MP3 Converter — Free, In Your Browser, No Upload",
      description: "Convert lossless FLAC music to MP3 locally in your browser for phones, cars and players that cannot handle FLAC. No signup, no upload — 5 free conversions a month.",
      canonical: "https://videotoaudio.site/flac-to-mp3/"
    },
    "ogg-to-mp3": {
      title: "OGG to MP3 Converter — Free, In Your Browser, No Upload",
      description: "Convert OGG audio from games, chat apps and recorders to MP3 locally in your browser. No signup, no upload — preview and download the result.",
      canonical: "https://videotoaudio.site/ogg-to-mp3/"
    },
    "aac-to-mp3": {
      title: "AAC to MP3 Converter — Free, In Your Browser, No Upload",
      description: "Convert AAC audio files to MP3 locally in your browser for wider device and player support. No signup, no upload — 5 free conversions a month.",
      canonical: "https://videotoaudio.site/aac-to-mp3/"
    },
    "mp3-to-wav": {
      title: "MP3 to WAV Converter — In Your Browser, No Upload",
      description: "Convert MP3 to WAV locally in your browser for editors and DAWs that need WAV. WAV output is a Pro feature; conversion never uploads your file.",
      canonical: "https://videotoaudio.site/mp3-to-wav/"
    },
    "how-to": {
      title: "How to Convert Video to Audio — Video to Audio",
      description: "Learn how to extract MP3, WAV, FLAC or AAC from video in your browser, including format, quality and troubleshooting guidance.",
      canonical: "https://videotoaudio.site/how-to/"
    },
    about: {
      title: "About — Video to Audio",
      description: "Learn how Video to Audio extracts audio locally in your browser and why local processing protects user media.",
      canonical: "https://videotoaudio.site/about/"
    }
  };

  let ffmpegInstance = null;
  let ffmpegPromise = null;
  let engineGeneration = 0;

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return "Unknown size";
    if (bytes === 0) return "0 B";
    const units = ["B", "KB", "MB", "GB"];
    const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    const value = bytes / Math.pow(1024, index);
    return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
  }

  function formatDuration(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return "Unknown duration";
    const rounded = Math.round(seconds);
    const hours = Math.floor(rounded / 3600);
    const minutes = Math.floor((rounded % 3600) / 60);
    const secs = rounded % 60;
    return hours
      ? `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`
      : `${minutes}:${String(secs).padStart(2, "0")}`;
  }

  function parseTime(value) {
    const clean = String(value || "").trim();
    if (!clean) return null;
    if (!/^\d{1,2}(:\d{1,2}){1,2}$/.test(clean)) return undefined;
    const parts = clean.split(":").map(Number);
    if (parts.some((part) => !Number.isFinite(part) || part < 0)) return undefined;
    if (parts.slice(1).some((part) => part > 59)) return undefined;
    return parts.reduce((total, part) => total * 60 + part, 0);
  }

  function extensionOf(file) {
    const match = String(file.name || "").toLowerCase().match(/\.([a-z0-9]+)$/);
    return match ? match[1] : "";
  }

  function sanitizeBaseName(name) {
    const withoutPath = String(name || "video").split(/[\\/]/).pop() || "video";
    const withoutExtension = withoutPath.replace(/\.[^.]+$/, "");
    const clean = withoutExtension.replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, " ").replace(/\s+/g, " ").trim();
    return clean || "video";
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("A media engine resource could not be loaded."));
      setTimeout(() => reject(new Error("A media engine resource timed out while loading.")), 30000);
      document.head.appendChild(script);
    });
  }

  async function ensureLibraryScripts() {
    if (window.FFmpegWASM) return;
    await loadScript(LIB_URL);
    if (!window.FFmpegWASM) throw new Error("The media engine scripts are unavailable.");
  }

  // Local replacement for @ffmpeg/util's toBlobURL: the published UMD build
  // of @ffmpeg/util@0.12.2 throws "exports is not defined" in browsers, so
  // the converter must not depend on it.
  async function toBlobURL(url, mimeType) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 180000);
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) throw new Error(`Engine resource failed to load (${response.status}).`);
      const blob = new Blob([await response.arrayBuffer()], { type: mimeType });
      return URL.createObjectURL(blob);
    } finally {
      clearTimeout(timer);
    }
  }

  async function createEngine() {
    await ensureLibraryScripts();
    let lastError;
    for (const mirror of MIRRORS) {
      let candidate;
      try {
        candidate = new window.FFmpegWASM.FFmpeg();
        const urls = await Promise.all([
          toBlobURL(mirror.coreJS, "text/javascript"),
          toBlobURL(mirror.coreWasm, "application/wasm")
        ]);
        // No classWorkerURL option: the vendored library spawns its
        // classic worker chunk same-origin. Time out instead of hanging
        // forever if the worker fails to start.
        await Promise.race([
          candidate.load({ coreURL: urls[0], wasmURL: urls[1] }),
          new Promise((_, reject) => setTimeout(
            () => reject(new Error("The media engine timed out while loading.")), 120000))
        ]);
        ffmpegInstance = candidate;
        return candidate;
      } catch (error) {
        lastError = error;
        try { if (candidate) candidate.terminate(); } catch (_) {}
      }
    }
    throw lastError || new Error("The media engine could not be loaded.");
  }

  async function getEngine() {
    if (ffmpegInstance) return ffmpegInstance;
    if (!ffmpegPromise) {
      ffmpegPromise = createEngine().catch((error) => {
        ffmpegPromise = null;
        throw error;
      });
    }
    return ffmpegPromise;
  }

  function resetEngine() {
    engineGeneration += 1;
    if (ffmpegInstance) {
      try { ffmpegInstance.terminate(); } catch (_) {}
    }
    ffmpegInstance = null;
    ffmpegPromise = null;
  }

  function routeFromHash() {
    const route = location.hash.replace(/^#\/?/, "").split(/[?]/)[0];
    if (pageMeta[route]) return route;
    const path = location.pathname.replace(/^\/|\/$/g, "");
    return pageMeta[path] ? path : "home";
  }

  function renderRoute() {
    const route = routeFromHash();
    document.querySelectorAll(".view").forEach((view) => {
      const active = view.dataset.page === route;
      view.classList.toggle("active", active);
      view.hidden = !active;
    });
    document.querySelectorAll("[data-route]").forEach((link) => {
      if (link.getAttribute("data-route") === route) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    const meta = pageMeta[route];
    document.title = meta.title;
    document.getElementById("meta-description").setAttribute("content", meta.description);
    document.getElementById("canonical-link").setAttribute("href", meta.canonical);
    window.scrollTo(0, 0);
  }

  // --- Plan entitlements -------------------------------------------------
  // Defaults are the Free plan. assets/account.js publishes the signed-in
  // state (window.VTAAccount + "vta:account" events); signed-in usage is
  // counted server-side via /api/usage/consume, guest Free usage is
  // counted in localStorage for the current month.
  const FREE_ENTITLEMENTS = {
    signedIn: false, plan: "free", tier: "free",
    conversionsLimit: 5, conversionsUsed: null,
    fileMaxMinutes: 10, batchMax: 1,
    formats: ["mp3"], maxBitrate: 128, trimAllowed: false
  };
  let entitlements = { ...FREE_ENTITLEMENTS };
  const entitlementListeners = [];

  function guestUsageKey() {
    return `vta_usage_${new Date().toISOString().slice(0, 7)}`;
  }
  function guestUsed() {
    try { return Math.max(0, parseInt(localStorage.getItem(guestUsageKey()) || "0", 10) || 0); }
    catch (_) { return 0; }
  }
  function guestAdd(n) {
    try { localStorage.setItem(guestUsageKey(), String(guestUsed() + n)); } catch (_) {}
    notifyEntitlements();
  }
  function applyAccountState(state) {
    if (!state || state.status === "loading") return;
    if (state.status === "signed-in") {
      entitlements = {
        signedIn: true,
        plan: state.plan || "free",
        tier: state.tier || "free",
        conversionsLimit: state.usage ? state.usage.limit : (state.tier === "yearly" ? null : state.tier === "monthly" ? 200 : 5),
        conversionsUsed: state.usage ? state.usage.used : null,
        fileMaxMinutes: state.fileMaxMinutes || 10,
        batchMax: state.batchMax || 1,
        formats: state.formats && state.formats.length ? state.formats : ["mp3"],
        maxBitrate: state.maxBitrate || 128,
        trimAllowed: Boolean(state.trimAllowed)
      };
    } else {
      entitlements = { ...FREE_ENTITLEMENTS };
    }
    notifyEntitlements();
  }
  function notifyEntitlements() {
    entitlementListeners.forEach((fn) => { try { fn(entitlements); } catch (_) {} });
  }
  document.addEventListener("vta:account", (event) => applyAccountState(event.detail));

  function planName() {
    if (entitlements.tier === "yearly") return "Pro Yearly";
    if (entitlements.tier === "monthly") return "Pro Monthly";
    return "Free";
  }
  function upgradeHint() {
    return "Pro Monthly ($4.99/month) includes 200 conversions a month, single files up to 1 hour, MP3 up to 320 kbps plus WAV/FLAC/AAC, batch 5 and trimming; Pro Yearly ($39/year) is unlimited with files up to 3 hours and batch 10. See Pricing.";
  }

  function buildConverter(host, index) {
    const template = document.getElementById("converter-template");
    const fragment = template.content.cloneNode(true);
    host.appendChild(fragment);
    const root = host.querySelector(".converter");
    const input = root.querySelector(".file-input");
    const drop = root.querySelector(".drop-zone");
    const summary = root.querySelector(".file-summary");
    const fileName = root.querySelector(".file-name");
    const fileSize = root.querySelector(".file-size");
    const fileType = root.querySelector(".file-type");
    const fileDuration = root.querySelector(".file-duration");
    const fileResolution = root.querySelector(".file-resolution");
    const quality = root.querySelector(".quality-select");
    const qualityLabel = root.querySelector(".quality-label");
    const convertButton = root.querySelector(".convert-button");
    const progressPanel = root.querySelector(".progress-panel");
    const progressTrack = root.querySelector(".progress-track");
    const progressBar = root.querySelector(".progress-bar");
    const progressStatus = root.querySelector(".progress-status");
    const cancelButton = root.querySelector(".cancel-button");
    const errorPanel = root.querySelector(".error-panel");
    const errorMessage = root.querySelector(".error-message");
    const retryButton = root.querySelector(".retry-button");
    const chooseAgainButton = root.querySelector(".choose-again-button");
    const resultPanel = root.querySelector(".result-panel");
    const resultSummary = root.querySelector(".result-summary");
    const preview = root.querySelector(".audio-preview");
    const download = root.querySelector(".download-button");
    const resetButton = root.querySelector(".reset-button");
    const batchResults = root.querySelector(".batch-results");
    // Share + optional email capture on the result panel (injected here so
    // every page sharing the converter template gets it). The email form
    // posts to /api/lead, which stores the address in KV; it never blocks
    // the download and is not required to use the converter.
    (function addResultExtras() {
      const actions = root.querySelector(".result-actions");
      if (!actions || actions.querySelector(".share-button")) return;
      const shareButton = document.createElement("button");
      shareButton.type = "button";
      shareButton.className = "button button-secondary share-button";
      shareButton.textContent = "Share this converter";
      shareButton.addEventListener("click", async () => {
        const shareData = {
          title: "Video to Audio Converter",
          text: "Convert video to MP3/WAV/FLAC in your browser — files are never uploaded.",
          url: "https://videotoaudio.site/",
        };
        try {
          if (navigator.share) { await navigator.share(shareData); return; }
          await navigator.clipboard.writeText(shareData.url);
          shareButton.textContent = "Link copied";
        } catch (err) {
          if (err && err.name === "AbortError") return;
          shareButton.textContent = "Copy: videotoaudio.site";
        }
        setTimeout(() => { shareButton.textContent = "Share this converter"; }, 3000);
      });
      actions.appendChild(shareButton);

      const form = document.createElement("form");
      form.className = "lead-form";
      form.innerHTML =
        '<label class="lead-label">Want Pro tips and new-format updates by email? (optional)</label>' +
        '<div class="lead-row">' +
        '<input type="email" class="lead-email" placeholder="you@example.com" autocomplete="email" required aria-label="Email address">' +
        '<input type="text" class="lead-hp" tabindex="-1" autocomplete="off" aria-hidden="true">' +
        '<button type="submit" class="button button-secondary lead-submit">Notify me</button>' +
        "</div>" +
        '<p class="lead-note">One email now and then, no spam. Unsubscribe anytime via hello@videotoaudio.site. Your files stay on your device either way.</p>' +
        '<p class="lead-status" role="status" aria-live="polite"></p>';
      resultPanel.appendChild(form);
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const emailInput = form.querySelector(".lead-email");
        const status = form.querySelector(".lead-status");
        const submit = form.querySelector(".lead-submit");
        submit.disabled = true;
        status.textContent = "Saving…";
        try {
          const res = await fetch("/api/lead", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              email: emailInput.value.trim(),
              source: location.pathname,
              hp: form.querySelector(".lead-hp").value,
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok && data.ok) {
            status.textContent = "Thanks — you're on the list.";
            form.querySelector(".lead-row").hidden = true;
          } else {
            status.textContent = "That didn't save. Check the address and try again.";
            submit.disabled = false;
          }
        } catch (err) {
          status.textContent = "That didn't save. Check your connection and try again.";
          submit.disabled = false;
        }
      });
    })();
    const planNote = root.querySelector(".plan-note");
    const uploadPlan = root.querySelector(".upload-plan");
    const trimStart = root.querySelector(".trim-start");
    const trimEnd = root.querySelector(".trim-end");
    const title = root.querySelector(".upload-title");
    title.textContent = host.dataset.title || "Choose a video";
    // Per-page presets (format landing pages): data-input="wav" locks the
    // accepted source format, data-output="wav" preselects the output.
    const presetInputs = (host.dataset.input || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    const presetOutput = (host.dataset.output || "mp3").toLowerCase();
    if (presetInputs.length) {
      input.accept = presetInputs.map((ext) => `.${ext}`).join(",");
    } else if (host.dataset.acceptAll) {
      input.accept = "video/*,audio/*," + SUPPORTED_EXTENSIONS.map((ext) => `.${ext}`).join(",");
    }
    const help = root.querySelector(".upload-help");
    if (help && host.dataset.help) help.textContent = host.dataset.help;
    const fileButton = root.querySelector(".file-button");
    if (fileButton && host.dataset.button) fileButton.textContent = host.dataset.button;
    const note = root.querySelector(".conversion-note");
    if (note && host.dataset.note) note.textContent = host.dataset.note;
    // The template is cloned once per view; ids and radio-group names must
    // be unique per converter or labels activate the first view's file
    // input and only the last view keeps a checked output format.
    const suffix = (host.closest(".view") && host.closest(".view").dataset.page) || String(index || 0);
    input.id = `video-file-${suffix}`;
    drop.setAttribute("for", input.id);
    root.querySelectorAll('input[type="radio"]').forEach((radio) => {
      radio.name = `audio-format-${suffix}`;
      radio.checked = radio.value === presetOutput;
    });
    if (presetOutput === "wav" || presetOutput === "flac") {
      const qualityField = quality.closest(".setting-field");
      if (qualityField) qualityField.hidden = true;
      quality.hidden = true;
      qualityLabel.hidden = true;
    }
    preview.setAttribute("aria-label", "Converted audio preview");

    let selectedFiles = []; // [{ file, durationSec|null }]
    let outputUrls = [];
    let busy = false;
    let cancelled = false;
    let objectUrl = null;

    function releaseOutput() {
      preview.removeAttribute("src");
      preview.load();
      download.removeAttribute("href");
      outputUrls.forEach((url) => URL.revokeObjectURL(url));
      outputUrls = [];
      if (batchResults) { batchResults.innerHTML = ""; batchResults.hidden = true; }
    }

    function releaseMetadataUrl() {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      objectUrl = null;
    }

    function setProgress(percent, message) {
      progressStatus.textContent = message;
      if (Number.isFinite(percent)) {
        const bounded = Math.max(0, Math.min(100, percent));
        progressBar.style.width = `${bounded}%`;
        progressTrack.setAttribute("aria-valuenow", String(Math.round(bounded)));
      } else {
        progressBar.style.width = "30%";
        progressTrack.removeAttribute("aria-valuenow");
      }
    }

    function showError(message) {
      errorMessage.textContent = message;
      errorPanel.hidden = false;
      errorPanel.focus();
    }

    function hideError() {
      errorPanel.hidden = true;
      errorMessage.textContent = "";
    }

    function clearResult() {
      releaseOutput();
      resultPanel.hidden = true;
      resultSummary.textContent = "";
    }

    // Reflect the current plan in the controls: locked formats/bitrates,
    // trim, batch selection and the usage note.
    function applyEntitlements() {
      const ent = entitlements;
      root.querySelectorAll('input[type="radio"]').forEach((radio) => {
        const allowed = ent.formats.includes(radio.value);
        radio.disabled = !allowed;
        const label = radio.closest("label");
        if (label) {
          label.classList.toggle("locked", !allowed);
          label.title = allowed ? "" : `${radio.value.toUpperCase()} output is a Pro feature`;
        }
        // Keep a page-preset output (e.g. WAV on /mp3-to-wav/) selected
        // even when locked, so Convert explains it is a Pro feature
        // instead of silently switching the user to MP3.
        if (!allowed && radio.checked && radio.value !== presetOutput) {
          const mp3 = root.querySelector('input[type="radio"][value="mp3"]');
          if (mp3) mp3.checked = true;
        }
      });
      Array.from(quality.options).forEach((option) => {
        const kbps = parseInt(option.value, 10);
        option.disabled = kbps > ent.maxBitrate;
        option.textContent = option.textContent.replace(/ \(Pro\)$/, "") + (option.disabled ? " (Pro)" : "");
      });
      if (parseInt(quality.value, 10) > ent.maxBitrate) quality.value = `${ent.maxBitrate}k`;
      [trimStart, trimEnd].forEach((field) => {
        field.disabled = !ent.trimAllowed;
        field.placeholder = ent.trimAllowed ? (field === trimStart ? "0:00" : "End of file") : "Pro";
        if (!ent.trimAllowed) field.value = "";
      });
      input.multiple = ent.batchMax > 1;
      const usedText = ent.signedIn
        ? (ent.conversionsUsed == null ? "" : ` · ${ent.conversionsUsed}/${ent.conversionsLimit == null ? "unlimited" : ent.conversionsLimit} conversions used this month`)
        : ` · ${guestUsed()}/5 free conversions used this month`;
      const note = `${planName()} plan${usedText}. Single files up to ${ent.fileMaxMinutes >= 60 ? `${ent.fileMaxMinutes / 60} hour${ent.fileMaxMinutes === 60 ? "" : "s"}` : `${ent.fileMaxMinutes} minutes`}${ent.batchMax > 1 ? `, batch up to ${ent.batchMax}` : ""}.`;
      if (planNote) {
        planNote.innerHTML = "";
        planNote.append(document.createTextNode(note + (ent.plan === "pro" ? "" : " ")));
        if (ent.plan !== "pro") {
          const link = document.createElement("a");
          link.href = "#/pricing";
          link.textContent = "See Pro plans";
          planNote.append(link, document.createTextNode(" for WAV/FLAC/AAC, 320 kbps, longer files, batch and trimming."));
        }
      }
      if (uploadPlan) {
        uploadPlan.textContent = ent.batchMax > 1
          ? `${planName()}: choose up to ${ent.batchMax} files`
          : "Free: 5 conversions/month · MP3 128 kbps · files up to 10 minutes";
      }
      syncConvertButton();
    }
    entitlementListeners.push(applyEntitlements);

    function validateFile(file) {
      if (!file) return "No file was selected. Choose a file and try again.";
      if (!file.size) return "This file is empty. Choose a non-empty media file.";
      if (file.size > MAX_FILE_SIZE) return `This file is ${formatBytes(file.size)}. The converter supports files up to ${formatBytes(MAX_FILE_SIZE)}.`;
      const extension = extensionOf(file);
      const mimeLooksLikeMedia = !file.type || file.type.startsWith("video/") || file.type.startsWith("audio/") || file.type === "application/octet-stream";
      if (presetInputs.length && !presetInputs.includes(extension)) {
        const wanted = presetInputs.map((ext) => ext.toUpperCase()).join(" or ");
        return `“${file.name}” is not a ${wanted} file. This page converts ${wanted} files — for other formats use the MP3 converter hub at /mp3-converter/.`;
      }
      if (!SUPPORTED_EXTENSIONS.includes(extension) || !mimeLooksLikeMedia) {
        return `“${file.name}” is not a supported media type. Choose a video (MP4, MOV, WebM, AVI, MKV) or an audio file (WAV, M4A, FLAC, OGG, AAC, MP3).`;
      }
      return null;
    }

    function probeMetadata(entry, isFirst) {
      const url = URL.createObjectURL(entry.file);
      const isAudio = AUDIO_EXTENSIONS.includes(extensionOf(entry.file));
      const video = document.createElement(isAudio ? "audio" : "video");
      video.preload = "metadata";
      video.muted = true;
      video.src = url;
      video.onloadedmetadata = () => {
        entry.durationSec = Number.isFinite(video.duration) ? video.duration : null;
        if (isFirst) {
          fileDuration.textContent = `Duration: ${formatDuration(video.duration)}`;
          fileResolution.textContent = video.videoWidth ? `Resolution: ${video.videoWidth}×${video.videoHeight}` : "";
        }
        URL.revokeObjectURL(url);
      };
      video.onerror = () => {
        entry.durationSec = null;
        if (isFirst) fileDuration.textContent = "Duration unavailable";
        URL.revokeObjectURL(url);
      };
    }

    function setFiles(fileList) {
      clearResult();
      hideError();
      progressPanel.hidden = true;
      const files = Array.from(fileList || []);
      if (!files.length) return;
      for (const file of files) {
        const error = validateFile(file);
        if (error) {
          selectedFiles = [];
          summary.hidden = true;
          showError(error);
          return;
        }
      }
      if (files.length > entitlements.batchMax) {
        selectedFiles = [];
        summary.hidden = true;
        showError(entitlements.batchMax === 1
          ? `The Free plan converts one file at a time. ${upgradeHint()}`
          : `${planName()} converts up to ${entitlements.batchMax} files at a time; you selected ${files.length}. ${entitlements.tier === "monthly" ? upgradeHint() : "Split the batch and convert in groups."}`);
        return;
      }
      selectedFiles = files.map((file) => ({ file, durationSec: null }));
      const first = files[0];
      fileName.textContent = files.length === 1 ? first.name : `${files.length} files selected`;
      fileSize.textContent = `Size: ${formatBytes(files.reduce((sum, f) => sum + f.size, 0))}`;
      fileType.textContent = files.length === 1
        ? `Type: ${first.type || extensionOf(first).toUpperCase() || "video"}`
        : files.map((f) => f.name).join(", ");
      fileDuration.textContent = "Reading duration…";
      fileResolution.textContent = "";
      summary.hidden = false;
      selectedFiles.forEach((entry, i) => probeMetadata(entry, i === 0));
      syncConvertButton();
    }

    function selectedFormat() {
      const checked = root.querySelector('input[type="radio"]:checked');
      return checked ? checked.value : "mp3";
    }

    function outputDetails(format) {
      if (format === "wav") return { extension: "wav", mime: "audio/wav" };
      if (format === "flac") return { extension: "flac", mime: "audio/flac" };
      if (format === "aac") return { extension: "m4a", mime: "audio/mp4" };
      return { extension: "mp3", mime: "audio/mpeg" };
    }

    function validateTrim() {
      const startRaw = trimStart.value;
      const endRaw = trimEnd.value;
      const start = parseTime(startRaw);
      const end = parseTime(endRaw);
      if (start === undefined) return "Start time is invalid. Use mm:ss or hh:mm:ss with non-negative numbers.";
      if (end === undefined) return "End time is invalid. Use mm:ss or hh:mm:ss with non-negative numbers.";
      if (start !== null && end !== null && end <= start) return "End time must be later than start time.";
      return null;
    }

    function syncConvertButton() {
      if (busy) return;
      const format = selectedFormat();
      convertButton.textContent = selectedFiles.length > 1
        ? `Convert ${selectedFiles.length} files to ${format.toUpperCase()}`
        : `Convert to ${format.toUpperCase()}`;
    }

    async function readBytes(file) {
      const chunkSize = 32 * 1024 * 1024;
      const output = new Uint8Array(file.size);
      let offset = 0;
      while (offset < file.size) {
        const end = Math.min(file.size, offset + chunkSize);
        const buffer = await file.slice(offset, end).arrayBuffer();
        output.set(new Uint8Array(buffer), offset);
        offset += buffer.byteLength;
      }
      return output;
    }

    // Charge the run before converting (signed-in: server counter;
    // guest: local Free counter checked here, incremented on success).
    // Returns an error message, or null when the run may proceed.
    async function chargeRun(run) {
      if (!entitlements.signedIn) {
        if (guestUsed() + run.files > FREE_ENTITLEMENTS.conversionsLimit) {
          return `You have used your 5 free conversions this month. Sign in and upgrade to keep converting: ${upgradeHint()}`;
        }
        return null;
      }
      try {
        const res = await fetch("/api/usage/consume", {
          method: "POST",
          credentials: "same-origin",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(run)
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return data.hint || "This conversion is not included in your current plan. See Pricing.";
        if (data.usage) {
          entitlements.conversionsUsed = data.usage.conversions_used;
          entitlements.conversionsLimit = data.usage.conversions_limit;
          notifyEntitlements();
        }
        return null;
      } catch (_) {
        return "Could not verify your plan allowance. Check your connection and try again — no conversion was counted.";
      }
    }

    async function refundRun(files) {
      if (files <= 0) return;
      if (!entitlements.signedIn) return; // guests are only counted on success
      try {
        const res = await fetch("/api/usage/refund", {
          method: "POST",
          credentials: "same-origin",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ files })
        });
        const data = await res.json().catch(() => ({}));
        if (data.usage) {
          entitlements.conversionsUsed = data.usage.conversions_used;
          notifyEntitlements();
        }
      } catch (_) { /* best effort: the charge stands if refund fails */ }
    }

    async function convertOne(entry, format, generation, label) {
      const details = outputDetails(format);
      const inputExtension = extensionOf(entry.file) || "mp4";
      const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      const inputName = `input-${stamp}.${inputExtension}`;
      const outputName = `output-${stamp}.${details.extension}`;
      const ff = await getEngine();
      if (cancelled || generation !== engineGeneration) throw new Error("Conversion cancelled.");
      const progressHandler = ({ progress }) => {
        if (Number.isFinite(progress) && progress >= 0 && progress <= 1) {
          setProgress(progress * 100, `${label}Converting on your device… ${Math.round(progress * 100)}%`);
        } else {
          setProgress(null, `${label}Converting on your device…`);
        }
      };
      ff.on("progress", progressHandler);
      try {
        setProgress(null, `${label}Reading the file locally…`);
        const bytes = await readBytes(entry.file);
        if (cancelled || generation !== engineGeneration) throw new Error("Conversion cancelled.");
        await ff.writeFile(inputName, bytes);
        setProgress(null, `${label}Converting and encoding the audio…`);
        const args = [];
        const start = parseTime(trimStart.value);
        const end = parseTime(trimEnd.value);
        if (entitlements.trimAllowed && start !== null) args.push("-ss", String(start));
        args.push("-i", inputName);
        if (entitlements.trimAllowed && end !== null) args.push("-t", String(end - (start || 0)));
        args.push("-vn");
        if (format === "mp3") args.push("-c:a", "libmp3lame", "-b:a", quality.value);
        if (format === "wav") args.push("-c:a", "pcm_s16le");
        if (format === "flac") args.push("-c:a", "flac");
        if (format === "aac") args.push("-c:a", "aac", "-b:a", quality.value);
        args.push(outputName);
        const exitCode = await ff.exec(args);
        if (cancelled || generation !== engineGeneration) throw new Error("Conversion cancelled.");
        if (exitCode !== 0) throw new Error("The browser engine could not read audio from this file. It may be damaged, contain no audio, or use an unsupported codec.");
        const output = await ff.readFile(outputName);
        if (!output || !output.length) throw new Error("No audio was found in this file. Choose a file that contains audio.");
        return new Blob([output], { type: details.mime });
      } finally {
        try { ff.off("progress", progressHandler); } catch (_) {}
        try { await ff.deleteFile(inputName); } catch (_) {}
        try { await ff.deleteFile(outputName); } catch (_) {}
      }
    }

    async function convert() {
      if (busy) return;
      if (!selectedFiles.length) {
        showError("No file was selected. Choose a file and try again.");
        return;
      }
      for (const entry of selectedFiles) {
        const validationError = validateFile(entry.file);
        if (validationError) { showError(validationError); return; }
      }
      const trimError = validateTrim();
      if (trimError) { showError(trimError); return; }
      const format = selectedFormat();
      const ent = entitlements;
      if (!ent.formats.includes(format)) {
        showError(`${format.toUpperCase()} output is a Pro feature. ${upgradeHint()}`);
        return;
      }
      const bitrate = parseInt(quality.value, 10);
      if ((format === "mp3" || format === "aac") && bitrate > ent.maxBitrate) {
        showError(`${bitrate} kbps is a Pro setting; the Free plan exports MP3 at 128 kbps. ${upgradeHint()}`);
        return;
      }
      const trimUsed = Boolean(trimStart.value.trim() || trimEnd.value.trim());
      if (trimUsed && !ent.trimAllowed) {
        showError(`Trimming is a Pro feature. ${upgradeHint()}`);
        return;
      }
      const knownDurations = selectedFiles.map((e) => e.durationSec).filter((d) => Number.isFinite(d));
      const maxDurationSec = knownDurations.length ? Math.max(...knownDurations) : null;
      if (maxDurationSec != null && maxDurationSec > ent.fileMaxMinutes * 60) {
        showError(`This file is ${formatDuration(maxDurationSec)} long; the ${planName()} plan covers single files up to ${ent.fileMaxMinutes >= 60 ? `${ent.fileMaxMinutes / 60} hour${ent.fileMaxMinutes === 60 ? "" : "s"}` : `${ent.fileMaxMinutes} minutes`}. ${ent.tier === "yearly" ? "Split longer recordings and convert them in parts." : upgradeHint()}`);
        return;
      }

      busy = true;
      cancelled = false;
      const generation = engineGeneration;
      hideError();
      clearResult();
      progressPanel.hidden = false;
      setProgress(null, "Loading the media engine. The first conversion downloads the engine code; your media is not uploaded.");
      convertButton.disabled = true;
      convertButton.textContent = "Converting…";

      const total = selectedFiles.length;
      let completed = 0;
      let charged = false;
      const results = [];
      try {
        const chargeError = await chargeRun({
          files: total,
          max_duration_sec: maxDurationSec,
          format,
          bitrate_kbps: format === "mp3" || format === "aac" ? bitrate : null,
          trim: trimUsed
        });
        if (chargeError) throw new Error(chargeError);
        charged = true;
        for (let i = 0; i < total; i++) {
          const entry = selectedFiles[i];
          const label = total > 1 ? `File ${i + 1} of ${total}: ` : "";
          const blob = await convertOne(entry, format, generation, label);
          const details = outputDetails(format);
          const baseName = sanitizeBaseName(entry.file.name);
          const url = URL.createObjectURL(blob);
          outputUrls.push(url);
          results.push({ url, name: `${baseName}.${details.extension}`, size: blob.size, format });
          completed += 1;
          if (!entitlements.signedIn) guestAdd(1);
        }
        const first = results[0];
        download.href = first.url;
        download.download = first.name;
        download.setAttribute("aria-label", `Download ${format.toUpperCase()} audio as ${first.name}`);
        preview.src = first.url;
        resultSummary.textContent = total === 1
          ? `${format.toUpperCase()} · ${formatBytes(first.size)} · ${first.name}`
          : `${total} files converted to ${format.toUpperCase()} — download each below.`;
        if (total > 1 && batchResults) {
          batchResults.innerHTML = "";
          results.forEach((result) => {
            const li = document.createElement("li");
            const a = document.createElement("a");
            a.href = result.url;
            a.download = result.name;
            a.textContent = `Download ${result.name} (${formatBytes(result.size)})`;
            li.appendChild(a);
            batchResults.appendChild(li);
          });
          batchResults.hidden = false;
        }
        setProgress(100, "Done. Your audio is ready to preview and download.");
        progressPanel.hidden = true;
        resultPanel.hidden = false;
      } catch (error) {
        // Only finished files stay counted.
        if (charged) await refundRun(total - completed);
        progressPanel.hidden = true;
        if (cancelled || generation !== engineGeneration) {
          showError(completed
            ? `Conversion cancelled after ${completed} of ${total} files. Finished files were counted; the rest were not.`
            : "Conversion cancelled. Your selected file and settings were kept, so you can retry when ready.");
        } else {
          const message = error && error.message ? error.message : "The conversion failed unexpectedly.";
          showError(completed
            ? `${message} ${completed} of ${total} files finished and were counted; the rest were not.`
            : `${message} The file was not uploaded and the conversion was not counted. Check the format, codec, file size and available browser memory, then retry.`);
        }
        if (results.length) {
          const first = results[0];
          download.href = first.url;
          download.download = first.name;
          preview.src = first.url;
          resultSummary.textContent = `${results.length} of ${total} files converted to ${format.toUpperCase()}.`;
          resultPanel.hidden = false;
        }
      } finally {
        busy = false;
        convertButton.disabled = false;
        syncConvertButton();
        applyEntitlements();
      }
    }

    input.addEventListener("change", () => {
      if (input.files && input.files.length) setFiles(input.files);
    });
    ["dragenter", "dragover"].forEach((eventName) => drop.addEventListener(eventName, (event) => {
      event.preventDefault();
      drop.classList.add("dragging");
    }));
    ["dragleave", "drop"].forEach((eventName) => drop.addEventListener(eventName, (event) => {
      event.preventDefault();
      drop.classList.remove("dragging");
    }));
    drop.addEventListener("drop", (event) => {
      const files = event.dataTransfer && event.dataTransfer.files;
      if (files && files.length) setFiles(files);
    });
    root.querySelectorAll('input[type="radio"]').forEach((radio) => radio.addEventListener("change", () => {
      const format = selectedFormat();
      const lossless = format === "wav" || format === "flac";
      const qualityField = quality.closest(".setting-field");
      if (qualityField) qualityField.hidden = lossless;
      quality.hidden = lossless;
      qualityLabel.hidden = lossless;
      syncConvertButton();
    }));
    convertButton.addEventListener("click", convert);
    retryButton.addEventListener("click", convert);
    cancelButton.addEventListener("click", () => {
      cancelled = true;
      resetEngine();
      progressPanel.hidden = true;
      showError("Conversion cancelled. Your selected file and settings were kept, so you can retry when ready.");
    });
    chooseAgainButton.addEventListener("click", () => {
      input.value = "";
      input.focus();
    });
    resetButton.addEventListener("click", () => {
      selectedFiles = [];
      input.value = "";
      clearResult();
      hideError();
      progressPanel.hidden = true;
      summary.hidden = true;
      fileName.textContent = "";
      fileSize.textContent = "";
      fileType.textContent = "";
      fileDuration.textContent = "";
      fileResolution.textContent = "";
      syncConvertButton();
      input.focus();
    });

    applyEntitlements();
  }


  function init() {
    document.querySelectorAll("[data-converter]").forEach(buildConverter);
    if (window.VTAAccount) applyAccountState(window.VTAAccount.getState());
    window.addEventListener("hashchange", renderRoute);
    renderRoute();
  }

  init();
})();

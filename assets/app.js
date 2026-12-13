"use strict";

(function () {
  const MAX_FILE_SIZE = 1024 * 1024 * 1024;
  const SUPPORTED_EXTENSIONS = ["mp4", "mov", "webm", "avi", "mkv", "m4v", "mpeg", "mpg", "3gp", "ogv"];
  // The @ffmpeg/ffmpeg UMD library and its worker chunk are vendored
  // same-origin under assets/ffmpeg/ (see the README there): passing a CDN
  // classWorkerURL forces a module worker where importScripts() is
  // unavailable, and the UMD chunk's import fallback is a webpack stub, so
  // the engine could never load. Only the core JS/WASM come from CDNs, and
  // they must be the UMD build for the classic worker's importScripts().
  const LIB_URL = "assets/ffmpeg/ffmpeg.js";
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
      description: "Extract audio from video locally in your browser. Choose MP4, MOV, WebM, AVI or MKV, convert to MP3, WAV, FLAC or AAC, then preview and download.",
      canonical: "https://videotoaudio.site/#/convert"
    },
    pricing: {
      title: "Pricing — Free Video to Audio Converter",
      description: "Convert one video to audio free in your browser. No paid plan or checkout today — MP3, WAV, FLAC and AAC extraction is included.",
      canonical: "https://videotoaudio.site/#/pricing"
    },
    legal: {
      title: "Legal — Video to Audio",
      description: "Read the Video to Audio privacy policy and terms of use, including how media is processed locally in your browser.",
      canonical: "https://videotoaudio.site/#/legal"
    },
    privacy: {
      title: "Privacy Policy — Video to Audio",
      description: "Learn how Video to Audio processes media locally in your browser and what page-view, advertising and contact data the site handles.",
      canonical: "https://videotoaudio.site/#/privacy"
    },
    terms: {
      title: "Terms of Use — Video to Audio",
      description: "Read the terms for using the Video to Audio browser-based media conversion tool.",
      canonical: "https://videotoaudio.site/#/terms"
    },
    contact: {
      title: "Contact — Video to Audio",
      description: "Contact Video to Audio for converter support, bug reports, format requests and copyright notices. Do not send video or audio files.",
      canonical: "https://videotoaudio.site/#/contact"
    },
    "mp4-to-mp3": {
      title: "MP4 to MP3 Converter — Free, In Your Browser",
      description: "Extract MP3 audio from an MP4 video locally in your browser. No signup, no upload, preview and download the converted audio.",
      canonical: "https://videotoaudio.site/#/mp4-to-mp3"
    },
    "mov-to-mp3": {
      title: "MOV to MP3 Converter — Free, In Your Browser",
      description: "Turn iPhone, iPad and Mac MOV recordings into MP3 audio locally in your browser. Preview and download without uploading the video.",
      canonical: "https://videotoaudio.site/#/mov-to-mp3"
    },
    "webm-to-mp3": {
      title: "WebM to MP3 Converter — Free, In Your Browser",
      description: "Extract MP3 audio from WebM screen recordings locally in your browser. Convert, preview and download without uploading the video.",
      canonical: "https://videotoaudio.site/#/webm-to-mp3"
    },
    "how-to": {
      title: "How to Convert Video to Audio — Video to Audio",
      description: "Learn how to extract MP3, WAV, FLAC or AAC from video in your browser, including format, quality and troubleshooting guidance.",
      canonical: "https://videotoaudio.site/#/how-to"
    },
    about: {
      title: "About — Video to Audio",
      description: "Learn how Video to Audio extracts audio locally in your browser and why local processing protects user media.",
      canonical: "https://videotoaudio.site/#/about"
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
    return pageMeta[route] ? route : "home";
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
    const title = root.querySelector(".upload-title");
    title.textContent = host.dataset.title || "Choose a video";
    // The template is cloned once per view; ids and radio-group names must
    // be unique per converter or labels activate the first view's file
    // input and only the last view keeps a checked output format.
    const suffix = (host.closest(".view") && host.closest(".view").dataset.page) || String(index || 0);
    input.id = `video-file-${suffix}`;
    drop.setAttribute("for", input.id);
    root.querySelectorAll('input[type="radio"]').forEach((radio) => {
      radio.name = `audio-format-${suffix}`;
      radio.checked = radio.value === "mp3";
    });
    preview.setAttribute("aria-label", "Converted audio preview");

    let selectedFile = null;
    let outputUrl = null;
    let busy = false;
    let cancelled = false;
    let objectUrl = null;

    function releaseOutput() {
      preview.removeAttribute("src");
      preview.load();
      download.removeAttribute("href");
      if (outputUrl) URL.revokeObjectURL(outputUrl);
      outputUrl = null;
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

    function validateFile(file) {
      if (!file) return "No file was selected. Choose a video and try again.";
      if (!file.size) return "This file is empty. Choose a non-empty video file.";
      if (file.size > MAX_FILE_SIZE) return `This file is ${formatBytes(file.size)}. The free converter supports files up to ${formatBytes(MAX_FILE_SIZE)}.`;
      const extension = extensionOf(file);
      const mimeLooksLikeVideo = !file.type || file.type.startsWith("video/") || file.type === "application/octet-stream";
      if (!SUPPORTED_EXTENSIONS.includes(extension) || !mimeLooksLikeVideo) {
        return `“${file.name}” is not a supported video type. Choose MP4, MOV, WebM, AVI or MKV, or another common browser-decodable video format.`;
      }
      return null;
    }

    function probeMetadata(file) {
      releaseMetadataUrl();
      objectUrl = URL.createObjectURL(file);
      const video = document.createElement("video");
      video.preload = "metadata";
      video.muted = true;
      video.src = objectUrl;
      video.onloadedmetadata = () => {
        fileDuration.textContent = `Duration: ${formatDuration(video.duration)}`;
        fileResolution.textContent = video.videoWidth ? `Resolution: ${video.videoWidth}×${video.videoHeight}` : "";
        releaseMetadataUrl();
      };
      video.onerror = () => {
        fileDuration.textContent = "Duration unavailable";
        releaseMetadataUrl();
      };
    }

    function setFile(file) {
      clearResult();
      hideError();
      progressPanel.hidden = true;
      const error = validateFile(file);
      if (error) {
        selectedFile = null;
        summary.hidden = true;
        showError(error);
        return;
      }
      selectedFile = file;
      fileName.textContent = file.name;
      fileSize.textContent = `Size: ${formatBytes(file.size)}`;
      fileType.textContent = `Type: ${file.type || extensionOf(file).toUpperCase() || "video"}`;
      fileDuration.textContent = "Reading duration…";
      fileResolution.textContent = "";
      summary.hidden = false;
      probeMetadata(file);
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
      const startRaw = root.querySelector(".trim-start").value;
      const endRaw = root.querySelector(".trim-end").value;
      const start = parseTime(startRaw);
      const end = parseTime(endRaw);
      if (start === undefined) return "Start time is invalid. Use mm:ss or hh:mm:ss with non-negative numbers.";
      if (end === undefined) return "End time is invalid. Use mm:ss or hh:mm:ss with non-negative numbers.";
      if (start !== null && end !== null && end <= start) return "End time must be later than start time.";
      return null;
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

    async function convert() {
      if (busy) return;
      const validationError = validateFile(selectedFile) || validateTrim();
      if (validationError) {
        showError(validationError);
        return;
      }
      const format = selectedFormat();
      busy = true;
      cancelled = false;
      const generation = engineGeneration;
      const details = outputDetails(format);
      const inputExtension = extensionOf(selectedFile) || "mp4";
      const inputName = `input.${inputExtension}`;
      const outputName = `output.${details.extension}`;
      const baseName = sanitizeBaseName(selectedFile.name);
      hideError();
      clearResult();
      progressPanel.hidden = false;
      setProgress(null, "Loading the media engine. The first conversion downloads the engine code; your media is not uploaded.");
      convertButton.disabled = true;
      convertButton.textContent = "Converting…";
      let progressHandler = null;

      try {
        const ff = await getEngine();
        if (cancelled || generation !== engineGeneration) throw new Error("Conversion cancelled.");
        progressHandler = ({ progress }) => {
          if (Number.isFinite(progress) && progress >= 0 && progress <= 1) {
            setProgress(progress * 100, `Converting on your device… ${Math.round(progress * 100)}%`);
          } else {
            setProgress(null, "Converting on your device…");
          }
        };
        ff.on("progress", progressHandler);
        setProgress(null, "Reading the video locally…");
        const bytes = await readBytes(selectedFile);
        if (cancelled || generation !== engineGeneration) throw new Error("Conversion cancelled.");
        await ff.writeFile(inputName, bytes);
        setProgress(null, "Extracting and encoding the audio track…");
        const args = [];
        const start = parseTime(root.querySelector(".trim-start").value);
        const end = parseTime(root.querySelector(".trim-end").value);
        if (start !== null) args.push("-ss", String(start));
        args.push("-i", inputName);
        if (end !== null) args.push("-t", String(end - (start || 0)));
        args.push("-vn");
        if (format === "mp3") args.push("-c:a", "libmp3lame", "-b:a", quality.value);
        if (format === "wav") args.push("-c:a", "pcm_s16le");
        if (format === "flac") args.push("-c:a", "flac");
        if (format === "aac") args.push("-c:a", "aac", "-b:a", quality.value);
        args.push(outputName);
        const exitCode = await ff.exec(args);
        if (cancelled || generation !== engineGeneration) throw new Error("Conversion cancelled.");
        if (exitCode !== 0) throw new Error("The browser engine could not read an audio track from this file. The video may be damaged, may have no audio, or may use an unsupported codec.");
        const output = await ff.readFile(outputName);
        if (!output || !output.length) throw new Error("No audio track was found in this video. Choose a video that contains audio.");
        const blob = new Blob([output], { type: details.mime });
        outputUrl = URL.createObjectURL(blob);
        download.href = outputUrl;
        download.download = `${baseName}.${details.extension}`;
        download.setAttribute("aria-label", `Download ${format.toUpperCase()} audio as ${baseName}.${details.extension}`);
        preview.src = outputUrl;
        resultSummary.textContent = `${format.toUpperCase()} · ${formatBytes(blob.size)} · ${baseName}.${details.extension}`;
        setProgress(100, "Done. Your audio is ready to preview and download.");
        progressPanel.hidden = true;
        resultPanel.hidden = false;
        try { await ff.deleteFile(inputName); } catch (_) {}
        try { await ff.deleteFile(outputName); } catch (_) {}
      } catch (error) {
        if (cancelled || generation !== engineGeneration) {
          progressPanel.hidden = true;
          showError("Conversion cancelled. Your selected file and settings were kept, so you can retry when ready.");
        } else {
          const message = error && error.message ? error.message : "The conversion failed unexpectedly.";
          progressPanel.hidden = true;
          showError(`${message} The file was not uploaded. Check the format, codec, file size and available browser memory, then retry.`);
        }
      } finally {
        if (ffmpegInstance && progressHandler) {
          try { ffmpegInstance.off("progress", progressHandler); } catch (_) {}
        }
        busy = false;
        convertButton.disabled = false;
        convertButton.textContent = `Convert to ${format.toUpperCase()}`;
      }
    }

    input.addEventListener("change", () => {
      if (input.files && input.files[0]) setFile(input.files[0]);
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
      const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      if (file) setFile(file);
    });
    root.querySelectorAll('input[type="radio"]').forEach((radio) => radio.addEventListener("change", () => {
      const format = selectedFormat();
      const lossless = format === "wav" || format === "flac";
      const qualityField = quality.closest(".setting-field");
      if (qualityField) qualityField.hidden = lossless;
      quality.hidden = lossless;
      qualityLabel.hidden = lossless;
      convertButton.textContent = `Convert to ${format.toUpperCase()}`;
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
      selectedFile = null;
      input.value = "";
      clearResult();
      hideError();
      progressPanel.hidden = true;
      summary.hidden = true;
      fileName.textContent = "";
      fileMetaReset();
      input.focus();
    });

    function fileMetaReset() {
      fileSize.textContent = "";
      fileType.textContent = "";
      fileDuration.textContent = "";
      fileResolution.textContent = "";
    }
  }

  function init() {
    document.querySelectorAll("[data-converter]").forEach(buildConverter);
    window.addEventListener("hashchange", renderRoute);
    renderRoute();
  }

  init();
})();

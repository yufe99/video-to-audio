# Vendored @ffmpeg/ffmpeg UMD build (0.12.15)

`ffmpeg.js` and `814.ffmpeg.js` are the unmodified UMD build of
[@ffmpeg/ffmpeg](https://github.com/ffmpegwasm/ffmpeg.wasm) 0.12.15
(MIT License, Copyright (c) Jerome Wu and contributors), vendored
same-origin on purpose:

- Loading the library from a CDN and passing `classWorkerURL` makes
  @ffmpeg/ffmpeg spawn a *module* worker, where `importScripts()` is
  unavailable and the UMD worker chunk's dynamic-import fallback is a
  webpack stub that throws `Cannot find module ...`. Conversion could
  never start.
- Without `classWorkerURL`, the library spawns a classic worker from
  `814.ffmpeg.js` next to `ffmpeg.js`; that only works same-origin.
- The FFmpeg core JS/WASM (`@ffmpeg/core` 0.12.10, `dist/umd/`) is still
  fetched from public CDNs at first use and handed to the worker as blob
  URLs (see `assets/app.js`).

Do not rename `814.ffmpeg.js`: the library constructs that exact chunk
filename next to `ffmpeg.js`. To upgrade, replace both files together
from the same @ffmpeg/ffmpeg release and re-test a real conversion.

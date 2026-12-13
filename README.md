# Nota for Windows

Windows port of [Nota](https://github.com/XelilovTh/Nota): a local + online audio player with synced lyrics and a
Liquid Glass UI. Electron + React + TypeScript. License: GPL-3.0-or-later.

## Features
- **Local library:** scan folders (mp3, m4a, flac, ogg, opus, wav, aac, wma), albums / folders views, cover art.
- **Player:** queue, shuffle, repeat, seek, volume, sleep timer, Windows media keys and media overlay, resume where you left off.
- **Lyrics:** local `.lrc` → LRCLIB → lyrics.ovh, word-level sync (Enhanced LRC), offset, import/delete, translation
  (Google → Lingva → MyMemory) to English / Russian / Azerbaijani / Turkish.
- **AI transcription:** Gemini or Groq Whisper (bring your own key; stored encrypted with Windows secure storage).
- **Online:** YouTube Music search and streaming, offline downloads, Deezer top charts (13 genres).
- **Playlists:** custom playlists, Favorites, Most Played (by listening time), Recently Played.

## Develop
    npm install
    npm run dev          # run with hot reload
    npm run typecheck
    npm run dist         # builds release/Nota-Windows-<version>-setup.exe (downloads yt-dlp.exe, verified by SHA-256)

Streaming uses a bundled [yt-dlp](https://github.com/yt-dlp/yt-dlp) (Unlicense) to resolve stream URLs; it updates itself
about once a week. Without it only local playback works.

## Release
Push a version tag that matches `package.json` (`git tag v0.1.0 && git push origin v0.1.0`); `release.yml` builds the
installer and creates the GitHub Release. The installer is not code-signed, so Windows SmartScreen will warn on first run.

## QA
`scripts/qa.sh '<steps json>'` launches the built app with an isolated profile, runs UI steps and saves screenshots
(see `NOTA_SMOKE` in `src/main/index.ts`).

## License
Nota for Windows is free software: you can redistribute it and/or modify it under the terms of the GNU General Public
License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later
version (see `LICENSE`). It is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY.

- **Source code:** every released installer corresponds to a tag of this repository, which contains the complete source.
- **Third-party components:** `THIRD_PARTY_NOTICES.txt` (also shown in Settings > About > Open-source licenses) lists every
  bundled library with its license: all are MIT, BSD, ISC, Apache-2.0 or public domain, which are compatible with the GPL-3.0.
  Electron/Chromium licenses are installed next to `Nota.exe`; yt-dlp is bundled as a separate program (Unlicense).
- **Online services** (YouTube, Deezer, LRCLIB, translation providers, Gemini/Groq with your own key) are not part of Nota
  and are used under their own terms. Nota is not affiliated with or endorsed by any of them, and does not host media.
- Regenerate the notices after changing dependencies: `npm run notices`.

## Code signing
_Free code signing by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org): application pending, see the status below._

See [CODE_SIGNING_POLICY.md](CODE_SIGNING_POLICY.md). Releases are currently unsigned, so Windows SmartScreen may show
"Windows protected your PC": choose **More info > Run anyway** after checking the SHA-256 in the release's `SHA256SUMS.txt`.

Privacy: see [PRIVACY.md](PRIVACY.md) (no telemetry).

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

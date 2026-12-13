# Privacy policy - Nota for Windows

Last updated: 2026-12-13

**Nota for Windows does not collect telemetry, analytics or crash reports, and has no user accounts or advertising.**
Your music library, playlists, favorites, play counts and settings are stored only on your computer (in
`%APPDATA%\nota-windows`).

## Network connections
The program connects to the internet only when you use the matching feature:

| Feature | Service | What is sent |
|---|---|---|
| Online search and streaming | YouTube / YouTube Music (through the bundled `yt-dlp` and `youtubei.js`) | the search text, and the id of the song you play |
| Top charts | Deezer public API | the chart/genre you open |
| Lyrics | LRCLIB, lyrics.ovh | song title, artist, album, duration |
| Lyric translation | Google Translate public endpoint, Lingva, MyMemory | the lyric lines you ask to translate |
| AI lyric transcription (optional) | Google Gemini or Groq | the audio file you choose, with **your own** API key |
| Update check (can be turned off in Settings) | GitHub Releases | nothing that identifies you (an ordinary HTTPS request, so GitHub sees your IP address) |
| Feedback (only when you press Send) | Nota website, forwarded to the developer | your message, optional contact, app version and Windows version |

These services have their own privacy policies; your IP address is visible to them as with any web request.

## Data stored on your computer
- API keys you enter are encrypted with Windows secure storage (DPAPI) and are never shown again or sent anywhere except to
  the provider they belong to.
- Cached lyrics, covers, streamed songs (size limited in Settings, can be cleared) and downloaded songs stay on your disk.

## Contact
Questions or concerns: open an issue at https://github.com/XelilovTh/Nota-windows/issues.

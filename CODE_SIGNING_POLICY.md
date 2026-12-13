# Code signing policy

> **Status:** the application to SignPath Foundation is pending. Until it is approved, releases are published **unsigned**
> (the release notes say so, and list the SHA-256 checksum). The attribution below applies from the first signed release on.

Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org).

This policy describes how Windows installers of **Nota for Windows** are built and signed, so you can tell that a signed
`Nota-Windows-<version>-setup.exe` really comes from the source code in this repository.

## What is signed
Only the Windows installer `Nota-Windows-<version>-setup.exe` (and the executables inside it) built from a version tag of
this repository (`v*`) by the GitHub Actions workflow [`release.yml`](.github/workflows/release.yml). Nothing built on a
developer's computer is signed.

## How it is built
- The build runs on GitHub-hosted runners from the exact commit of the tag, with `npm ci` (locked dependencies), a type check
  and `electron-builder`. The workflow file is part of this repository and is reviewed like any other code.
- The signing request is submitted from that workflow to SignPath; the binary that is signed is the one the workflow built.
- Every release publishes a `SHA256SUMS.txt` next to the installer.
- The program bundles a third-party tool, [yt-dlp](https://github.com/yt-dlp/yt-dlp) (The Unlicense), downloaded during the
  build and verified against the official SHA-256 checksum. All open-source components are listed in
  [`THIRD_PARTY_NOTICES.txt`](THIRD_PARTY_NOTICES.txt).

## Roles
| Role | Who |
|---|---|
| Committer / author | the maintainer, [@XelilovTh](https://github.com/XelilovTh) (and accepted contributors) |
| Reviewer | the maintainer reviews every change before a release tag is created |
| Approver of signing requests | the maintainer, who approves each release signing request in SignPath |

All members with access to the repository or to SignPath use multi-factor authentication.

## Privacy policy
Nota does not collect telemetry and has no user accounts. The program only contacts these services, and only when you use the
matching feature: YouTube / YouTube Music (search and streaming), Deezer (charts), LRCLIB and lyrics.ovh (lyrics), Google
Translate, Lingva and MyMemory (lyric translation), GitHub (update check, can be turned off in Settings), the Nota website
(feedback you choose to send, with the app and Windows version) and, with your own API key, Google Gemini or Groq. API keys are
stored encrypted with Windows secure storage on your computer. See the full [privacy policy](https://nota-web-xi.vercel.app/privacy).

## Reporting problems
If you believe a signed Nota binary is malicious or does not match this repository, please open an issue at
<https://github.com/XelilovTh/Nota-windows/issues>.

// Generates THIRD_PARTY_NOTICES.txt: the license text of every production npm dependency plus the bundled binaries,
// icons and online services Nota relies on. Run via `npm run notices` (also part of `npm run dist`).
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')).packages

// Walk the production dependency tree from the lockfile (dev tools are not shipped).
const seen = new Set()
const stack = Object.keys(pkg.dependencies ?? {})
while (stack.length) {
  const n = stack.pop()
  if (seen.has(n)) continue
  seen.add(n)
  const meta = lock['node_modules/' + n]
  if (!meta) continue
  stack.push(...Object.keys(meta.dependencies ?? {}), ...Object.keys(meta.optionalDependencies ?? {}))
}

const licenseFile = (name) => {
  const dir = join(root, 'node_modules', name)
  if (!existsSync(dir)) return null
  const f = readdirSync(dir).find((x) => /^(licen[sc]e|copying|notice)(\.(md|txt))?$/i.test(x))
  return f ? readFileSync(join(dir, f), 'utf8').trim() : null
}


// Some packages do not ship a license file: state the identifier, the author and a pointer to the canonical text,
// and for MIT include the standard permission notice with the author's name.
const MIT_TEXT = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and
this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED
"AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED.`
const NL = String.fromCharCode(10)
function fallbackNotice(name, meta) {
  let author = ''
  let home = ''
  try {
    const j = JSON.parse(readFileSync(join(root, 'node_modules', name, 'package.json'), 'utf8'))
    author = typeof j.author === 'string' ? j.author : j.author?.name ?? ''
    home = j.homepage ?? (typeof j.repository === 'string' ? j.repository : j.repository?.url ?? '')
  } catch { /* package metadata unavailable */ }
  const id = String(meta.license ?? 'see package')
  const head = `License: ${id}. Author: ${author || 'see ' + (home || 'the project')}.${home ? ' Project: ' + home : ''}`
  const body = id === 'MIT' ? `Copyright (c) ${author || 'the authors'}${NL}${MIT_TEXT}` : `Full license text: https://spdx.org/licenses/${id.split('(').join('').split(')').join('').split(' ')[0]}.html`
  return head + NL + body
}

const line = '='.repeat(78)
const out = []
out.push('Nota for Windows - third-party notices')
out.push('')
out.push('Nota for Windows is free software: you can redistribute it and/or modify it under the terms of the GNU General')
out.push('Public License as published by the Free Software Foundation, either version 3 of the License, or (at your')
out.push('option) any later version. See the LICENSE file. The components below are distributed under their own')
out.push('licenses, all of which are compatible with the GPL-3.0-or-later.')
out.push('')

out.push(line, 'npm packages bundled in the application (production dependencies)', line, '')
let apache = null
for (const n of [...seen].sort()) {
  const meta = lock['node_modules/' + n]
  if (!meta) continue
  const text = licenseFile(n)
  if (/Apache/.test(String(meta.license)) && text && /Apache License/.test(text)) apache ??= text
  out.push(`${n} ${meta.version}  [${meta.license ?? 'see package'}]`)
  out.push(text ?? fallbackNotice(n, meta))
  out.push('', '-'.repeat(78), '')
}

out.push(line, 'Bundled binaries', line, '')
out.push('Electron and Chromium - MIT, BSD-style and other licenses. The full texts are installed next to Nota.exe in')
out.push('LICENSE.electron.txt and LICENSES.chromium.html. https://www.electronjs.org/ , https://www.chromium.org/')
out.push('', '-'.repeat(78), '')
out.push('yt-dlp (yt-dlp.exe, run as a separate program to resolve stream addresses) - The Unlicense (public domain)')
out.push('https://github.com/yt-dlp/yt-dlp . The Windows executable also contains Python and other open-source libraries;')
out.push('their licenses are listed in the yt-dlp project repository.')
out.push('', 'This is free and unencumbered software released into the public domain.')
out.push('Anyone is free to copy, modify, publish, use, compile, sell, or distribute this software, either in source code')
out.push('form or as a compiled binary, for any purpose, commercial or non-commercial, and by any means.')
out.push('THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND. For more information, see https://unlicense.org')
out.push('', '-'.repeat(78), '')

out.push(line, 'Icons', line, '')
out.push('Interface icons are Material Design icons by Google, licensed under the Apache License 2.0')
out.push('(https://github.com/google/material-design-icons). The Apache License 2.0 text:')
if (!apache) {
  for (const n of ['typescript', '@bufbuild/protobuf', 'electron-builder']) {
    const t = licenseFile(n)
    if (t && /Apache License/.test(t) && t.includes('Version 2.0, January 2004')) { apache = t; break }
  }
}
out.push('', apache ?? 'Apache License, Version 2.0 - https://www.apache.org/licenses/LICENSE-2.0', '')
out.push('The Nota application icon is part of the Nota project (GPL-3.0-or-later).', '')

out.push(line, 'Online services (not bundled; used over the network)', line, '')
out.push('Nota talks to these services on your behalf. They are not part of Nota and are subject to their own terms:')
out.push('  - YouTube / YouTube Music (search through youtubei.js, streams through yt-dlp). You are responsible for using')
out.push('    it in line with YouTube\'s Terms of Service and the laws of your country; Nota does not host or redistribute media.')
out.push('  - Deezer public chart API (top charts metadata and covers).')
out.push('  - LRCLIB (https://lrclib.net) and lyrics.ovh for song lyrics.')
out.push('  - Google Translate public endpoint, Lingva and MyMemory for lyric translation.')
out.push('  - Google Gemini and Groq, only if you enter your own API key for AI lyric transcription.')
out.push('  - GitHub Releases for update checks; the Nota website for feedback.')
out.push('Song lyrics, covers and audio belong to their respective rights holders.', '')

writeFileSync(join(root, 'THIRD_PARTY_NOTICES.txt'), out.join('\n'), 'utf8')
console.log(`THIRD_PARTY_NOTICES.txt: ${seen.size} npm packages`)

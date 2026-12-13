// Downloads the latest yt-dlp.exe into resources/bin and verifies it against the official SHA2-256SUMS.
// yt-dlp (Unlicense) is bundled and run as a separate process to resolve YouTube stream URLs.
import { createHash } from 'node:crypto'
import { mkdir, writeFile, access } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'resources', 'bin')
const target = join(dir, 'yt-dlp.exe')
const base = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download'

if (process.argv.includes('--if-missing') && await access(target).then(() => true, () => false)) {
  console.log('yt-dlp.exe already present'); process.exit(0)
}
const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u} -> HTTP ${r.status}`); return Buffer.from(await r.arrayBuffer()) }

const [exe, sums] = await Promise.all([get(`${base}/yt-dlp.exe`), get(`${base}/SHA2-256SUMS`)])
const expected = sums.toString().split(/\r?\n/).map((l) => l.trim().split(/\s+/)).find(([, name]) => name === 'yt-dlp.exe')?.[0]
const actual = createHash('sha256').update(exe).digest('hex')
if (!expected || expected !== actual) throw new Error(`yt-dlp.exe checksum mismatch (expected ${expected}, got ${actual})`)
await mkdir(dir, { recursive: true })
await writeFile(target, exe)
console.log(`yt-dlp.exe ${(exe.length / 1048576).toFixed(1)} MB, sha256 ${actual.slice(0, 12)}… verified`)

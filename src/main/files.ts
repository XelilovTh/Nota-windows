// SPDX-License-Identifier: GPL-3.0-or-later
import { stat } from 'fs/promises'
import { createReadStream } from 'fs'
import { Readable } from 'stream'

/** Serves a local file with real HTTP Range support (needed for seeking in <audio>). */
export async function serveFile(path: string, rangeHeader: string | null, type: string): Promise<Response> {
  let size: number
  try { size = (await stat(path)).size } catch { return new Response('Not found', { status: 404 }) }
  const m = new RegExp('^bytes=(\\d*)-(\\d*)$').exec(rangeHeader ?? '')
  const headers: Record<string, string> = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*' }
  if (!m || (m[1] === '' && m[2] === '')) {
    headers['Content-Length'] = String(size)
    return new Response(Readable.toWeb(createReadStream(path)) as ReadableStream, { status: 200, headers })
  }
  const start = m[1] === '' ? Math.max(0, size - +m[2]) : +m[1]
  const end = m[1] === '' || m[2] === '' ? size - 1 : Math.min(+m[2], size - 1)
  if (start > end || start >= size) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
  headers['Content-Range'] = `bytes ${start}-${end}/${size}`
  headers['Content-Length'] = String(end - start + 1)
  return new Response(Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream, { status: 206, headers })
}

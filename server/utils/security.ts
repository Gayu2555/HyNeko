export const MAX_BODY_BYTES = Number(process.env.YUME_MAX_BODY_BYTES || 25 * 1024 * 1024)
export const MAX_IMAGE_BYTES = Number(process.env.YUME_MAX_IMAGE_BYTES || 15 * 1024 * 1024)
export const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif'])

export function httpError(message: string, status = 400) {
  return Object.assign(new Error(message), { status })
}

export function validKey(key: unknown): key is string {
  return typeof key === 'string'
    && key.length > 0
    && key.length <= 200
    && /^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(key)
    && !key.includes('..')
}

export function sniffImage(buf: Buffer): string | null {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png'
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg'
  if (buf.length >= 6 && buf.subarray(0, 4).toString('ascii') === 'GIF8') return 'image/gif'
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp'
  if (buf.length >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp' && /^avi[fs]$/.test(buf.subarray(8, 12).toString('ascii'))) return 'image/avif'
  return null
}

export function decodeImage(data: unknown): Buffer {
  let raw = String(data || '')
  if (raw.startsWith('data:')) {
    const comma = raw.indexOf(',')
    if (comma >= 0) raw = raw.slice(comma + 1)
  }
  const buf = Buffer.from(raw, 'base64')
  if (!buf.length) throw httpError('data gambar kosong', 400)
  if (buf.length > MAX_IMAGE_BYTES) throw httpError('gambar terlalu besar', 413)
  return buf
}

export function validateUpload(body: any): { buf: Buffer; contentType: string } {
  if (!validKey(body?.key)) throw httpError('key tidak valid', 400)
  const declared = String(body?.contentType || '').toLowerCase() === 'image/jpg'
    ? 'image/jpeg'
    : String(body?.contentType || '').toLowerCase()
  if (!IMAGE_TYPES.has(declared)) throw httpError('tipe file tidak diizinkan', 415)
  const buf = decodeImage(body?.data)
  if (sniffImage(buf) !== declared) throw httpError('isi file tidak cocok dengan tipe', 400)
  return { buf, contentType: declared }
}

export function safeUrl(raw: unknown): string {
  let value = String(raw || '').trim()
  if (!value) return ''
  if (!/^https?:\/\//i.test(value)) value = `http://${value}`
  let url: URL
  try { url = new URL(value) }
  catch { throw httpError('custom_url tidak valid', 400) }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw httpError('custom_url harus http/https', 400)
  return url.toString().replace(/\/+$/, '')
}

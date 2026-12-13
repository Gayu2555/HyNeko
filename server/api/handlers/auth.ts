import { getHeader, getRequestURL, setHeader, setResponseStatus } from 'h3'
import { SESSION_TTL_MS, createUser, deleteSession, getUserBySession, loginUser } from '~~/packages/st-core/src/store.js'
import { validateBirthDate, validateEmail, validatePassword, validateUsername } from '~~/packages/st-core/src/auth.js'
import { httpError } from '../../utils/security'
import { LOGIN_RATE_LIMIT, LOGIN_RATE_WINDOW_MS, REGISTER_RATE_LIMIT, REGISTER_RATE_WINDOW_MS, checkRateLimit, resetRateLimit } from '../../utils/rate-limit'
import { isAuthRequired, readJson, requireDb, requireFields } from '../../utils/helpers'

export const SESSION_COOKIE = 'yume_session'

export function readSessionToken(event: any) {
  const cookie = String(getHeader(event, 'cookie') || '')
  for (const part of cookie.split(';')) {
    const [name, ...rest] = part.trim().split('=')
    if (name === SESSION_COOKIE) return decodeURIComponent(rest.join('=')).trim()
  }
  return ''
}

function isSecureRequest(event: any) {
  const proto = String(getHeader(event, 'x-forwarded-proto') || '').split(',')[0].trim()
  return proto ? proto === 'https' : getRequestURL(event).protocol === 'https:'
}

function setSessionCookie(event: any, token: string, maxAgeSeconds: number) {
  const attrs = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ]
  if (isSecureRequest(event)) attrs.push('Secure')
  setHeader(event, 'Set-Cookie', attrs.join('; '))
}

function clearSessionCookie(event: any) {
  setSessionCookie(event, '', 0)
}

/** Verifikasi 18+ dilakukan ulang di server; jangan percaya input klien. */
function validateRegistration(body: any) {
  const email = validateEmail(body.email)
  if (!email.ok) throw httpError(email.error, 400)
  const username = validateUsername(body.username)
  if (!username.ok) throw httpError(username.error, 400)
  const password = validatePassword(body.password)
  if (!password.ok) throw httpError(password.error, 400)
  const birth = validateBirthDate(body.birthDate)
  if (!birth.ok) throw httpError(birth.error, 400)
  return { email: email.email, username: username.username, password: password.password, birthDate: birth.birthDate }
}

/**
 * IP klien untuk rate-limit.
 * Header forwarded HANYA dipercaya bila peer socket ada di daftar proxy
 * tepercaya (`YUME_TRUSTED_PROXIES`, koma-terpisah; kosong = tidak ada yang
 * dipercaya). Selain itu pakai alamat socket langsung — header dari klien
 * internet tidak bisa dispoof untuk menghindari throttle.
 */
export function clientIp(event: any) {
  const peer = String(event?.node?.req?.socket?.remoteAddress || '').trim()
  const trusted = new Set(
    String(process.env.YUME_TRUSTED_PROXIES || '')
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean),
  )
  const norm = (value: string) => value.replace(/^::ffff:/, '')
  if (peer && trusted.has(peer) || peer && trusted.has(norm(peer))) {
    const forwarded = String(getHeader(event, 'x-forwarded-for') || '').split(',')[0].trim()
    if (forwarded) return forwarded
    const realIp = String(getHeader(event, 'x-real-ip') || '').trim()
    if (realIp) return realIp
  }
  return peer ? norm(peer) : 'unknown'
}

function rateLimited(event: any, retryAfterSeconds: number) {
  setHeader(event, 'Retry-After', String(retryAfterSeconds))
  setResponseStatus(event, 429)
  return { error: 'terlalu banyak percobaan, coba lagi nanti' }
}

export async function handleRegister(event: any) {
  if (!requireDb(event)) return { error: 'database belum siap (periksa env PostgreSQL)' }
  const ip = clientIp(event)
  const gate = checkRateLimit('register', ip, REGISTER_RATE_LIMIT, REGISTER_RATE_WINDOW_MS)
  if (!gate.allowed) return rateLimited(event, gate.retryAfterSeconds)
  try {
    const body = await readJson(event)
    const input = validateRegistration(body)
    const { user, inheritedDefault } = await createUser(input)
    // Langsung login setelah register.
    const login = await loginUser({ email: input.email, password: input.password })
    if (login) setSessionCookie(event, login.token, Math.floor(SESSION_TTL_MS / 1000))
    return { user, inheritedDefault }
  } catch (error: any) {
    setResponseStatus(event, error.status || 400)
    return { error: error.message }
  }
}

export async function handleLogin(event: any) {
  if (!requireDb(event)) return { error: 'database belum siap (periksa env PostgreSQL)' }
  const body = await readJson(event)
  requireFields(body, ['email', 'password'])
  const email = String(body.email).trim().toLowerCase()
  const ip = clientIp(event)
  // Throttle per (IP, email): brute-force satu akun dari banyak IP sekaligus tertahan,
  // dan satu IP yang menebak banyak akun juga tertahan.
  const keyByEmail = `${ip}|${email}`
  const gateEmail = checkRateLimit('login', keyByEmail, LOGIN_RATE_LIMIT, LOGIN_RATE_WINDOW_MS)
  if (!gateEmail.allowed) return rateLimited(event, gateEmail.retryAfterSeconds)
  const gateIp = checkRateLimit('login-ip', ip, LOGIN_RATE_LIMIT * 4, LOGIN_RATE_WINDOW_MS)
  if (!gateIp.allowed) return rateLimited(event, gateIp.retryAfterSeconds)
  // Jangan bisukan error DB: 'null' berarti email/password salah.
  const login = await loginUser({ email, password: String(body.password) })
  if (!login) {
    setResponseStatus(event, 401)
    return { error: 'Email atau password salah' }
  }
  // Reset KEDUA bucket setelah login sah — pengguna NAT bersama tidak
  // terkunci oleh kegagalan orang lain dari IP yang sama.
  resetRateLimit('login', keyByEmail)
  resetRateLimit('login-ip', ip)
  setSessionCookie(event, login.token, Math.floor(SESSION_TTL_MS / 1000))
  return { user: login.user }
}

export async function handleLogout(event: any) {
  await deleteSession(readSessionToken(event))
  clearSessionCookie(event)
  return { ok: true }
}

export async function handleMe(event: any) {
  const token = readSessionToken(event)
  const user = token ? await getUserBySession(token) : null
  // Satu definisi authRequired bersama router (helpers.isAuthRequired) —
  // termasuk komponen YUME_TOKEN_USERS, agar klien dan server tidak divergen.
  return { user, loggedIn: Boolean(user), authRequired: isAuthRequired() }
}

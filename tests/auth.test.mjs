import test from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_AGE_YEARS,
  MIN_AGE_YEARS,
  ageInYears,
  generateSessionToken,
  hashPassword,
  normalizeEmail,
  normalizeUsername,
  parseBirthDate,
  validateBirthDate,
  validateEmail,
  validatePassword,
  validateUsername,
  verifyPassword,
} from '../packages/st-core/src/auth.js'

const NOW = new Date(2026, 11, 7, 12, 0, 0) // 7 Des 2026

test('email is normalized to lowercase and trimmed', () => {
  assert.equal(normalizeEmail('  Jane.Doe@Example.COM '), 'jane.doe@example.com')
  assert.equal(normalizeUsername('  @Jane_Doe '), 'jane_doe')
})

test('valid emails are accepted', () => {
  for (const email of ['a@b.co', 'jane.doe+tag@example.co.uk', 'user_1@sub.domain.io']) {
    assert.equal(validateEmail(email).ok, true, email)
    assert.equal(validateEmail(email).email, email.toLowerCase())
  }
})

test('invalid emails are rejected with a reason', () => {
  const bad = ['', '   ', 'plain', 'a@b', 'a b@c.com', 'a@b@c.com', '@b.com', 'a@', 'a@-b.com', 'a@b-.com', '.a@b.com', 'a.@b.com']
  for (const email of bad) {
    const result = validateEmail(email)
    assert.equal(result.ok, false, JSON.stringify(email))
    assert.ok(result.error.length > 0)
  }
  assert.equal(validateEmail(`${'a'.repeat(65)}@b.com`).ok, false)
  assert.equal(validateEmail(`${'a'.repeat(255)}@b.com`).ok, false)
})

test('usernames must be 3-24 chars, safe characters, and no leading/trailing dot', () => {
  for (const name of ['jane', '@Jane_Doe', 'a.b.c', 'user123', 'a_b']) {
    assert.equal(validateUsername(name).ok, true, name)
  }
  const bad = ['', 'ab', 'a'.repeat(25), '.jane', 'jane.', 'ja..ne', '-jane', 'jane doe', 'jane!']
  for (const name of bad) {
    const result = validateUsername(name)
    assert.equal(result.ok, false, JSON.stringify(name))
    assert.ok(result.error.length > 0)
  }
  assert.equal(validateUsername('@Jane_Doe').username, 'jane_doe')
})

test('age is computed in full years, respecting month and day', () => {
  assert.equal(ageInYears(new Date(2008, 11, 7, 12), NOW), 18) // ulang tahun hari ini
  assert.equal(ageInYears(new Date(2008, 11, 8, 12), NOW), 17) // ulang tahun besok
  assert.equal(ageInYears(new Date(2007, 0, 1, 12), NOW), 19)
})

test('18+ requirement uses the birthday boundary exactly', () => {
  assert.equal(validateBirthDate('2008-12-07', NOW).ok, true) // tepat 18 hari ini
  assert.equal(validateBirthDate('2008-12-08', NOW).ok, false) // 17 tahun 364 hari
  assert.equal(validateBirthDate('2007-01-01', NOW).ok, true)
  const tooYoung = validateBirthDate('2010-01-01', NOW)
  assert.equal(tooYoung.ok, false)
  assert.match(tooYoung.error, new RegExp(String(MIN_AGE_YEARS)))
})

test('impossible, future, and malformed birth dates are rejected', () => {
  assert.equal(parseBirthDate('2001-02-29'), null) // 2001 bukan kabisat
  assert.ok(parseBirthDate('2000-02-29'))          // 2000 kabisat
  assert.equal(parseBirthDate('2001-13-01'), null)
  assert.equal(parseBirthDate('2001-00-10'), null)
  assert.equal(parseBirthDate('2001-04-31'), null)
  assert.equal(parseBirthDate('01/02/2001'), null)
  assert.equal(parseBirthDate(''), null)
  // 1906-01-01 masih 120 tahun 11 bulan -> diizinkan. 1905 -> ditolak.
  for (const value of ['', 'abc', '2001-02-30', '2030-01-01', '1899-01-01', '1905-12-07', '1905-01-01']) {
    assert.equal(validateBirthDate(value, NOW).ok, false, value)
  }
  // Umur dihitung dalam TAHUN PENUH, sama seperti batas 18 tahun.
  // 1906-12-06 = 120 tahun 1 hari -> masih 120 -> diizinkan.
  // 1905-12-07 = tepat 121 tahun penuh -> ditolak.
  assert.equal(validateBirthDate('1906-12-07', NOW).ok, true)
  assert.equal(validateBirthDate('1906-12-06', NOW).ok, true)
  assert.equal(validateBirthDate('1905-12-07', NOW).ok, false)
  assert.equal(ageInYears(new Date(1906, 11, 7, 12), NOW), MAX_AGE_YEARS)
})

test('password must be 8-200 characters without spaces', () => {
  assert.equal(validatePassword('correct horse').ok, false) // ada spasi
  assert.equal(validatePassword('1234567').ok, false)
  assert.equal(validatePassword('x'.repeat(201)).ok, false)
  assert.equal(validatePassword('').ok, false)
  for (const pw of ['12345678', 'Tr0ub4dor&3', 'r'.repeat(200)]) {
    assert.equal(validatePassword(pw).ok, true)
  }
})

test('hash never equals the password and uses scrypt with a random salt', () => {
  const hash = hashPassword('my-secret-pw')
  assert.match(hash, /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/)
  assert.ok(!hash.includes('my-secret-pw'))
  assert.notEqual(hashPassword('same'), hashPassword('same'), 'salt must be random per hash')
})

test('verifyPassword accepts the right password and rejects wrong or broken hashes', () => {
  const hash = hashPassword('Tr0ub4dor&3')
  assert.equal(verifyPassword('Tr0ub4dor&3', hash), true)
  assert.equal(verifyPassword('Tr0ub4dor&4', hash), false)
  assert.equal(verifyPassword('', hash), false)
  for (const broken of ['', 'scrypt', 'scrypt$$', 'plain-text', 'scrypt$zz$zz', 'scrypt$abc$def', null, undefined]) {
    assert.equal(verifyPassword('anything', broken), false, String(broken))
  }
})

test('session tokens are long, random, and unique', () => {
  const a = generateSessionToken()
  const b = generateSessionToken()
  assert.match(a, /^[0-9a-f]{64}$/)
  assert.notEqual(a, b)
})

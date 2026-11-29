// The Web Push sender is checked against http_ece, the decryption library
// Node's web-push uses, so a phone could really read what we send.
import { createECDH, randomBytes } from 'node:crypto'
import { decrypt } from 'http_ece'
import { describe, expect, test } from 'vitest'
import {
  b64url,
  buildPushRequest,
  encryptPayload,
  fromB64url,
  generateVapidKeys,
  vapidToken,
} from '../functions/notify/webpush'

/** A pretend phone: its key pair and secret, as a browser would make them. */
function phone() {
  const ecdh = createECDH('prime256v1')
  ecdh.generateKeys()
  const auth = randomBytes(16)
  return {
    ecdh,
    auth,
    sub: {
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc123',
      p256dh: b64url(new Uint8Array(ecdh.getPublicKey())),
      auth: b64url(new Uint8Array(auth)),
    },
  }
}

describe('encryption', () => {
  test('a phone can decrypt what we send', async () => {
    const { ecdh, auth, sub } = phone()
    const text = JSON.stringify({ title: 'Groceries', body: 'Didem added milk, eggs and bread' })
    const body = await encryptPayload(sub, text)
    const plain = decrypt(Buffer.from(body), { version: 'aes128gcm', privateKey: ecdh, authSecret: auth })
    expect(plain.toString('utf8')).toBe(text)
  })

  test('every message uses a fresh key and salt', async () => {
    const { sub } = phone()
    const a = await encryptPayload(sub, 'hello')
    const b = await encryptPayload(sub, 'hello')
    expect(b64url(a)).not.toBe(b64url(b))
  })

  test('another phone cannot read it', async () => {
    const { sub } = phone()
    const other = phone()
    const body = await encryptPayload(sub, 'private')
    expect(() =>
      decrypt(Buffer.from(body), { version: 'aes128gcm', privateKey: other.ecdh, authSecret: other.auth }),
    ).toThrow()
  })

  test('refuses broken subscription keys', async () => {
    const { sub } = phone()
    await expect(encryptPayload({ ...sub, auth: b64url(new Uint8Array(5)) }, 'x')).rejects.toThrow(/auth/)
    await expect(encryptPayload({ ...sub, p256dh: b64url(new Uint8Array(10)) }, 'x')).rejects.toThrow(/p256dh/)
  })
})

describe('VAPID', () => {
  test('the token is signed with our key and names the push service', async () => {
    const keys = { ...(await generateVapidKeys()), subject: 'https://radekhm.github.io/nest-app/' }
    const now = Date.UTC(2026, 10, 29, 12)
    const token = await vapidToken('https://web.push.apple.com/QGuQyavXutnMcF', keys, now)
    const [h, c, s] = token.split('.')
    expect(JSON.parse(new TextDecoder().decode(fromB64url(h)))).toEqual({ typ: 'JWT', alg: 'ES256' })
    expect(JSON.parse(new TextDecoder().decode(fromB64url(c)))).toEqual({
      aud: 'https://web.push.apple.com',
      exp: now / 1000 + 12 * 3600,
      sub: 'https://radekhm.github.io/nest-app/',
    })
    const pub = await crypto.subtle.importKey(
      'raw',
      fromB64url(keys.publicKey),
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify'],
    )
    const ok = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      pub,
      fromB64url(s),
      new TextEncoder().encode(`${h}.${c}`),
    )
    expect(ok).toBe(true)
  })

  test('the request carries the headers push services need', async () => {
    const keys = { ...(await generateVapidKeys()), subject: 'https://radekhm.github.io/nest-app/' }
    const { sub } = phone()
    const req = await buildPushRequest(sub, 'hi', keys, { ttl: 600, urgency: 'high', topic: 'groceries:list 1' })
    expect(req.url).toBe(sub.endpoint)
    expect(req.headers.Authorization).toMatch(new RegExp(`^vapid t=[\\w-]+\\.[\\w-]+\\.[\\w-]+, k=${keys.publicKey}$`))
    expect(req.headers).toMatchObject({
      'Content-Encoding': 'aes128gcm',
      TTL: '600',
      Urgency: 'high',
      Topic: 'groceries_list_1',
    })
  })

  test('only sends to https push services', async () => {
    const keys = { ...(await generateVapidKeys()), subject: 'https://radekhm.github.io/nest-app/' }
    const { sub } = phone()
    await expect(buildPushRequest({ ...sub, endpoint: 'http://evil.test/x' }, 'hi', keys)).rejects.toThrow(/https/)
  })
})

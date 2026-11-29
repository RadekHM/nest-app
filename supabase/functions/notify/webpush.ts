// Sends one Web Push message, using only WebCrypto, so the same code runs on
// Supabase (Deno) and in the tests (Node).
//
// Two standards do the work:
// - VAPID (RFC 8292): a short signed token that proves the message comes from
//   us, the server the phone subscribed with.
// - Message encryption (RFC 8291, "aes128gcm"): the text is encrypted for that
//   one phone, so Google's or Apple's push service can't read it.

/** Bytes backed by a plain ArrayBuffer, which is what WebCrypto takes. */
type Bytes = Uint8Array<ArrayBuffer>

export interface PushSubscriptionKeys {
  endpoint: string
  /** The phone's public key, base64url. */
  p256dh: string
  /** The phone's 16-byte secret, base64url. */
  auth: string
}

export interface VapidKeys {
  /** Uncompressed P-256 public key (65 bytes), base64url. Also given to the browser. */
  publicKey: string
  /** The private scalar `d` (32 bytes), base64url. Lives only in Supabase secrets. */
  privateKey: string
  /** Who to contact about our pushes: a mailto: or https: address. */
  subject: string
}

export interface SendOptions {
  /** Seconds the push service keeps trying a phone that's off. */
  ttl?: number
  urgency?: 'very-low' | 'low' | 'normal' | 'high'
  /** A newer message with the same topic replaces one still waiting. */
  topic?: string
}

export interface PushRequest {
  url: string
  headers: Record<string, string>
  body: Bytes
}

const enc = new TextEncoder()

export function b64url(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function fromB64url(text: string): Bytes {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4)
  const raw = atob(b64)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

function concat(...parts: Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

async function hkdf(salt: Bytes, ikm: Bytes, info: Bytes, bytes: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8)
  return new Uint8Array(bits)
}

/** Makes a new VAPID key pair, in the form the secrets and the browser use. */
export async function generateVapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey)
  return { publicKey: b64url(raw), privateKey: jwk.d! }
}

async function vapidSigningKey(keys: VapidKeys): Promise<CryptoKey> {
  const pub = fromB64url(keys.publicKey)
  if (pub.length !== 65 || pub[0] !== 4) throw new Error('VAPID public key must be 65 bytes, uncompressed')
  const jwk: JsonWebKey = {
    kty: 'EC',
    crv: 'P-256',
    x: b64url(pub.slice(1, 33)),
    y: b64url(pub.slice(33, 65)),
    d: keys.privateKey,
    ext: true,
  }
  return crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
}

/** The signed token for one push service, valid for 12 hours. */
export async function vapidToken(endpoint: string, keys: VapidKeys, now = Date.now()): Promise<string> {
  const header = b64url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const claims = b64url(
    enc.encode(
      JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: keys.subject }),
    ),
  )
  const unsigned = `${header}.${claims}`
  // WebCrypto already gives the 64-byte r||s form that JWTs use.
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await vapidSigningKey(keys), enc.encode(unsigned))
  return `${unsigned}.${b64url(new Uint8Array(sig))}`
}

/** Encrypts `payload` for one phone (RFC 8291, a single aes128gcm record). */
export async function encryptPayload(sub: PushSubscriptionKeys, payload: string): Promise<Bytes> {
  const uaPublic = fromB64url(sub.p256dh)
  const authSecret = fromB64url(sub.auth)
  if (uaPublic.length !== 65) throw new Error('bad p256dh key')
  if (authSecret.length !== 16) throw new Error('bad auth secret')

  // A fresh key pair for every message, so no two messages share a key.
  const local = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey))
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256))

  const keyInfo = concat(enc.encode('WebPush: info\0'), uaPublic, asPublic)
  const ikm = await hkdf(authSecret, ecdhSecret, keyInfo, 32)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12)

  // One record: the text, then the 0x02 "last record" marker.
  const plain = concat(enc.encode(payload), new Uint8Array([2]))
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt'])
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, plain))

  // Header: salt, record size (4096), key id length, then our public key.
  const header = new Uint8Array(16 + 4 + 1 + 65)
  header.set(salt, 0)
  new DataView(header.buffer).setUint32(16, 4096)
  header[20] = 65
  header.set(asPublic, 21)
  return concat(header, sealed)
}

/** Everything needed to POST one push, without sending it. */
export async function buildPushRequest(
  sub: PushSubscriptionKeys,
  payload: string,
  keys: VapidKeys,
  options: SendOptions = {},
): Promise<PushRequest> {
  if (!/^https:\/\//.test(sub.endpoint)) throw new Error('push endpoint must be https')
  const headers: Record<string, string> = {
    Authorization: `vapid t=${await vapidToken(sub.endpoint, keys)}, k=${keys.publicKey}`,
    'Content-Encoding': 'aes128gcm',
    'Content-Type': 'application/octet-stream',
    TTL: String(options.ttl ?? 12 * 3600),
    Urgency: options.urgency ?? 'normal',
  }
  // Topics are at most 32 URL-safe characters.
  if (options.topic) headers.Topic = options.topic.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 32)
  return { url: sub.endpoint, headers, body: await encryptPayload(sub, payload) }
}

export type PushOutcome = 'sent' | 'gone' | 'failed'

/** Sends one push. "gone" means the phone unsubscribed: forget it. */
export async function sendPush(
  sub: PushSubscriptionKeys,
  payload: string,
  keys: VapidKeys,
  options: SendOptions = {},
): Promise<{ outcome: PushOutcome; status: number }> {
  const req = await buildPushRequest(sub, payload, keys, options)
  const res = await fetch(req.url, { method: 'POST', headers: req.headers, body: req.body })
  await res.body?.cancel()
  if (res.status === 404 || res.status === 410) return { outcome: 'gone', status: res.status }
  return { outcome: res.ok ? 'sent' : 'failed', status: res.status }
}

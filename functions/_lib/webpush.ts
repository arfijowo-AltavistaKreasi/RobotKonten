function b64uToBytes(s: string): Uint8Array {
  const pad = '='.repeat((4 - (s.length % 4)) % 4)
  const b64 = (s + pad).replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function bytesToB64u(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function importPrivateKey(pkcs8B64: string): Promise<CryptoKey> {
  const raw = b64uToBytes(pkcs8B64) // allow base64url or base64
  // try pkcs8
  try {
    return await crypto.subtle.importKey('pkcs8', raw as any, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  } catch {
    // maybe raw base64
    const bin = atob(pkcs8B64)
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return await crypto.subtle.importKey('pkcs8', out, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  }
}

export interface PushSubscription {
  endpoint: string
  p256dh: string
  auth: string
}

export interface VapidKeys {
  publicKey: string // base64url
  privateKey: string // base64 or base64url pkcs8
  subject: string
}

export async function sendWebPush(sub: PushSubscription, payload: string, vapid: VapidKeys): Promise<boolean> {
  try {
    const endpoint = sub.endpoint
    const audience = new URL(endpoint).origin

    // VAPID JWT
    const header = { typ: 'JWT', alg: 'ES256' }
    const exp = Math.floor(Date.now() / 1000) + 12 * 3600
    const claims = { aud: audience, exp, sub: vapid.subject }
    const enc = (o: any) => bytesToB64u(new TextEncoder().encode(JSON.stringify(o)))
    const unsigned = `${enc(header)}.${enc(claims)}`
    const key = await importPrivateKey(vapid.privateKey)
    const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(unsigned))
    // convert DER to raw r||s (Web Crypto returns raw for ECDSA? Actually sign returns DER for some, raw for others; Cloudflare returns raw 64 bytes typically)
    let sigBytes = new Uint8Array(sig)
    if (sigBytes.length !== 64) {
      // DER parse
      sigBytes = derToRaw(sigBytes) as any
    }
    const jwt = `${unsigned}.${bytesToB64u(sigBytes)}`

    // Encryption
    const uaPublic = b64uToBytes(sub.p256dh)
    const authSecret = b64uToBytes(sub.auth)

    // ephemeral key
    const eph = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
    const ephPublicRaw = new Uint8Array(await crypto.subtle.exportKey('raw', eph.publicKey))

    const subscriberKey = await crypto.subtle.importKey('raw', uaPublic as any, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
    const sharedBits = await crypto.subtle.deriveBits({ name: 'ECDH', public: subscriberKey }, eph.privateKey, 256)
    const sharedSecret = new Uint8Array(sharedBits)

    // IKM = HKDF(auth, sharedSecret, info, 32)
    const keyInfo = new Uint8Array(18 + 65 + 65)
    const infoPrefix = new TextEncoder().encode('WebPush: info\0')
    keyInfo.set(infoPrefix, 0)
    keyInfo.set(uaPublic, infoPrefix.length)
    keyInfo.set(ephPublicRaw, infoPrefix.length + 65)

    const ikm = await hkdf(authSecret, sharedSecret, keyInfo, 32)

    const salt = crypto.getRandomValues(new Uint8Array(16))
    const cek = await hkdf(salt, ikm, new TextEncoder().encode('Content-Encoding: aes128gcm\0'), 16)
    const nonce = await hkdf(salt, ikm, new TextEncoder().encode('Content-Encoding: nonce\0'), 12)

    const aesKey = await crypto.subtle.importKey('raw', cek as any, 'AES-GCM', false, ['encrypt'])
    const plaintext = new TextEncoder().encode(payload)
    // append delimiter 0x02
    const padded = new Uint8Array(plaintext.length + 1)
    padded.set(plaintext)
    padded[plaintext.length] = 0x02
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce as any }, aesKey, padded as any)
    const ciphertext = new Uint8Array(ct) // includes tag

    // body
    const rs = 4096
    const body = new Uint8Array(16 + 4 + 1 + 65 + ciphertext.length)
    body.set(salt, 0)
    const dv = new DataView(body.buffer, 16, 4)
    dv.setUint32(0, rs)
    body[20] = 65
    body.set(ephPublicRaw, 21)
    body.set(ciphertext, 21 + 65)

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Encoding': 'aes128gcm',
        'TTL': '86400',
        'Authorization': `vapid t=${jwt}, k=${vapid.publicKey}`,
      },
      body,
    })
    return res.ok
  } catch {
    return false
  }
}

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', ikm as any, { name: 'HKDF' }, false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: salt as any, info: info as any },
    key,
    length * 8
  )
  return new Uint8Array(bits)
}

function derToRaw(der: Uint8Array): Uint8Array {
  // parse DER ECDSA signature
  let i = 0
  if (der[i++] !== 0x30) throw new Error('bad der')
  i++ // seqLen
  if (der[i++] !== 0x02) throw new Error('bad r')
  const rLen = der[i++]
  const r = der.slice(i, i + rLen); i += rLen
  if (der[i++] !== 0x02) throw new Error('bad s')
  const sLen = der[i++]
  const s = der.slice(i, i + sLen)
  const raw = new Uint8Array(64)
  // right-align
  // strip leading zero
  let rTrim = r
  if (rTrim.length > 32 && rTrim[0] === 0) rTrim = rTrim.slice(1)
  let sTrim = s
  if (sTrim.length > 32 && sTrim[0] === 0) sTrim = sTrim.slice(1)
  raw.set(rTrim, 32 - rTrim.length)
  raw.set(sTrim, 64 - sTrim.length)
  return raw
}
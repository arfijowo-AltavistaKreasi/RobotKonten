export async function ensureSchema(db: any): Promise<void> {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nama TEXT,
      nama_bisnis TEXT,
      email TEXT UNIQUE,
      password_hash TEXT,
      salt TEXT,
      tier TEXT DEFAULT 'FREE',
      kuota_terpakai INTEGER DEFAULT 0,
      kuota_reset_at TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS brand_dna (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      nama_brand TEXT,
      bidang_usaha TEXT,
      target_audiens TEXT,
      gaya_bahasa TEXT,
      brief_style TEXT,
      warna_utama TEXT,
      logo_media_id INTEGER,
      created_at TEXT DEFAULT (datetime('now'))
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS media_assets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      mime_type TEXT,
      data_base64 TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS contents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      tanggal_jadwal TEXT,
      topik TEXT,
      image_media_id INTEGER,
      caption TEXT,
      hashtags TEXT,
      alt_text TEXT,
      status TEXT DEFAULT 'draft',
      created_at TEXT DEFAULT (datetime('now'))
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      id_order TEXT,
      user_id INTEGER,
      nama TEXT,
      email TEXT,
      paket TEXT,
      nominal TEXT,
      status TEXT DEFAULT 'pending',
      created_at TEXT DEFAULT (datetime('now'))
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS usage (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      identifier TEXT,
      date TEXT,
      count INTEGER DEFAULT 0,
      UNIQUE(identifier, date)
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS push_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      endpoint TEXT,
      p256dh TEXT,
      auth TEXT,
      jam_pengingat TEXT,
      aktif INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now'))
    )`),
  ])
}

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
  })
}

function b64encode(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return btoa(s)
}

function b64decode(str: string): Uint8Array {
  const bin = atob(str)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export async function hashPassword(password: string, saltB64: string): Promise<string> {
  const salt = b64decode(saltB64)
  const keyMaterial = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as any, iterations: 10000, hash: 'SHA-256' },
    keyMaterial,
    256
  )
  return b64encode(bits)
}

export function genSalt(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return btoa(s)
}

export { b64decode, b64encode }
const enc = new TextEncoder();
const dec = new TextDecoder();
const TTL = 2592000;
let ck = null;

const b64e = b => btoa(String.fromCharCode(...new Uint8Array(b)));
const b64d = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function key() {
  if (!process.env.COOKIE_KEY) return null;
  if (!ck) ck = await crypto.subtle.importKey('raw', b64d(process.env.COOKIE_KEY),
    'AES-GCM', false, ['encrypt', 'decrypt']);
  return ck;
}

const call = (path, body) => fetch(`${process.env.UPSTASH_URL}/${path}`, {
  method: 'POST',
  body,
  headers: { Authorization: `Bearer ${process.env.UPSTASH_TOKEN}` }
});

export async function put(sid, val) {
  const k = await key();
  let payload = val;
  if (k) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, enc.encode(val));
    payload = `v1:${b64e(iv)}:${b64e(ct)}`;
  }
  await call(`set/sid:${sid}/ex/${TTL}`, payload);
}

export async function get(sid) {
  const r = await fetch(`${process.env.UPSTASH_URL}/get/sid:${sid}`, {
    headers: { Authorization: `Bearer ${process.env.UPSTASH_TOKEN}` }
  });
  const j = await r.json().catch(() => null);
  const v = j?.result;
  if (!v || v === 'null') return null;
  if (!v.startsWith('v1:')) return v;

  const k = await key();
  if (!k) return null;
  const [, iv, ct] = v.split(':');
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(iv) }, k, b64d(ct));
    return dec.decode(pt);
  } catch { return null; }
}

export const del = sid => call(`del/sid:${sid}`);

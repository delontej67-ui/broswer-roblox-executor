import { put } from '../lib/store.js';
export const config = { runtime: 'edge' };

export default async function handler(req) {
  if (req.method !== 'POST') return new Response('method', { status: 405 });

  const { cookie } = await req.json().catch(() => ({}));
  const v = String(cookie || '').trim().replace(/^\.?ROBLOSECURITY=/, '');

  if (v.length < 100)
    return Response.json({ error: 'cookie looks too short' }, { status: 400 });

  const sid = crypto.randomUUID();
  await put(sid, v);

  return Response.json({ ok: true }, { headers: {
    'set-cookie': `sid=${sid}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`
  }});
}

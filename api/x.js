import { get } from '../lib/store.js';
export const config = { runtime: 'edge' };

const OK = ['roblox.com', 'rbxcdn.com', 'githubusercontent.com', 'raw.githubusercontent.com', 'luarmor.net'];

export default async function handler(req) {
  const u = new URL(req.url);
  const raw = u.searchParams.get('u');
  if (!raw) return new Response('missing u', { status: 400 });

  let target;
  try { target = new URL(raw); } catch { return new Response('bad url', { status: 400 }); }

  if (!OK.some(d => target.hostname === d || target.hostname.endsWith('.' + d)))
    return new Response('host not allowed', { status: 403 });

  const sid = (req.headers.get('cookie') || '').split(/;\s*/)
    .map(p => p.split('=')).find(([k]) => k === 'sid')?.[1];
  const sec = sid ? await get(sid) : null;

  const h = new Headers();
  if (sec) h.set('cookie', '.ROBLOSECURITY=' + sec);

  const res = await fetch(target, { headers: h, redirect: 'follow' });
  const out = new Headers();
  out.set('access-control-allow-origin', '*');
  out.set('content-type', res.headers.get('content-type') || 'text/plain; charset=utf-8');

  return new Response(res.body, { status: res.status, headers: out });
}

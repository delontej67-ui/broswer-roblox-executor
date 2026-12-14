import { get, put } from '../lib/store.js';
export const config = { runtime: 'edge' };

const UP = 'https://www.roblox.com';
const DROP_REQ = ['host','cookie','accept-encoding','x-forwarded-for','x-forwarded-host','x-real-ip','x-vercel-id','connection'];
const DROP_RES = ['content-security-policy','content-security-policy-report-only','x-frame-options',
  'strict-transport-security','report-to','nel','alt-svc','set-cookie','content-encoding','content-length','cf-cache-status'];

export default async function handler(req) {
  const u = new URL(req.url);
  const p = u.searchParams.get('p') || '/';

  const sid = (req.headers.get('cookie') || '').split(/;\s*/)
    .map(x => x.split('=')).find(([k]) => k === 'sid')?.[1];
  const sec = sid ? await get(sid) : null;

  if (!sec)
    return Response.redirect(new URL('/?next=' + encodeURIComponent(p), u.origin), 302);

  const path = /^\/\d{3,}$/.test(p) ? '/games' + p : p;
  const qs = u.search.replace(/[?&]p=[^&]*/, '');

  const h = new Headers();
  for (const [k, v] of req.headers) if (!DROP_REQ.includes(k)) h.set(k, v);
  h.set('cookie', '.ROBLOSECURITY=' + sec);

  const init = {
    method: req.method,
    headers: h,
    redirect: 'manual',
    body: ['GET', 'HEAD'].includes(req.method) ? undefined : req.body
  };

  let res = await fetch(UP + path + qs, init);

  if (res.status === 403) {
    const t = res.headers.get('x-csrf-token');
    if (t) { h.set('x-csrf-token', t); res = await fetch(UP + path + qs, init); }
  }

  for (const c of res.headers.getSetCookie?.() || [])
    if (c.startsWith('.ROBLOSECURITY=') && sid)
      await put(sid, c.split(';')[0].slice(15));

  const out = new Headers();
  for (const [k, v] of res.headers) if (!DROP_RES.includes(k)) out.set(k, v);
  out.set('cross-origin-resource-policy', 'same-origin');

  const loc = res.headers.get('location');
  if (loc) {
    try {
      const t = new URL(loc, UP + path);
      out.set('location', t.host.endsWith('roblox.com') ? t.pathname + t.search : t.href);
    } catch {}
  }

  const ct = res.headers.get('content-type') || '';

  if (ct.includes('text/html')) {
    let html = await res.text();
    const id = (path.match(/\/games\/(\d+)/) || [])[1] || '';
    const tag = `<script>window.__Z4={id:"${id}"}</script><script src="/__executor.js"></script>`;
    html = html.includes('</body>')
      ? html.replace(/<\/body>/i, tag + '</body>')
      : html + tag;
    return new Response(html, { status: res.status, headers: out });
  }

  return new Response(res.body, { status: res.status, headers: out });
}

import { del } from '../lib/store.js';
export const config = { runtime: 'edge' };

export default async function handler(req) {
  const sid = (req.headers.get('cookie') || '').split(/;\s*/)
    .map(p => p.split('=')).find(([k]) => k === 'sid')?.[1];
  if (sid) await del(sid);

  return new Response('ok', { headers: {
    'set-cookie': 'sid=; Path=/; Max-Age=0'
  }});
}

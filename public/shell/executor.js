(() => {
  if (window.__Z4_LOADED) return;
  window.__Z4_LOADED = true;

  let W = null, state = 0;

  const ex = n => W && (W[n] || W['_' + n]);
  const mem = () => new Uint8Array((W.memory || W.HEAPU8).buffer);
  const enc = new TextEncoder();

  const cap = inst => {
    try {
      const e = (inst && (inst.instance || inst)).exports;
      if (e && (e.memory || e.HEAPU8)) { W = e; probe(); }
    } catch {}
  };

  const oi = WebAssembly.instantiate;
  WebAssembly.instantiate = async function (...a) { const r = await oi.apply(this, a); cap(r); return r; };
  const os = WebAssembly.instantiateStreaming;
  if (os) WebAssembly.instantiateStreaming = async function (...a) { const r = await os.apply(this, a); cap(r); return r; };
  const OI = WebAssembly.Instance;
  WebAssembly.Instance = function (...a) { const i = new OI(...a); cap(i); return i; };
  WebAssembly.Instance.prototype = OI.prototype;

  function probe() {
    const names = Object.keys(W);
    console.log('[z4] candidates:', names.filter(n => /lua|state|script|exec|print|call/i.test(n)).join(' '));
    for (const k of ['get_lua_state', 'lua_state', 'getLuaState', 'GetLuaState', 'L']) {
      const f = ex(k);
      if (typeof f === 'function') { try { const v = f(); if (v > 1024) { state = v; break; } } catch {} }
    }
    if (!state) for (const k of names) {
      if (!/state/i.test(k) || typeof W[k] !== 'function') continue;
      try { const v = W[k](); if (v > 1024) { state = v; break; } } catch {}
    }
    console.log('[z4] state:', state || 'not found');
  }

  const push = s => {
    const b = enc.encode(s + '\0');
    const p = ex('malloc')(b.length);
    mem().set(b, p);
    return p;
  };

  const cstr = p => {
    if (!p) return '';
    const m = mem();
    let e = p;
    while (m[e]) e++;
    return new TextDecoder().decode(m.subarray(p, e));
  };

  function run(src) {
    if (!state) return out('[z4] no luau state — see console probe', 'err');

    const len = enc.encode(src).length;
    const p = push(src);
    const load = ex('luaL_loadbufferx') || ex('luaL_loadbuffer');
    if (!load) return out('[z4] no loader export', 'err');

    let rc = load(state, p, len, 0, 0);
    if (rc) { out('[z4] ' + cstr(ex('lua_tolstring')(state, -1, 0)), 'err'); ex('lua_settop')(state, -2); return; }

    const pc = ex('lua_pcallk') || ex('lua_pcall');
    rc = pc(state, 0, 0, 0, 0, 0);
    if (rc) out('[z4] ' + cstr(ex('lua_tolstring')(state, -1, 0)), 'err');
    else out('[z4] ok', 'ok');
  }

  // bridge: print + HttpGet. Needs lua_pushcclosure/lua_pushjsfunction; console hook is the fallback.
  const pushfn = fn => {
    const p = ex('lua_pushjsfunction') || ex('lua_pushcclosure');
    if (!p) return false;
    try { p(state, fn); return true; } catch { return false; }
  };

  window._z4print = s => out(s, 'log');
  window._z4http = async url => {
    const r = await fetch('/api/x?u=' + encodeURIComponent(url));
    return await r.text();
  };

  function bridge() {
    if (!state) return;
    pushfn(L => { try { window._z4print(cstr(ex('lua_tolstring')(L, 1, 0))); } catch {} return 0; });
    ex('lua_setglobal')(state, push('_z4p'));
    pushfn(L => { try { window._z4print('warn: ' + cstr(ex('lua_tolstring')(L, 1, 0))); } catch {} return 0; });
    ex('lua_setglobal')(state, push('_z4w'));

    const boot = `if _z4p then
      print = function(...) local t = {} for i = 1, select('#', ...) do t[i] = tostring((select(i, ...))) end _z4p(table.concat(t, '\\t')) end
      warn = function(...) if _z4w then _z4w(table.concat({...}, '\\t')) end end
    end`;
    const bp = push(boot);
    if (ex('luaL_loadbuffer')(state, bp, boot.length, 0) === 0) ex('lua_pcall')(state, 0, 0, 0);
    else ex('lua_settop')(state, -2);
  }

  // console mirror, always on
  const raw = console.log.bind(console);
  console.log = (...a) => { out(a.join(' '), 'log'); raw(...a); };

  // ---- overlay ----
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;right:14px;bottom:14px;z-index:2147483647';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
    .p{width:360px;height:290px;display:none;flex-direction:column;background:#0b0d10f2;
       border:1px solid #2a3340;border-radius:10px;font:12px ui-monospace,monospace;overflow:hidden}
    .p.on{display:flex}
    .h{display:flex;align-items:center;gap:8px;padding:7px 10px;background:#12171e;
       border-bottom:1px solid #232a33;color:#8b98a6}
    .h b{color:#6cc4ff;font-weight:500}
    .h span{margin-left:auto;cursor:pointer}
    textarea{flex:0 0 110px;background:transparent;border:0;outline:0;color:#d8dee7;
             padding:8px 10px;resize:none;font:12px ui-monospace,monospace}
    .l{flex:1;overflow:auto;padding:6px 10px;border-top:1px solid #1e242c;color:#a9b6c4;line-height:1.5}
    .l .err{color:#ff7a7a}.l .ok{color:#4ade80}.l .log{color:#7d8a99}
    .b{padding:6px 10px;background:#0e7c4a;border:0;color:#eafff4;cursor:pointer;font:500 12px Inter,sans-serif}
    .fab{width:44px;height:44px;border-radius:50%;background:#0e7c4a;color:#eafff4;border:0;
         cursor:pointer;font:700 13px Inter,sans-serif;box-shadow:0 4px 14px #0008}
  </style>
  <div class="p" id="p">
    <div class="h"><b>z4</b> executor <span id="x">close</span></div>
    <textarea id="t" spellcheck="false" placeholder="-- lua, ctrl+enter to run"></textarea>
    <button class="b" id="r">execute</button>
    <div class="l" id="l"></div>
  </div>
  <button class="fab" id="f">z4</button>`;

  const panel = root.getElementById('p');
  const logEl = root.getElementById('l');

  function out(m, k = '') {
    const d = document.createElement('div');
    d.className = k;
    d.textContent = m;
    logEl.appendChild(d);
    while (logEl.children.length > 300) logEl.firstChild.remove();
    logEl.scrollTop = logEl.scrollHeight;
  }

  root.getElementById('f').onclick = () => {
    panel.classList.toggle('on');
    if (panel.classList.contains('on') && state) bridge();
  };
  root.getElementById('x').onclick = () => panel.classList.remove('on');
  root.getElementById('r').onclick = () => run(root.getElementById('t').value);
  root.getElementById('t').addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(e.target.value); }
  });
  addEventListener('keydown', e => {
    if (e.key.toLowerCase() === 'e' && e.ctrlKey && e.shiftKey) {
      e.preventDefault();
      panel.classList.toggle('on');
      if (panel.classList.contains('on') && state) bridge();
    }
  });

  (document.body || document.documentElement).appendChild(host);
  out('waiting for client…');

  if (window.__Z4?.id) out('game ' + window.__Z4.id);

  let n = 0;
  const wait = setInterval(() => {
    if (state) { clearInterval(wait); out('luau state captured', 'ok'); bridge(); }
    else if (++n > 40) { clearInterval(wait); out('no state after 20s — check console', 'err'); }
  }, 500);
})();

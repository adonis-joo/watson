// 왓슨 작전실 — '상업 자동화 수익' 궤도 (2026-12-07, 시안 v14 결재본을 옮김)
// - 평소 숨김. "수익 보여 줘"처럼 말로 부르면 뜨고, "다 닫아"·221B·Esc로 닫힙니다(map.js가 부름).
// - 상자 없이 221B 그림 위에 글자·선만 뜹니다. 객체마다 끌어 옮기기(자리 기억: watson.hud.rev).
// - 수익원 → 목표 게이지(안 2: 합류점)로 가는 1px 선 위를 점이 같은 속도(초당 36px)로 흐릅니다.
// - 목표 게이지는 0→64% 그라데이션 막대가 차오른 뒤 숨 쉬듯 밝아졌다 어두워집니다.
// - 숫자는 모두 예시입니다(실제 수익 데이터 연결은 다음 단계). 바깥으로 아무것도 보내지 않습니다.
(function () {
  'use strict';
  if (typeof document === 'undefined') return;

  const NS = 'http://www.w3.org/2000/svg';
  const KEYS = ['heading', 'sample', 'tabs', 'idea', 'ring', 's1', 's2', 's3', 'remaining', 'total', 'foot'];
  const STORE = 'watson.hud.rev';
  const SPEED = 36, GAP = [30, 30, 38, 48];
  const IDEAS = ['목표를 향해 수익이 차오르는 순간을 추적합니다.', '세 줄기 수익이 하나로 모여 월간 유입이 됩니다.'];

  let layer = null, els = {}, opts = null, mode = 1, isOpen = false, raf = 0, suppress = false, beams = [], ORB = [], bar = null, val = null;
  const reduce = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function h(tag, attrs, html) { const e = document.createElement(tag); for (const k in attrs || {}) e.setAttribute(k, attrs[k]); if (html != null) e.innerHTML = html; return e; }
  function mk(tag, attrs, parent) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent.appendChild(e); return e; }

  // ---------- 모양 ----------
  function injectStyle() {
    const css = `
.ops-rev{--rv-gold:#E0BE57;--rv-paper:#E8DCC0;--rv-muted:#ece6d6;--rv-green:#bfe0c6;--rv-red:#f3c0c4;--rv-shadow:0 1px 3px #000,0 0 8px #000,0 0 16px #090a0d;position:absolute;inset:0;z-index:40;pointer-events:none;color:var(--rv-paper);font-family:"Malgun Gothic","Apple SD Gothic Neo",sans-serif;font-size:14px;line-height:1.4}
.ops-rev[hidden]{display:none}
.ops-rev .rv-wires{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:3;overflow:visible}
.ops-rev .rv-core{fill:none;stroke:#e0be57;stroke-opacity:.4;stroke-width:1}
.ops-rev .rv-spark{fill:#fff3cf;filter:drop-shadow(0 0 3px #ffd96b) drop-shadow(0 0 7px #e0be57)}
.ops-rev .rv-node{fill:#14110a;stroke:#f5d77a;stroke-width:2.2;filter:drop-shadow(0 0 5px #e0be57)}
.ops-rev .rv-obj{position:absolute;left:0;top:0;z-index:4;pointer-events:auto;touch-action:none;-webkit-user-select:none;user-select:none;cursor:grab;text-shadow:var(--rv-shadow)}
.ops-rev .rv-obj:active{cursor:grabbing}.ops-rev .rv-obj.dragging{filter:brightness(1.3) drop-shadow(0 0 8px var(--rv-gold))}
.ops-rev .rv-obj:focus-visible{outline:1px dashed var(--rv-gold);outline-offset:4px}
.ops-rev .rv-heading{width:max-content}.ops-rev .rv-brand{color:var(--rv-gold);letter-spacing:.12em;font-size:12px;font-weight:600}
.ops-rev .rv-heading h2{font-weight:600;font-size:24px;letter-spacing:.04em;margin:3px 0;color:var(--rv-paper)}
.ops-rev .rv-period{color:var(--rv-muted);font-size:13px;font-weight:600}
.ops-rev .rv-sample{color:var(--rv-red);font-size:13px;font-weight:600;white-space:nowrap}
.ops-rev .rv-tabs{display:flex;gap:24px;white-space:nowrap}
.ops-rev .rv-tab{appearance:none;border:0;background:none;color:var(--rv-muted);font:inherit;font-size:14px;font-weight:600;padding:4px 2px;cursor:pointer;text-shadow:inherit}
.ops-rev .rv-tab[aria-selected=true]{color:var(--rv-gold);text-decoration:underline;text-underline-offset:7px}
.ops-rev .rv-idea{color:var(--rv-muted);font-size:13px;font-weight:600;white-space:nowrap}.ops-rev .rv-idea b{color:var(--rv-gold);margin-right:8px}
.ops-rev .rv-ring{width:280px;height:280px;transform:translate(-50%,-50%);z-index:2}
.ops-rev .rv-ring svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible;transition:opacity .5s}
.ops-rev .rv-line{fill:none;stroke:#f0d68acc;stroke-width:1.6}
.ops-rev .rv-dash{stroke-dasharray:2 9;animation:rv-turn 90s linear infinite;transform-origin:210px 210px}.ops-rev .rv-dash.rev{animation-direction:reverse;animation-duration:130s}
.ops-rev .rv-ticks{fill:none;stroke:#f0d68ae6;stroke-width:1.6}
.ops-rev .rv-target{fill:none;stroke:#e0be5766;stroke-width:7}
.ops-rev .rv-gauge{position:absolute;inset:0;pointer-events:none;animation:rv-breathe 3.6s ease-in-out 2.2s infinite;filter:drop-shadow(0 0 6px var(--rv-gold))}
.ops-rev .rv-bar{position:absolute;inset:0;border-radius:50%;--rvp:64%;background:conic-gradient(from 0deg,#8a6d1a99 0%,#e0be57cc calc(var(--rvp)*.55),#fff0b8 calc(var(--rvp) - .6%),#fff8dc var(--rvp),transparent var(--rvp));-webkit-mask:radial-gradient(circle closest-side,transparent 64.2%,#000 64.9%,#000 68.4%,transparent 69.1%);mask:radial-gradient(circle closest-side,transparent 64.2%,#000 64.9%,#000 68.4%,transparent 69.1%);animation:rv-fillbar 2.2s cubic-bezier(.2,.7,.2,1) both}
.ops-rev .rv-center{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;pointer-events:none}
.ops-rev .rv-center .lab{font-size:14px;font-weight:600;color:var(--rv-paper)}
.ops-rev .rv-center .val{animation:rv-breatheT 3.6s ease-in-out 2s infinite;font:34px/1.15 Georgia,serif;color:var(--rv-gold);font-variant-numeric:tabular-nums}
.ops-rev .rv-center .sub{font-size:13px;font-weight:600;color:#f4ecd9}
.ops-rev .rv-msvg{opacity:0}
.ops-rev .rv-merge{display:none;position:absolute;left:50%;top:50%;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:#fff3cf;box-shadow:0 0 10px #ffd96b,0 0 26px #e0be57,0 0 48px #c9a227;animation:rv-breathe 3.6s ease-in-out infinite}
.ops-rev .rv-msvg .rv-line{animation:rv-breathe 3.6s ease-in-out infinite}
.ops-rev .rv-mergecap{display:none;position:absolute;right:calc(50% + 16px);top:calc(50% - 30px);font-size:12px;font-weight:600;color:var(--rv-gold);white-space:nowrap}
.ops-rev .rv-cap{display:none}
.ops-rev .rv-source{color:var(--rv-paper);font-size:13px;white-space:nowrap}
.ops-rev .rv-source strong{display:block;font-weight:700}.ops-rev .rv-source .amt{font-weight:600}
.ops-rev .rv-source .st{color:var(--rv-green);font-size:12px;font-weight:600}.ops-rev .rv-source .st.wait{color:var(--rv-red)}
.ops-rev .rv-read{font-size:12px;font-weight:600;color:var(--rv-muted);white-space:nowrap}
.ops-rev .rv-read strong{display:block;color:var(--rv-gold);font:22px/1.2 Georgia,serif;font-variant-numeric:tabular-nums;transition:font-size .4s}
.ops-rev .rv-read .note{display:none;font-size:12px;color:var(--rv-gold)}
.ops-rev .rv-foot{display:flex;gap:40px;color:#efe9dc;font-size:12px;font-weight:600;white-space:nowrap}.ops-rev .rv-foot span:last-child{color:var(--rv-green)}
.ops-rev .rv-act{position:absolute;right:16px;bottom:56px;z-index:5;display:flex;gap:18px;pointer-events:auto}
.ops-rev .rv-act button{border:0;background:none;color:#f1ead9;font:600 12px "Malgun Gothic",sans-serif;cursor:pointer;text-shadow:var(--rv-shadow);padding:0}
.ops-rev.mode2 .rv-gauge{opacity:0!important;animation:none}
.ops-rev.mode2 .rv-ring svg:not(.rv-msvg),.ops-rev.mode2 .rv-center{opacity:0}
.ops-rev.mode2 .rv-msvg{opacity:1}
.ops-rev.mode2 .rv-merge,.ops-rev.mode2 .rv-mergecap{display:block}
.ops-rev.mode2 .rv-total strong{font-size:32px}.ops-rev.mode2 .rv-total .note{display:block}
@property --rvp{syntax:'<percentage>';inherits:false;initial-value:0%}
@keyframes rv-breathe{0%,100%{opacity:.7;filter:drop-shadow(0 0 3px #E0BE57)}50%{opacity:1;filter:drop-shadow(0 0 16px #ffd96b) brightness(1.2)}}
@keyframes rv-breatheT{0%,100%{opacity:.75;text-shadow:0 1px 3px #000,0 0 8px #000}50%{opacity:1;text-shadow:0 1px 3px #000,0 0 14px #ffd96b,0 0 26px #e0be57}}
@keyframes rv-fillbar{from{--rvp:0%}to{--rvp:64%}}
@keyframes rv-turn{to{transform:rotate(360deg)}}
@media(max-width:899px){
 .ops-rev .rv-heading h2{font-size:20px}.ops-rev .rv-sample{font-size:12px}.ops-rev .rv-tabs{gap:14px}.ops-rev .rv-tab{font-size:13px}
 .ops-rev .rv-idea{display:none}
 .ops-rev .rv-ring{width:150px;height:150px}
 .ops-rev .rv-center .lab{font-size:12px}.ops-rev .rv-center .val{font-size:20px}.ops-rev .rv-center .sub{display:none}
 .ops-rev .rv-cap{display:block;position:absolute;left:50%;top:100%;transform:translateX(-50%);margin-top:2px;font-size:12px;font-weight:600;color:#f4ecd9;white-space:nowrap;text-shadow:var(--rv-shadow)}
 .ops-rev.mode2 .rv-cap{opacity:0}
 .ops-rev .rv-source{font-size:12px}.ops-rev .rv-read strong{font-size:21px}.ops-rev.mode2 .rv-total strong{font-size:25px}
 .ops-rev.mode2 .rv-mergecap,.ops-rev.mode2 .rv-total .note{display:none}
 .ops-rev .rv-foot{display:none}
 .ops-rev .rv-act{bottom:auto;top:var(--rvActTop,60px)}
}
@media(prefers-reduced-motion:reduce){.ops-rev *{animation:none!important;transition:none!important}.ops-rev .rv-gauge,.ops-rev .rv-center .val,.ops-rev .rv-merge{opacity:.85}.ops-rev .rv-bar{--rvp:64%}}
`;
    const st = h('style', { id: 'watsonRevStyle' }); st.textContent = css; document.head.append(st);
  }

  // ---------- 만들기 ----------
  function build() {
    injectStyle();
    layer = h('section', { class: 'ops-rev', hidden: '', 'aria-label': '상업 자동화 수익 궤도 (예시 숫자)' });
    layer.innerHTML = `
<svg class="rv-wires" aria-hidden="true"><defs></defs><g class="rv-beams"></g><g class="rv-sparks"></g><g class="rv-nodes"></g></svg>
<header class="rv-obj rv-heading" data-key="heading" tabindex="0"><div class="rv-brand">작전실　/　자동화 성과</div><h2>수익 궤도 추적</h2><div class="rv-period">월간 기록　·　예시</div></header>
<div class="rv-obj rv-sample" data-key="sample" tabindex="0">표시된 금액과 수치는 모두 예시 숫자입니다</div>
<nav class="rv-obj rv-tabs" data-key="tabs" tabindex="0" role="tablist" aria-label="수익 관측 방식"><button class="rv-tab" role="tab" type="button" aria-selected="true">안 1　목표 중력</button><button class="rv-tab" role="tab" type="button" aria-selected="false">안 2　광속 유입</button></nav>
<div class="rv-obj rv-idea" data-key="idea" tabindex="0"><b>관측 관점</b><span class="rv-ideatext">${IDEAS[0]}</span></div>
<div class="rv-obj rv-ring" data-key="ring" tabindex="0" aria-label="목표 도달률 64% (예시)">
 <svg viewBox="0 0 420 420" aria-hidden="true"><circle class="rv-line" cx="210" cy="210" r="200"/><circle class="rv-line rv-dash rev" cx="210" cy="210" r="186"/><circle class="rv-line" cx="210" cy="210" r="170" opacity=".7"/><g class="rv-ticks"><path d="M210 2v14 M210 404v14 M2 210h14 M404 210h14 M63 63l10 10 M347 347l10 10 M357 63l-10 10 M73 347l-10 10"/></g><circle class="rv-line rv-dash" cx="210" cy="210" r="158"/><g class="rv-orbits"></g><circle class="rv-target" cx="210" cy="210" r="140"/></svg>
 <div class="rv-gauge"><div class="rv-bar"></div></div><div class="rv-center"><div class="lab">목표 도달률</div><div class="val">64%</div><div class="sub">임시 목표 ₩2,000,000</div></div>
 <svg class="rv-msvg" viewBox="0 0 420 420" aria-hidden="true"><circle class="rv-line" cx="210" cy="210" r="70" opacity=".6"/><g class="rv-morbit"></g></svg><div class="rv-merge"></div><div class="rv-mergecap">세 줄기 합류</div><div class="rv-cap">임시 목표 ₩2,000,000</div>
</div>
<div class="rv-obj rv-source" data-key="s1" tabindex="0"><strong>수익원 1</strong><span class="amt">₩640,000</span><span class="st">　입금 완료</span></div>
<div class="rv-obj rv-source" data-key="s2" tabindex="0"><strong>수익원 2</strong><span class="amt">₩384,000</span><span class="st">　입금 완료</span></div>
<div class="rv-obj rv-source" data-key="s3" tabindex="0"><strong>수익원 3</strong><span class="amt">₩260,000</span><span class="st wait">　정산 대기</span></div>
<div class="rv-obj rv-read" data-key="remaining" tabindex="0">목표까지 남은 거리<strong>₩716,000</strong></div>
<div class="rv-obj rv-read rv-total" data-key="total" tabindex="0">월간 유입<strong>₩1,284,000</strong><span class="note">세 수익원이 모인 값</span></div>
<footer class="rv-obj rv-foot" data-key="foot" tabindex="0"><span>상업 자동화　/　예시 숫자</span><span>작전실 기록　·　진행 중</span></footer>
<div class="rv-act"><button type="button" class="rv-reset">배치 초기화</button><button type="button" class="rv-close">닫기</button></div>`;
    els = Object.fromEntries(KEYS.map((k) => [k, layer.querySelector(`[data-key="${k}"]`)]));
    bar = layer.querySelector('.rv-bar'); val = layer.querySelector('.rv-center .val');

    // 선과 점
    const beamG = layer.querySelector('.rv-beams'), sparkG = layer.querySelector('.rv-sparks'), nodeG = layer.querySelector('.rv-nodes');
    beams = [0, 1, 2, 3].map((i) => ({
      core: mk('path', { class: 'rv-core' }, beamG),
      sp: Array.from({ length: 24 }, () => mk('circle', { class: 'rv-spark', r: '1.9' }, sparkG)),
      node: i ? mk('circle', { class: 'rv-node', r: '5.5' }, nodeG) : null,
    }));
    // 링 둘레 점: 바깥 두 링은 드문드문(서로 반대로), 안 2 합류점 둘레는 촘촘
    const orbG = layer.querySelector('.rv-orbits'), morbG = layer.querySelector('.rv-morbit');
    ORB = [{ r: 200, dir: 1, gap: 70, g: orbG }, { r: 170, dir: -1, gap: 70, g: orbG }, { r: 70, dir: 1, gap: 34, g: morbG }]
      .map((o) => ({ ...o, dots: Array.from({ length: 40 }, () => mk('circle', { class: 'rv-spark' }, o.g)) }));

    // 끌어 옮기기
    for (const k of KEYS) {
      const el = els[k];
      el.addEventListener('pointerdown', (e) => {
        if (e.button != null && e.button > 0) return;
        const start = { x: e.clientX, y: e.clientY }, orig = pos(el); let moved = false;
        const move = (ev) => {
          const dx = ev.clientX - start.x, dy = ev.clientY - start.y;
          if (!moved && Math.hypot(dx, dy) > 4) { moved = true; try { el.setPointerCapture(e.pointerId); } catch { /* 없음 */ } el.classList.add('dragging'); }
          if (moved) { place(el, { x: orig.x + dx, y: orig.y + dy }); drawLines(); }
        };
        const up = () => { el.classList.remove('dragging'); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); if (moved) { save(); if (k === 'tabs') suppress = true; } drawLines(); };
        el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
      });
      el.addEventListener('keydown', (e) => {
        const d = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[e.key];
        if (d) { e.preventDefault(); e.stopPropagation(); const p = pos(el); place(el, { x: p.x + d[0], y: p.y + d[1] }); save(); drawLines(); }
      });
    }
    els.tabs.addEventListener('click', (e) => { if (suppress) { e.preventDefault(); e.stopImmediatePropagation(); suppress = false; } }, true);
    const tabs = [...layer.querySelectorAll('.rv-tab')];
    tabs.forEach((b, i) => b.addEventListener('click', () => setMode(i + 1)));
    layer.querySelector('.rv-reset').addEventListener('click', () => { try { localStorage.removeItem(STORE); } catch { /* 없음 */ } layout(); });
    layer.querySelector('.rv-close').addEventListener('click', () => { close(); if (opts && opts.onClose) opts.onClose(); });
    let rt = 0;
    window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (isOpen) layout(); }, 140); });
    return layer;
  }

  function setMode(m) {
    const was = mode; mode = m;
    if (m === 1 && was !== 1) fillGauge();
    layer.querySelectorAll('.rv-tab').forEach((t, j) => t.setAttribute('aria-selected', String(j === m - 1)));
    layer.classList.toggle('mode2', m === 2);
    layer.querySelector('.rv-ideatext').textContent = IDEAS[m - 1];
    requestAnimationFrame(() => { for (const k of KEYS) place(els[k], pos(els[k])); drawLines(); });
  }

  // ---------- 자리 ----------
  function core() {
    const c = opts && opts.core ? opts.core() : null;
    if (c && c.D) return { x: c.cx, y: c.cy, r: c.D / 2 };
    const d = Math.min(innerHeight * 0.53, innerWidth - 32); return { x: innerWidth / 2, y: innerHeight / 2, r: d / 2 };
  }
  function topLimit() { const t = opts && opts.top ? opts.top() : 0; return Math.max(8, (t || 0) + 8); }
  function defaults() {
    const w = innerWidth, hh = innerHeight, W = core(), T = topLimit();
    if (w < 900) {
      const b = W.y + W.r;
      return { heading: [16, T], sample: [16, T + 74], tabs: [16, T + 96], idea: [16, T + 130], ring: [w - 91, b + 63], s1: [16, b + 7], s2: [16, b + 55], s3: [16, b + 103], remaining: [16, hh - 74], total: [w - 170, hh - 74], foot: [16, hh - 26] };
    }
    const x = Math.max(W.x + W.r + 18, w - 464), s = (hh - T) / 900, Y = (y) => T + y * s;
    return { heading: [x, Y(0)], sample: [x, Y(92)], tabs: [x, Y(122)], idea: [x, Y(168)], ring: [w - 170, Y(430)], s1: [x, Y(230)], s2: [x, Y(560)], s3: [w - 280, Y(610)], remaining: [x, Y(700)], total: [w - 200, Y(700)], foot: [x, hh - 92] };
  }
  function pos(el) { return { x: parseFloat(el.style.left) || 0, y: parseFloat(el.style.top) || 0 }; }
  function setp(el, p) { el.style.left = p.x + 'px'; el.style.top = p.y + 'px'; }
  function inScreen(el) {
    const r = el.getBoundingClientRect(), p = pos(el), T = el === els.ring ? 4 : topLimit();
    setp(el, { x: p.x + Math.max(16 - r.left, Math.min(0, innerWidth - 16 - r.right)), y: p.y + Math.max(T - r.top, Math.min(0, innerHeight - 4 - r.bottom)) });
  }
  function hitsWatson(el) {
    const r = el.getBoundingClientRect(), W = core();
    if (el === els.ring) { const c = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; return Math.hypot(c.x - W.x, c.y - W.y) < W.r + 8 + r.width / 2; }
    const nx = Math.max(r.left, Math.min(W.x, r.right)), ny = Math.max(r.top, Math.min(W.y, r.bottom));
    return Math.hypot(nx - W.x, ny - W.y) < W.r + 8;
  }
  // 화면 안에 두고, 왓슨 원 위에 놓이면 원 밖 가까운 자리로 밀어냄
  function place(el, p) {
    setp(el, p); inScreen(el); if (!hitsWatson(el)) return;
    const W = core(), r = el.getBoundingClientRect(), c = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    let dx = c.x - W.x, dy = c.y - W.y, d = Math.hypot(dx, dy); if (d < 1) { dx = 1; dy = 0; d = 1; }
    const o = pos(el);
    for (let s = 4; s < 900; s += 4) { setp(el, { x: o.x + dx / d * s, y: o.y + dy / d * s }); if (!hitsWatson(el)) break; }
    inScreen(el);
  }
  function save() { const data = {}; for (const k of KEYS) data[k] = pos(els[k]); try { localStorage.setItem(STORE, JSON.stringify(data)); } catch { /* 저장 못 해도 됨 */ } }
  function saved() { try { const s = JSON.parse(localStorage.getItem(STORE) || 'null'); return s && typeof s === 'object' ? s : null; } catch { return null; } }
  function layout() {
    if (!layer) return;
    const s = saved(), d = defaults();
    for (const k of KEYS) { const p = s && s[k]; place(els[k], p && Number.isFinite(p.x) && Number.isFinite(p.y) ? p : { x: d[k][0], y: d[k][1] }); }
    layer.style.setProperty('--rvActTop', `${Math.round(topLimit())}px`);
    drawLines(); if (reduce()) sparks(0);
  }

  // ---------- 선 ----------
  function unit(v) { const d = Math.hypot(v.x, v.y) || 1; return { x: v.x / d, y: v.y / d }; }
  function anchor(el, c) { const r = el.getBoundingClientRect(), x = Math.max(r.left, Math.min(c.x, r.right)), y = Math.max(r.top, Math.min(c.y, r.bottom)), u = unit({ x: c.x - x, y: c.y - y }); return { x: x + u.x * 8, y: y + u.y * 8 }; }
  const P = (p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
  function setBeam(b, A, E, on) {
    b.core.setAttribute('d', on ? `M${P(A)} L${P(E)}` : 'M0 0');
    b.core.style.display = on ? '' : 'none'; b.sp.forEach((x) => { x.style.display = on ? '' : 'none'; });
    if (b.node) { b.node.setAttribute('cx', A.x); b.node.setAttribute('cy', A.y); }
  }
  function drawLines() {
    if (!layer || !isOpen) return;
    const rr = els.ring.getBoundingClientRect(), c = { x: rr.left + rr.width / 2, y: rr.top + rr.height / 2 }, rp = rr.width * 140 / 420;
    const A = ['s1', 's2', 's3'].map((k) => anchor(els[k], c));
    if (mode === 1) {
      // 안 1: 수익원 → 목표 게이지 막대
      A.forEach((a, i) => { const u = unit({ x: a.x - c.x, y: a.y - c.y }); setBeam(beams[i + 1], a, { x: c.x + u.x * rp, y: c.y + u.y * rp }, true); });
      setBeam(beams[0], c, c, false);
    } else {
      // 안 2: 세 줄기 → 합류점 → 월간 유입
      const tr = els.total.getBoundingClientRect(), O = { x: tr.right - 24, y: tr.top - 6 };
      A.forEach((a, i) => setBeam(beams[i + 1], a, c, true));
      setBeam(beams[0], c, O, true);
    }
  }
  // 점: 거리와 상관없이 같은 속도(px/초). 금액이 클수록 간격이 촘촘
  function sparks(t) {
    const run = t / 1000 * SPEED;
    beams.forEach((b, i) => {
      if (b.core.style.display === 'none') return;
      const L = b.core.getTotalLength(), g = GAP[i], off = run % g;
      b.sp.forEach((s, j) => {
        const d = off + j * g; if (d > L) { s.style.display = 'none'; return; }
        s.style.display = ''; const p = b.core.getPointAtLength(d);
        s.setAttribute('cx', p.x); s.setAttribute('cy', p.y); s.setAttribute('opacity', (Math.min(1, d / 14) * Math.min(1, (L - d) / 14)).toFixed(2));
      });
    });
    const sc = els.ring.getBoundingClientRect().width / 420 || 1;
    ORB.forEach((o) => {
      const full = 2 * Math.PI * o.r * sc, n = Math.max(6, Math.round(full / o.gap)), gap = full / n, off = run % gap;
      o.dots.forEach((s, j) => {
        if (j >= n) { s.style.display = 'none'; return; }
        s.style.display = ''; const a = o.dir * (off + j * gap) / (o.r * sc) - Math.PI / 2;
        s.setAttribute('cx', 210 + o.r * Math.cos(a)); s.setAttribute('cy', 210 + o.r * Math.sin(a)); s.setAttribute('r', (1.9 / sc).toFixed(2));
      });
    });
  }
  function tick(t) { if (!isOpen) { raf = 0; return; } sparks(t); raf = requestAnimationFrame(tick); }

  // 게이지 차오름: 막대 0→64%, 숫자도 함께
  function fillGauge() {
    if (reduce()) { val.textContent = '64%'; return; }
    bar.style.animation = 'none'; void bar.offsetWidth; bar.style.animation = '';
    const t0 = performance.now(), D = 2200;
    const step = (n) => { const k = Math.min(1, (n - t0) / D), e = 1 - Math.pow(1 - k, 3); val.textContent = Math.round(64 * e) + '%'; if (k < 1 && isOpen) requestAnimationFrame(step); else if (k >= 1) val.textContent = '64%'; };
    requestAnimationFrame(step);
  }

  // ---------- 바깥 창구 ----------
  function mount(root, o) { opts = o || {}; if (!layer) build(); if (layer.parentNode !== root) root.append(layer); }
  function open() {
    if (!layer) return false;
    isOpen = true; layer.hidden = false;
    layout(); fillGauge();
    if (!reduce() && !raf) raf = requestAnimationFrame(tick);
    return true;
  }
  function close() { if (!layer) return false; const was = isOpen; isOpen = false; layer.hidden = true; if (raf) { cancelAnimationFrame(raf); raf = 0; } return was; }
  function resetPlaces() { try { localStorage.removeItem(STORE); } catch { /* 없음 */ } if (isOpen) layout(); }
  window.WatsonRevenue = { mount, open, close, isOpen: () => isOpen, layout: () => { if (isOpen) layout(); }, resetPlaces, _state: () => ({ open: isOpen, mode, pos: Object.fromEntries(KEYS.map((k) => [k, pos(els[k] || document.body)])) }) };
})();

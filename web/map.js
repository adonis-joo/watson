// 왓슨 작전실(데이터 맵) — 주인 화면의 기본 모양 (2026-12-03)
// - 메뉴 없이 판(패널)들이 떠 있는 지도입니다. 음성·글자 명령과 손가락 동작으로 다룹니다.
// - 데이터는 index.html 이 넘겨 주는 창구(api)에서만 읽습니다. 이 파일은 바깥으로 아무것도 보내지 않습니다.
//   (음성 인식은 브라우저 기능입니다. 크롬은 소리를 구글 서버에서 글자로 바꿉니다.)
// - 외부 라이브러리 없음. CSP: 이 파일은 script-src 'self' 로 읽히고, 스타일은 <style> 로 넣습니다(style-src 'unsafe-inline').
// - 색: 셜록 홈즈의 빅토리아 시대 런던 — 안개 낀 밤 먹색, 가스등 황동, 양피지, 베이커가 221B 문의 버건디, 녹청.
// - 첫 화면(2026-12-03): 위 가운데 시계 + 'watson' 큰 원 + 별·성운 배경만 보입니다. 판·버튼은 완전히 숨김.
//   원 누르기 · 빈 곳 밀기/두 번 누르기 · 휠/꼬집기 · 스페이스(듣기) · Esc 로 작전실이 열립니다. "첫 화면" 버튼·말로 돌아갑니다.
(function () {
  'use strict';
  if (typeof document === 'undefined') return;

  // ---------- 작은 도구 ----------
  const SVGNS = 'http://www.w3.org/2000/svg';
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (const kid of kids.flat(Infinity)) {
      if (kid == null || kid === false) continue;
      el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }
  function S(tag, attrs, ...kids) {
    const el = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v != null) el.setAttribute(k, String(v));
    for (const kid of kids.flat(Infinity)) if (kid != null) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    return el;
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const fmt = (n) => Number(n).toLocaleString('ko-KR');
  const WD = '일월화수목금토';
  const p2 = (n) => String(n).padStart(2, '0');
  const toDate = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
  const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
  const hm = (t) => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
  const hash01 = (str) => {
    let x = 2166136261; for (const c of String(str)) { x ^= c.charCodeAt(0); x = Math.imul(x, 16777619); }
    x ^= x >>> 16; x = Math.imul(x, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16;
    return (x >>> 0) / 4294967296;
  };
  const hasBatchim = (w) => { const c = String(w).charCodeAt(String(w).length - 1); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0; };
  const eul = (w) => `${w}${hasBatchim(w) ? '을' : '를'}`;
  const RM = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  const store = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* 저장 못 해도 됨 */ } } };

  // ---------- 상태 ----------
  let api = null, built = false, visible = false, seenData = null, firstFit = false;
  let root, fog, ctx, stage, world, linksSvg, coreEl, topHud, botHud, dock, capHeard, capSaid, micBtn, cmdInput, voiceBtn, lockBtn, outBtn, updEl, exEl, homeBtn, clockEl;
  let intro = true, inputHold = 0; // intro: 첫 화면(시계·원·배경만). inputHold: 첫 화면에서 열린 직후 휠·꼬집기 무시
  const cam = { x: 0, y: 0, s: 1 };
  let camAnim = null, raf = 0, lastT = 0, dpr = 1, vw = 0, vh = 0, layoutMode = 'wide';
  const panels = new Map();
  const core = { id: 'core', x: 0, y: 0, rx: 0, ry: 0, w: 300, h: 300, gone: false };
  let links = [];
  let zTop = 10, hotId = null;

  // ---------- 판 목록 ----------
  const DEFS = [
    { id: 'schedule', en: 'TIMEPIECE', ko: '일정', view: 'schedule', w: 450, build: pSchedule },
    { id: 'ideas', en: 'MIND PALACE', ko: '생각 지도', view: 'ideas', w: 430, build: pIdeas },
    { id: 'tasks', en: 'OPEN CASES', ko: '할 일', view: 'tasks', w: 450, build: pTasks },
    { id: 'production', en: 'THE WORKS', ko: '생산 현황', view: 'production', w: 410, build: pProduction, example: true },
    { id: 'channel', en: 'THE GAZETTE', ko: '숏폼 채널', view: 'sf-stats', w: 410, build: pChannel, example: true },
    { id: 'equipment', en: 'MACHINERY', ko: '설비', view: 'equipment', w: 400, build: pEquipment, example: true },
    { id: 'brief', en: 'DAILY BRIEF', ko: '오늘 브리핑', view: 'today', w: 450, build: pBrief },
    { id: 'study', en: 'STUDIES', ko: '학습', view: 'study', w: 400, build: pStudy },
  ];
  // 넓은 화면: 왓슨을 가운데 둔 벌집 모양. 좁은 세로 화면: 한 줄로 내려가며 지그재그.
  const JIT = { schedule: [30, 34], ideas: [0, -46], tasks: [-26, 28], production: [-44, 0], channel: [44, 12], equipment: [34, -18], brief: [0, 6], study: [-34, -26] };
  const TALL = ['brief', 'schedule', 'tasks', 'production', 'equipment', 'channel', 'study', 'ideas'];
  const CROSS = [['schedule', 'tasks'], ['production', 'equipment'], ['ideas', 'study'], ['brief', 'schedule'], ['brief', 'tasks'], ['channel', 'ideas'], ['equipment', 'brief']];

  // ---------- 글자 (잠긴 문구는 풀렸을 때만) ----------
  function tx(v, lockedLabel) {
    const t = api ? api.text(v) : '';
    if (t === null) return h('button', { class: 'ops-lock', type: 'button', title: '잠긴 문구 — 눌러서 잠금 풀기', onclick: (e) => { e.stopPropagation(); api.openUnlock(); } }, '잠김 · ', lockedLabel || '잠긴 문구');
    return t;
  }
  const plain = (v, fb) => { const t = api ? api.text(v) : ''; return t === null ? (fb || '잠긴 문구') : t; };

  // ---------- 작은 그림 도구 ----------
  function gauge(pct, size, center, sub, opts = {}) {
    const r = 40, c = 2 * Math.PI * r, p = clamp(pct, 0, 100);
    const svg = S('svg', { viewBox: '-50 -50 100 100', width: size, height: size, class: 'ops-gauge' + (opts.cls ? ' ' + opts.cls : ''), role: 'img', 'aria-label': opts.label || `${Math.round(p)}%` });
    svg.append(S('circle', { r, class: 'g-bg' }));
    for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; svg.append(S('line', { x1: Math.cos(a) * 46, y1: Math.sin(a) * 46, x2: Math.cos(a) * 48.5, y2: Math.sin(a) * 48.5, class: 'g-tick' })); }
    svg.append(S('circle', { r, class: 'g-fg', 'stroke-dasharray': `${(c * p) / 100} ${c}`, transform: 'rotate(-90)' }));
    if (opts.target != null) { const a = (clamp(opts.target, 0, 100) / 100) * Math.PI * 2 - Math.PI / 2; svg.append(S('line', { x1: Math.cos(a) * 32, y1: Math.sin(a) * 32, x2: Math.cos(a) * 48, y2: Math.sin(a) * 48, class: 'g-tgt' })); }
    svg.append(S('text', { y: sub ? 3 : 7, 'text-anchor': 'middle', class: 'g-num' }, center));
    if (sub) svg.append(S('text', { y: 17, 'text-anchor': 'middle', class: 'g-sub' }, sub));
    return svg;
  }
  function columns(vals, labels, target, unit) {
    const W = 290, H = 52, max = Math.max(...vals, target || 0) * 1.08 || 1, bw = W / vals.length;
    const svg = S('svg', { viewBox: `0 0 ${W} ${H + 14}`, class: 'ops-cols', role: 'img', 'aria-label': `최근 ${vals.length}일 막대` });
    if (target) { const y = H - (target / max) * H; svg.append(S('line', { x1: 0, x2: W, y1: y, y2: y, class: 'c-tgt' })); }
    vals.forEach((v, i) => {
      const bh = (v / max) * H, last = i === vals.length - 1;
      svg.append(S('rect', { x: i * bw + bw * 0.22, y: H - bh, width: bw * 0.56, height: bh, class: last ? 'c-now' : 'c-bar', 'data-tip': `${labels[i]} ${fmt(v)}${unit}` }));
      svg.append(S('text', { x: i * bw + bw / 2, y: H + 12, 'text-anchor': 'middle', class: 'c-lab' }, labels[i]));
    });
    return svg;
  }
  function spark(vals, labels, unit) {
    const W = 290, H = 50, max = Math.max(...vals) * 1.12 || 1, step = W / (vals.length - 1);
    const pts = vals.map((v, i) => [i * step, H - (v / max) * H]);
    const svg = S('svg', { viewBox: `0 -4 ${W} ${H + 18}`, class: 'ops-spark', role: 'img', 'aria-label': `최근 ${vals.length}주 조회수 선` });
    svg.append(S('path', { d: `M0 ${H} L${pts.map((p) => p.join(' ')).join(' L')} L${W} ${H} Z`, class: 's-area' }));
    svg.append(S('polyline', { points: pts.map((p) => p.join(',')).join(' '), class: 's-line' }));
    pts.forEach((p, i) => svg.append(S('circle', { cx: p[0], cy: p[1], r: i === pts.length - 1 ? 4 : 2.2, class: i === pts.length - 1 ? 's-now' : 's-dot', 'data-tip': `${labels[i]} 주 ${fmt(vals[i])}${unit}` })));
    svg.append(S('text', { x: 0, y: H + 13, class: 'c-lab' }, labels[0]));
    svg.append(S('text', { x: W, y: H + 13, 'text-anchor': 'end', class: 'c-lab' }, labels[labels.length - 1]));
    return svg;
  }
  function hbars(rows, unit, max) {
    const m = max || Math.max(...rows.map((r) => r.value)) || 1;
    return h('ul', { class: 'ops-hbars' }, rows.map((r) => h('li', { 'data-tip': `${r.label} ${fmt(r.value)}${unit}` },
      h('span', { class: 'hb-n' }, r.label),
      h('span', { class: 'hb-b' }, h('i', { style: `width:${clamp((r.value / m) * 100, 2, 100)}%` })),
      h('span', { class: 'hb-v num' }, fmt(r.value)))));
  }
  const exTag = () => h('span', { class: 'ops-tag ex', title: '연결 전이라 모양만 보여 드리는 예시 숫자입니다' }, '예시 숫자');
  const note = (t) => h('p', { class: 'ops-note' }, t);

  // ---------- 판 내용 ----------
  function pSchedule(d) {
    const all = d.schedule || [];
    const today = all.filter((x) => x.day === 'today'), tom = all.filter((x) => x.day === 'tomorrow');
    const now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes();
    const R = 90, ang = (m) => (m / 1440) * Math.PI * 2 - Math.PI / 2;
    const pt = (r, a) => [+(Math.cos(a) * r).toFixed(2), +(Math.sin(a) * r).toFixed(2)];
    const svg = S('svg', { viewBox: '-112 -112 224 224', class: 'ops-dial', role: 'img', 'aria-label': `오늘 일정 ${today.length}건을 24시간 시계에 표시` });
    svg.append(S('circle', { r: 106, class: 'd-rim' }), S('circle', { r: R + 10, class: 'd-ring' }), S('circle', { r: R - 18, class: 'd-ring thin' }));
    for (let i = 0; i < 96; i++) {
      const a = (i / 96) * Math.PI * 2 - Math.PI / 2, big = i % 24 === 0, mid = i % 4 === 0;
      const [x1, y1] = pt(R + 10, a), [x2, y2] = pt(R + 10 - (big ? 10 : mid ? 6 : 3), a);
      svg.append(S('line', { x1, y1, x2, y2, class: big ? 'd-tick big' : mid ? 'd-tick' : 'd-tick fine' }));
    }
    [['0', 0], ['6', 360], ['12', 720], ['18', 1080]].forEach(([t, m]) => { const [x, y] = pt(R - 30, ang(m)); svg.append(S('text', { x, y: y + 4, 'text-anchor': 'middle', class: 'd-lab' }, t)); });
    for (const e of today) {
      const title = plain(e.title, '잠긴 일정');
      if (e.start === '종일') { svg.append(S('circle', { r: R + 3, class: `d-allday ${e.scope || ''}`, 'data-tip': `종일 ${title}` })); continue; }
      const s0 = hm(e.start); if (s0 == null) continue;
      let s1 = hm(e.end); if (s1 == null || s1 <= s0) s1 = s0 + 30; s1 = Math.max(s1, s0 + 20);
      const a0 = ang(s0), a1 = ang(Math.min(s1, 1439)), [x0, y0] = pt(R - 4, a0), [x1, y1] = pt(R - 4, a1);
      svg.append(S('path', { d: `M${x0} ${y0} A${R - 4} ${R - 4} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1} ${y1}`, class: `d-ev ${e.scope === 'company' ? 'co' : 'me'}${s1 < nowMin ? ' past' : ''}`, 'data-tip': `${e.start}${e.end ? '–' + e.end : ''} ${title}` }));
    }
    const [hx0, hy0] = pt(30, ang(nowMin)), [hx1, hy1] = pt(R + 6, ang(nowMin));
    svg.append(S('line', { x1: hx0, y1: hy0, x2: hx1, y2: hy1, class: 'd-hand' }), S('circle', { cx: hx1, cy: hy1, r: 3.2, class: 'd-pin' }));
    svg.append(S('text', { y: 6, 'text-anchor': 'middle', class: 'd-num' }, String(today.length)), S('text', { y: 24, 'text-anchor': 'middle', class: 'd-cap' }, '오늘 일정'));
    const left = today.filter((e) => e.start === '종일' || (hm(e.end) ?? (hm(e.start) ?? 0) + 30) >= nowMin);
    const list = left.length
      ? h('ul', { class: 'ops-list' }, left.slice(0, 3).map((e) => h('li', null, h('span', { class: 'k num' }, e.start), h('span', { class: 't' }, tx(e.title, '잠긴 일정')), e.changed ? h('span', { class: 'ops-tag' }, '바뀜') : null)))
      : note(today.length ? '오늘 남은 일정이 없습니다.' : '오늘 일정이 없습니다.');
    const firstTom = tom.find((e) => hm(e.start) != null);
    return [h('div', { class: 'ops-split' }, h('div', { class: 'ops-center' }, svg),
      h('div', { class: 'ops-grow' }, h('div', { class: 'ops-sub first' }, h('span', { class: 'ops-en' }, 'NEXT'), h('b', null, '남은 일정')), list,
        note(tom.length ? `내일 ${tom.length}건${firstTom ? ` · 첫 일정 ${firstTom.start}` : ''}` : '내일 일정 없음')))];
  }

  function pTasks(d) {
    const base = toDate((d.today && d.today.date) || todayIso());
    const items = (d.tasks || []).map((t) => ({ t, diff: t.due ? Math.round((toDate(t.due) - base) / 86400000) : null }));
    const svg = S('svg', { viewBox: '-112 -112 224 224', class: 'ops-radar', role: 'img', 'aria-label': `할 일 ${items.length}건을 마감까지 남은 날로 표시` });
    [[26, '오늘'], [52, '3일'], [78, '7일'], [102, '나중']].forEach(([r, t]) => {
      svg.append(S('circle', { r, class: 'r-ring' }));
      svg.append(S('text', { x: 4, y: -r + 10, class: 'r-lab' }, t));
    });
    svg.append(S('line', { x1: -104, y1: 0, x2: 104, y2: 0, class: 'r-axis' }), S('line', { x1: 0, y1: -104, x2: 0, y2: 104, class: 'r-axis' }));
    svg.append(S('g', { class: 'r-sweep' }, S('path', { d: 'M0 0 L102 0 A102 102 0 0 0 78.1 -65.6 Z', class: 'r-wedge' }), S('line', { x1: 0, y1: 0, x2: 102, y2: 0, class: 'r-edge' })));
    for (const { t, diff } of items) {
      const j = hash01(t.id || t.title);
      const r = diff == null ? 90 + j * 8 : diff < 0 ? 10 + j * 8 : diff === 0 ? 18 + j * 6 : diff <= 3 ? 30 + (diff / 3) * 18 : diff <= 7 ? 56 + ((diff - 3) / 4) * 18 : 84 + j * 6;
      const a = j * Math.PI * 2, x = Math.cos(a) * r, y = Math.sin(a) * r;
      const cls = diff != null && diff <= 0 ? 'hot' : diff != null && diff <= 3 ? 'warm' : '';
      const due = diff == null ? '기한 없음' : diff < 0 ? '기한 지남' : diff === 0 ? '오늘 마감' : `D-${diff}`;
      const g = S('g', { class: `r-dot ${cls}`, 'data-tip': `${due} · ${plain(t.title)}` });
      if (cls === 'hot') g.append(S('circle', { cx: x, cy: y, r: 9, class: 'r-pulse' }));
      g.append(S('circle', { cx: x, cy: y, r: cls ? 4.6 : 3.6 }));
      svg.append(g);
    }
    const urgent = items.filter((x) => x.diff != null && x.diff <= 0).length, soon = items.filter((x) => x.diff != null && x.diff > 0 && x.diff <= 3).length;
    const top = [...items].sort((a, b) => (a.diff ?? 999) - (b.diff ?? 999)).slice(0, 4);
    return [h('div', { class: 'ops-split' },
      h('div', { class: 'ops-center' }, svg),
      h('div', { class: 'ops-grow' },
      h('div', { class: 'ops-stats' },
        h('div', { class: urgent ? 'warn' : '' }, h('b', { class: 'num' }, urgent), h('span', null, '지남·오늘')),
        h('div', null, h('b', { class: 'num' }, soon), h('span', null, '3일 안')),
        h('div', null, h('b', { class: 'num' }, items.length), h('span', null, '전체'))),
      top.length ? h('ul', { class: 'ops-list' }, top.map(({ t, diff }) => h('li', null,
        h('span', { class: 'k num' + (diff != null && diff <= 0 ? ' warn' : '') }, diff == null ? '—' : diff < 0 ? '지남' : diff === 0 ? '오늘' : diff === 1 ? '내일' : `D-${diff}`),
        h('span', { class: 't' }, tx(t.title))))) : note('할 일이 없습니다.')))];
  }

  function pBrief(d) {
    const t = d.today || {};
    const dt = toDate(t.date || todayIso());
    const lines = (t.morning && t.morning.lines) || [];
    const limit = t.alertLimit || 3;
    const alerts = (t.alerts || []).slice(0, limit);
    return [
      h('p', { class: 'ops-date serif' }, `${dt.getFullYear()}년 ${dt.getMonth() + 1}월 ${dt.getDate()}일 ${WD[dt.getDay()]}요일`),
      lines.length ? h('ol', { class: 'ops-brief' }, lines.slice(0, 5).map((l) => h('li', null, tx(l)))) : note(`아침 요약은 ${(t.morning && t.morning.at) || '07:30'}에 채워집니다.`),
      h('div', { class: 'ops-sub' }, h('span', { class: 'ops-en' }, 'URGENT'), h('b', null, '바로 알림'), h('span', { class: 'num ops-count' }, `${alerts.length}/${limit}`)),
      alerts.length ? h('ul', { class: 'ops-list' }, alerts.map((a) => h('li', null, h('span', { class: 'k num' }, a.at), h('span', { class: 't' }, a.kind ? h('span', { class: 'ops-tag' }, a.kind) : null, ' ', tx(a.text))))) : note('오늘 바로 알림이 아직 없습니다.'),
    ];
  }

  function pProduction(d) {
    const D = api.demo, vals = D.prod, today = vals[vals.length - 1];
    const base = toDate((d.today && d.today.date) || todayIso());
    const labels = vals.map((_, i) => { const x = new Date(base.getTime() - (vals.length - 1 - i) * 86400000); return `${x.getMonth() + 1}/${x.getDate()}`; });
    const rate = (today / D.prodTarget) * 100;
    return [
      h('div', { class: 'ops-row' },
        h('div', { class: 'ops-grow' }, h('div', { class: 'ops-big num' }, fmt(today), h('small', null, '개')), h('div', { class: 'ops-cap2' }, `오늘 생산량 · 목표 ${fmt(D.prodTarget)}개`)),
        gauge(rate, 78, `${Math.round(rate)}%`, '달성', { label: `목표 달성률 ${Math.round(rate)}%`, target: 100 })),
      columns(vals, labels, D.prodTarget, '개'),
      h('ul', { class: 'ops-plants' }, D.plants.map((p) => {
        const r = (p.v / p.t) * 100;
        return h('li', { 'data-tip': `${p.n} ${fmt(p.v)} / 목표 ${fmt(p.t)}개` },
          h('span', { class: 'hb-n' }, p.n),
          h('span', { class: 'hb-b' }, h('i', { class: r >= 100 ? 'ok' : '', style: `width:${clamp(r / 1.15, 2, 100)}%` }), h('em', { style: `left:${100 / 1.15}%` })),
          h('span', { class: 'hb-v num' + (r >= 100 ? ' ok' : '') }, `${Math.round(r)}%`));
      })),
      h('div', { class: 'ops-chips' }, h('span', null, '불량률 ', h('b', { class: 'num' }, `${D.defect}%`)), h('span', null, '가동률 ', h('b', { class: 'num' }, `${D.uptime}%`))),
    ];
  }

  function pEquipment() {
    const D = api.demo, stops = D.stops.slice(0, 4), total = D.stops.reduce((a, b) => a + b.value, 0);
    return [
      h('div', { class: 'ops-row' },
        gauge(D.uptime, 104, `${D.uptime}%`, '가동률', { label: `설비 가동률 ${D.uptime}%, 목표 ${D.uptimeTarget}%`, target: D.uptimeTarget, cls: D.uptime < D.uptimeTarget ? 'under' : '' }),
        h('div', { class: 'ops-grow' }, h('div', { class: 'ops-big num' }, total, h('small', null, '분')), h('div', { class: 'ops-cap2' }, `오늘 멈춘 시간 · 목표 가동률 ${D.uptimeTarget}%`))),
      h('div', { class: 'ops-sub' }, h('span', { class: 'ops-en' }, 'DOWNTIME'), h('b', null, '오래 멈춘 설비')),
      hbars(stops, '분'),
    ];
  }

  function pChannel() {
    const D = api.demo, v = D.views, last = v[v.length - 1], prev = v[v.length - 2];
    const up = ((last / prev - 1) * 100).toFixed(1);
    return [
      h('div', { class: 'ops-row' },
        h('div', { class: 'ops-grow' }, h('div', { class: 'ops-big num' }, fmt(last), h('small', null, '회')), h('div', { class: 'ops-cap2' }, `이번 주 조회수 · 지난주보다 ${up > 0 ? '+' : ''}${up}%`)),
        gauge((D.subs / D.subsTarget) * 100, 78, fmt(D.subs), '구독자', { label: `구독자 ${fmt(D.subs)}명, 목표 ${fmt(D.subsTarget)}명` })),
      spark(v, D.weeks, '회'),
      hbars(D.plats, '회'),
      note(`이번 주 올린 영상 ${D.uploads}개 / 목표 ${D.uploadsTarget}개`),
    ];
  }

  function pStudy(d) {
    const st = d.study || {}, goals = (st.goals || []).slice(0, 3), books = st.books || [];
    const reading = books.filter((b) => b.status !== '다 읽음').length;
    return [
      goals.length ? h('div', { class: 'ops-goals' }, goals.map((g) => h('div', { class: 'ops-goal', 'data-tip': `${g.title} · ${g.target || ''}` },
        gauge(g.progress || 0, 82, `${Math.round(g.progress || 0)}%`, g.kind || '', { label: `${g.title} ${g.progress || 0}%` }),
        h('span', null, g.title)))) : note('공부 목표가 아직 없습니다.'),
      h('div', { class: 'ops-chips' }, h('span', null, '읽는 책 ', h('b', { class: 'num' }, reading)), h('span', null, '다 읽음 ', h('b', { class: 'num' }, books.length - reading))),
      (st.log && st.log[0]) ? note(`최근: ${plain(st.log[0].text)}`) : (goals[0] && goals[0].note ? note(`오늘: ${plain(goals[0].note)}`) : null),
    ];
  }

  function pIdeas(d) {
    const idea = d.ideas || { nodes: [], edges: [] };
    const nodes = (idea.nodes || []).slice(0, 16), ids = new Set(nodes.map((n) => n.id));
    const edges = (idea.edges || []).filter(([a, b]) => ids.has(a) && ids.has(b));
    const W = 396, H = 128, out = [];
    const svg = S('svg', { viewBox: `0 0 ${W} ${H}`, class: 'ops-const', role: 'img', 'aria-label': `생각 ${nodes.length}개와 연결 ${edges.length}개` });
    for (let i = 0; i < 26; i++) svg.append(S('circle', { cx: (hash01('x' + i) * W).toFixed(1), cy: (hash01('y' + i) * H).toFixed(1), r: 0.8, class: 'k-star' }));
    if (nodes.length) {
      const deg = new Map(nodes.map((n) => [n.id, 0])); for (const [a, b] of edges) { deg.set(a, deg.get(a) + 1); deg.set(b, deg.get(b) + 1); }
      const center = nodes.find((n) => n.center) || [...nodes].sort((a, b) => deg.get(b.id) - deg.get(a.id))[0];
      const P = new Map(nodes.map((n, i) => [n.id, { x: W / 2 + Math.cos(i * 2.39) * (40 + (i % 3) * 22), y: H / 2 + Math.sin(i * 2.39) * (30 + (i % 3) * 12) }]));
      P.set(center.id, { x: W / 2, y: H / 2 });
      for (let it = 0; it < 160; it++) {
        for (const a of nodes) for (const b of nodes) {
          if (a === b) continue; const pa = P.get(a.id), pb = P.get(b.id); let dx = pa.x - pb.x, dy = pa.y - pb.y; const dd = Math.max(dx * dx + dy * dy, 25);
          const f = 900 / dd; pa.x += (dx / Math.sqrt(dd)) * f * 0.5; pa.y += (dy / Math.sqrt(dd)) * f * 0.3;
        }
        for (const [a, b] of edges) { const pa = P.get(a), pb = P.get(b); const dx = pb.x - pa.x, dy = pb.y - pa.y, dist = Math.hypot(dx, dy) || 1, f = (dist - 74) * 0.02; pa.x += (dx / dist) * f; pa.y += (dy / dist) * f; pb.x -= (dx / dist) * f; pb.y -= (dy / dist) * f; }
        for (const n of nodes) { const p = P.get(n.id); if (n === center) { p.x = W / 2; p.y = H / 2; continue; } p.x += (W / 2 - p.x) * 0.012; p.y += (H / 2 - p.y) * 0.012; p.x = clamp(p.x, 30, W - 30); p.y = clamp(p.y, 14, H - 22); }
      }
      for (const [a, b] of edges) { const pa = P.get(a), pb = P.get(b); svg.append(S('line', { x1: pa.x.toFixed(1), y1: pa.y.toFixed(1), x2: pb.x.toFixed(1), y2: pb.y.toFixed(1), class: 'k-edge' })); }
      for (const n of nodes) {
        const p = P.get(n.id), lab = [...plain(n.label)].slice(0, 7).join('') + ([...plain(n.label)].length > 7 ? '…' : '');
        svg.append(S('g', { class: 'k-node' + (n === center ? ' c' : '') + (n.scope === 'company' ? ' co' : ''), 'data-tip': plain(n.label) },
          S('circle', { cx: p.x.toFixed(1), cy: p.y.toFixed(1), r: n === center ? 6.5 : 3.8 }),
          S('text', { x: p.x.toFixed(1), y: (p.y + (n === center ? 19 : 14)).toFixed(1), 'text-anchor': 'middle' }, lab)));
      }
    }
    out.push(h('div', { class: 'ops-center' }, svg));
    if (!nodes.length) out.push(note('아직 이어진 생각이 없습니다.'));
    const memos = [...(d.memos || [])].sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 2);
    out.push(h('div', { class: 'ops-sub' }, h('span', { class: 'ops-en' }, 'NOTES'), h('b', null, '최근 메모')));
    out.push(memos.length ? h('ul', { class: 'ops-list' }, memos.map((m) => h('li', null, h('span', { class: 'ops-tag' }, m.category || '메모'), h('span', { class: 't' }, tx(m.text))))) : note('메모가 없습니다.'));
    const mt = (d.meetings || [])[0];
    if (mt) out.push(note(`최근 회의: ${plain(mt.title)} · 결정 ${(mt.decisions || []).length}건`));
    return out;
  }

  // ---------- 판 만들기 ----------
  function makePanel(def) {
    const el = h('section', { class: 'ops-panel' + (def.doc ? ' doc' : ''), 'data-id': def.id, tabindex: 0, 'aria-labelledby': `opsh-${def.id}`, style: `width:${def.w}px` });
    const head = h('header', { class: 'ops-ph' },
      h('span', { class: 'ops-en' }, def.en),
      h('h2', { id: `opsh-${def.id}` }, def.ko),
      def.example ? exTag() : null,
      h('button', { class: 'ops-x', type: 'button', title: def.doc ? '닫기' : '치우기 (아래 칸에서 다시 불러올 수 있습니다)', 'aria-label': `${def.ko} ${def.doc ? '닫기' : '치우기'}`, onclick: (e) => { e.stopPropagation(); toss(p, 0, -1.4); } }, '×'));
    const body = h('div', { class: 'ops-pb' + (def.doc ? ' ops-scroll' : '') });
    const foot = def.doc
      ? h('footer', { class: 'ops-pf' }, h('span', { class: 'ops-path' }, def.path || ''), h('button', { class: 'ops-more', type: 'button', onclick: (e) => { e.stopPropagation(); api.classic(def.viewId); } }, '목록 화면에서 열기 ›'))
      : def.view ? h('footer', { class: 'ops-pf' }, h('button', { class: 'ops-more', type: 'button', onclick: (e) => { e.stopPropagation(); openDoc(def.view); } }, '자세히 보기 ›')) : null;
    el.append(head, body, foot);
    const p = { id: def.id, def, el, body, x: 0, y: 0, hx: 0, hy: 0, rx: 0, ry: 0, w: def.w, h: 300, phase: hash01(def.id) * 6.28, gone: false, userMoved: false, doc: !!def.doc, vel: null };
    el.addEventListener('keydown', (e) => { if (e.target === el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); summon(p); } });
    world.append(el);
    panels.set(def.id, p);
    return p;
  }
  function fill(p) {
    const d = api && api.data();
    if (p.doc) return;
    if (!d) { p.body.replaceChildren(note('불러오는 중…')); return; }
    let kids;
    try { kids = p.def.build(d); } catch (e) { console.error('ops', p.id, e); kids = [note('이 판을 그리지 못했습니다.')]; }
    p.body.replaceChildren(...[].concat(kids).filter(Boolean));
  }
  function measure(p) { p.w = p.el.offsetWidth || p.def.w; p.h = p.el.offsetHeight || 300; }

  // ---------- 배치 ----------
  function layout(force) {
    const tall = vw < 560 || (vw < 820 && vh > vw * 1.1);
    const modeChanged = layoutMode !== (tall ? 'tall' : 'wide');
    layoutMode = tall ? 'tall' : 'wide';
    root.classList.toggle('tall', tall);
    for (const p of panels.values()) if (!p.doc) { p.el.style.width = `${tall ? 350 : p.def.w}px`; measure(p); }
    const home = {};
    if (!tall) {
      // 벌집 모양: 위·아래 가운데(생각 지도·브리핑), 대각선 네 칸, 맨 왼쪽·오른쪽(생산·채널). 가로로 긴 화면에 맞춤.
      const H = (id) => panels.get(id).h, W = (id) => panels.get(id).w, g = 40;
      const sideW = Math.max(W('schedule'), W('tasks'), W('equipment'), W('study'));
      const sideX = Math.max(W('ideas'), W('brief'), core.w) / 2 + g + sideW / 2;
      const farX = sideX + sideW / 2 + g + Math.max(W('production'), W('channel')) / 2;
      home.ideas = [0, -(core.h / 2 + g + H('ideas') / 2)];
      home.brief = [0, core.h / 2 + g + H('brief') / 2];
      home.schedule = [-sideX, -(H('schedule') / 2 + g / 2)];
      home.tasks = [sideX, -(H('tasks') / 2 + g / 2)];
      home.equipment = [-sideX, H('equipment') / 2 + g / 2];
      home.study = [sideX, H('study') / 2 + g / 2];
      home.production = [-farX, 0];
      home.channel = [farX, 0];
      for (const [id, [jx, jy]] of Object.entries(JIT)) { home[id][0] += jx * 0.4; home[id][1] += jy * 0.35; }
    } else {
      let y = core.h / 2 + 56;
      TALL.forEach((id, i) => { const p = panels.get(id); home[id] = [i % 2 ? 18 : -18, y + p.h / 2]; y += p.h + 58; });
    }
    for (const [id, [x, y]] of Object.entries(home)) {
      const p = panels.get(id); p.hx = x; p.hy = y;
      if (force || modeChanged || !p.userMoved) { p.x = x; p.y = y; p.userMoved = false; }
    }
    return modeChanged;
  }
  function areaBox() {
    const top = topHud ? Math.max(0, topHud.offsetHeight - (intro ? 0 : 18)) : 60;
    const bot = intro ? 24 : botHud ? Math.max(0, botHud.offsetHeight - 22) : 110;
    return { top, bot, cx: vw / 2, cy: top + (vh - top - bot) / 2, w: vw, h: Math.max(120, vh - top - bot) };
  }
  // ---------- 첫 화면 (시계 + watson 원 + 배경만) ----------
  function introCam(animate = true) {
    const A = areaBox();
    const s = clamp(Math.min(A.w * 0.84, A.h * 0.8) / core.w, 0.6, 1.7);
    flyTo(0, 0, s, animate);
  }
  function setIntro(on, animate = true) {
    intro = !!on;
    if (!root) return;
    root.classList.toggle('intro', intro);
    coreEl.setAttribute('aria-label', intro ? '왓슨. 누르면 작전실이 열립니다' : '왓슨. 누르면 듣기 시작');
    if (!listening) coreState(idleText());
    if (intro) { clearHot(); if (document.activeElement && root.contains(document.activeElement) && document.activeElement !== coreEl) document.activeElement.blur(); introCam(animate); }
    kick();
  }
  function leaveIntro() { if (intro) { setIntro(false); inputHold = performance.now() + 750; } }
  function reveal(animate = true) { leaveIntro(); overview(animate); }
  function fit(animate = true) { if (intro) introCam(animate); else overview(animate); }
  const idleText = () => (intro ? '눌러서 열기' : '누르거나 말씀하세요');

  function overview(animate = true) {
    leaveIntro();
    clearHot();
    const A = areaBox();
    if (layoutMode === 'tall') {
      const s = clamp((vw - 24) / 410, 0.55, 1);
      flyTo(0, -core.h / 2 - 16 + A.h / 2 / s, s, animate);
      return;
    }
    let x0 = -core.w / 2, x1 = core.w / 2, y0 = -core.h / 2, y1 = core.h / 2;
    for (const p of panels.values()) { if (p.gone || p.doc) continue; x0 = Math.min(x0, p.x - p.w / 2); x1 = Math.max(x1, p.x + p.w / 2); y0 = Math.min(y0, p.y - p.h / 2); y1 = Math.max(y1, p.y + p.h / 2); }
    const pad = 30, s = clamp(Math.min(A.w / (x1 - x0 + pad * 2), A.h / (y1 - y0 + pad * 2)), 0.22, 1.05);
    flyTo((x0 + x1) / 2, (y0 + y1) / 2, s, animate);
  }
  function focusOn(p, animate = true) {
    measure(p);
    const A = areaBox();
    const s = clamp(Math.min((A.w - 28) / (p.w + 30), (A.h - 20) / (p.h + 30)), 0.45, layoutMode === 'tall' ? 1.15 : 1.35);
    flyTo(p.x, p.y, s, animate);
  }

  // ---------- 카메라 ----------
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  function flyTo(x, y, s, animate = true) {
    if (!animate || RM.matches) { camAnim = null; cam.x = x; cam.y = y; cam.s = s; kick(); return; }
    camAnim = { from: { ...cam }, to: { x, y, s }, t0: performance.now(), dur: 700 };
    kick();
  }
  function zoomAt(sx, sy, ns) {
    camAnim = null;
    const A = areaBox(); ns = clamp(ns, 0.2, 2.4);
    const wx = (sx - A.cx) / cam.s + cam.x, wy = (sy - A.cy) / cam.s + cam.y;
    cam.s = ns; cam.x = wx - (sx - A.cx) / ns; cam.y = wy - (sy - A.cy) / ns; kick();
  }
  function applyCam() {
    const A = areaBox();
    world.style.transform = `translate(${(A.cx - cam.x * cam.s).toFixed(2)}px, ${(A.cy - cam.y * cam.s).toFixed(2)}px) scale(${cam.s.toFixed(4)})`;
  }

  // ---------- 판 다루기 ----------
  function front(p) { p.el.style.zIndex = String(++zTop); }
  function clearHot() {
    hotId = null;
    for (const q of panels.values()) q.el.classList.remove('hot', 'dim');
    for (const l of links) l.path.classList.remove('hot');
  }
  function summon(p, animate = true) {
    leaveIntro();
    if (p.gone) recall(p);
    clearHot();
    hotId = p.id; front(p);
    for (const q of panels.values()) q.el.classList.toggle(q === p ? 'hot' : 'dim', true);
    for (const l of links) if (l.a === p || l.b === p) l.path.classList.add('hot');
    focusOn(p, animate);
  }
  function toss(p, vx, vy) {
    if (p.gone) return;
    p.gone = true; p.vel = { x: vx / cam.s, y: vy / cam.s, t0: performance.now() };
    p.el.classList.add('tossing');
    if (hotId === p.id) clearHot();
    setTimeout(() => {
      if (!p.gone) return;
      p.el.hidden = true; p.vel = null;
      if (p.doc) { p.el.remove(); panels.delete(p.id); links = links.filter((l) => { if (l.a === p || l.b === p) { l.path.remove(); l.dots.forEach((d) => d.remove()); return false; } return true; }); }
      else dockChip(p);
      kick();
    }, 460);
    kick();
  }
  function recall(p) {
    p.gone = false; p.vel = null; p.el.hidden = false; p.el.classList.remove('tossing');
    p.x = p.hx; p.y = p.hy; p.userMoved = false;
    p.el.classList.remove('arrive'); void p.el.offsetWidth; p.el.classList.add('arrive');
    const chip = dock.querySelector(`[data-for="${p.id}"]`); if (chip) chip.remove();
    front(p); kick();
  }
  function recallAll() { let n = 0; for (const p of panels.values()) if (p.gone && !p.doc) { recall(p); n++; } return n; }
  function dockChip(p) {
    if (dock.querySelector(`[data-for="${p.id}"]`)) return;
    dock.append(h('button', { class: 'ops-chip', type: 'button', 'data-for': p.id, title: `${p.def.ko} 다시 불러오기`, onclick: () => summon(p) }, '↺ ', p.def.ko));
  }
  function openDoc(viewId) {
    const key = 'doc:' + viewId;
    const v = api && api.renderView(viewId);
    if (!v) { reply('그 화면은 아직 띄울 수 없습니다.'); return false; }
    let p = panels.get(key);
    if (!p) {
      p = makePanel({ id: key, en: 'DOSSIER', ko: v.name, w: layoutMode === 'tall' ? 380 : 580, doc: true, viewId, path: v.path });
      p.x = p.hx = cam.x + (hash01(key) - 0.5) * 80; p.y = p.hy = cam.y + (layoutMode === 'tall' ? 0 : -10);
      p.userMoved = true;
      links.push(makeLink(core, p, false));
    }
    p.body.replaceChildren(h('div', { class: 'ops-doc' }, v.el || note('이 화면에 보여 줄 것이 없습니다.')));
    measure(p); summon(p);
    return true;
  }
  function closeDocs() { let n = 0; for (const p of [...panels.values()]) if (p.doc && !p.gone) { toss(p, 0, 1.2); n++; } clearHot(); return n; }

  // ---------- 연결선 ----------
  function makeLink(a, b, cross) {
    const path = S('path', { class: cross ? 'x' : '' });
    const dots = [S('circle', { r: cross ? 1.6 : 2.4 })];
    if (!cross) dots.push(S('circle', { r: 1.6 }));
    linksSvg.append(path, ...dots);
    return { a, b, cross, path, dots, sp: 0.00011 + hash01((a.id || '') + b.id) * 0.00008, off: hash01(b.id + (a.id || '')), bend: (hash01(b.id) - 0.5) * 0.36 };
  }
  function updateLinks(t) {
    for (const l of links) {
      const off = l.a.gone || l.b.gone || (l.b.el && l.b.el.hidden);
      l.path.style.display = off ? 'none' : ''; for (const d of l.dots) d.style.display = off ? 'none' : '';
      if (off) continue;
      const ax = l.a.rx, ay = l.a.ry, bx = l.b.rx, by = l.b.ry, mx = (ax + bx) / 2, my = (ay + by) / 2, dx = bx - ax, dy = by - ay;
      const cx = mx - dy * l.bend, cy = my + dx * l.bend;
      l.path.setAttribute('d', `M${ax.toFixed(1)} ${ay.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}`);
      const hot = l.path.classList.contains('hot');
      l.dots.forEach((d, i) => {
        const u = RM.matches ? 0.5 + i * 0.2 : ((t * l.sp * (hot ? 3 : 1)) + l.off + i * 0.5) % 1, v = 1 - u;
        d.setAttribute('cx', (v * v * ax + 2 * v * u * cx + u * u * bx).toFixed(1));
        d.setAttribute('cy', (v * v * ay + 2 * v * u * cy + u * u * by).toFixed(1));
        d.setAttribute('class', hot ? 'hot' : '');
      });
    }
  }

  // ---------- 배경 (별·성운·떠도는 먼지·격자·궤도 고리) ----------
  // 모두 캔버스 한 장에 직접 그림(외부 파일 없음). 움직임 줄이기 설정이면 한 번만 그리고 멈춤.
  const NEB = [ // 성운: 셜록 색(황동·녹청·버건디·안개)만 씀
    ['201,162,39', 0.075], ['110,139,116', 0.11], ['122,31,43', 0.16], ['92,102,112', 0.12], ['201,162,39', 0.05], ['122,31,43', 0.09], ['110,139,116', 0.07],
  ];
  const blobs = NEB.map(([c, a], i) => ({ x: hash01('bx' + i), y: hash01('by' + i), r: 0.28 + hash01('br' + i) * 0.36, sp: 0.000025 + hash01('bs' + i) * 0.00004, ph: hash01('bp' + i) * 6.28, c, a, par: 0.01 + hash01('bq' + i) * 0.02 }));
  const STAR_C = ['232,220,192', '232,220,192', '232,220,192', '224,190,87', '232,220,192', '152,187,160', '224,190,87', '208,100,112'];
  const stars = Array.from({ length: 230 }, (_, i) => {
    const layer = i % 3; // 0 먼 별(작고 느림) · 2 가까운 별(크고 빠름)
    return { x: hash01('sx' + i), y: hash01('sy' + i), layer, par: [0.015, 0.04, 0.09][layer], r: [0.45, 0.75, 1.1][layer] + hash01('sr' + i) * 0.5, a: 0.3 + hash01('sa' + i) * 0.55, tw: hash01('st' + i) * 6.28, tws: 0.0006 + hash01('sw' + i) * 0.0018, c: STAR_C[Math.floor(hash01('sc' + i) * STAR_C.length)], glint: hash01('sg' + i) > 0.95 };
  });
  const dust = Array.from({ length: 60 }, (_, i) => ({ x: hash01('dx' + i), y: hash01('dy' + i), s: 0.6 + hash01('ds' + i) * 1.6, vx: (hash01('dv' + i) - 0.3) * 0.000012, vy: -(0.000006 + hash01('dw' + i) * 0.000014), ph: hash01('dp' + i) * 6.28 }));
  const orbits = [ // 원 둘레를 기울어져 도는 궤도와 그 위의 작은 빛
    { R: 225, k: 0.34, tilt: -0.38, sp: 0.00011, c: '224,190,87' },
    { R: 300, k: 0.22, tilt: 0.52, sp: -0.00007, c: '152,187,160' },
    { R: 560, k: 0.42, tilt: 0.12, sp: 0.00004, c: '208,100,112' },
  ];
  function resizeCanvas() {
    vw = window.innerWidth; vh = window.innerHeight; dpr = Math.min(window.devicePixelRatio || 1, 2);
    fog.width = Math.round(vw * dpr); fog.height = Math.round(vh * dpr);
  }
  const wrap = (v, m) => ((v % m) + m) % m;
  let mote = null; // 먼지 한 알 그림을 미리 만들어 두고 찍기만 함 (매 장면 그라데이션을 새로 만들지 않게)
  function moteSprite() {
    if (mote) return mote;
    mote = document.createElement('canvas'); mote.width = mote.height = 32;
    const c = mote.getContext('2d'), g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(224,190,87,.9)'); g.addColorStop(0.35, 'rgba(224,190,87,.35)'); g.addColorStop(1, 'rgba(224,190,87,0)');
    c.fillStyle = g; c.fillRect(0, 0, 32, 32);
    return mote;
  }
  function drawFog(t) {
    const A = areaBox(), s = cam.s, ox = A.cx - cam.x * s, oy = A.cy - cam.y * s, big = Math.max(vw, vh);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, fog.width, fog.height); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // 1) 성운 빛
    for (const b of blobs) {
      const x = (b.x + Math.sin(t * b.sp + b.ph) * 0.12) * vw - cam.x * s * b.par, y = (b.y + Math.cos(t * b.sp * 0.8 + b.ph) * 0.1) * vh - cam.y * s * b.par, r = b.r * big;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(${b.c},${b.a})`); g.addColorStop(0.45, `rgba(${b.c},${b.a * 0.45})`); g.addColorStop(1, `rgba(${b.c},0)`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, vw, vh);
    }
    // 2) 별 (세 겹, 카메라를 따라 조금씩 다르게 움직임 → 깊이감)
    for (const st of stars) {
      const x = wrap(st.x * vw - cam.x * s * st.par, vw), y = wrap(st.y * vh - cam.y * s * st.par, vh);
      const tw = RM.matches ? 0.8 : 0.55 + 0.45 * Math.sin(t * st.tws + st.tw);
      ctx.globalAlpha = st.a * tw; ctx.fillStyle = `rgb(${st.c})`;
      ctx.beginPath(); ctx.arc(x, y, st.r, 0, Math.PI * 2); ctx.fill();
      if (st.glint) {
        ctx.globalAlpha = st.a * tw * 0.5; ctx.fillRect(x - st.r * 5, y - 0.4, st.r * 10, 0.8); ctx.fillRect(x - 0.4, y - st.r * 5, 0.8, st.r * 10);
        const g = ctx.createRadialGradient(x, y, 0, x, y, st.r * 7); g.addColorStop(0, `rgba(${st.c},.35)`); g.addColorStop(1, `rgba(${st.c},0)`);
        ctx.globalAlpha = tw; ctx.fillStyle = g; ctx.fillRect(x - st.r * 7, y - st.r * 7, st.r * 14, st.r * 14);
      }
    }
    ctx.globalAlpha = 1;
    // 3) 희미한 격자 (지도와 함께 움직임)
    let step = 120; while (step * s < 36) step *= 2;
    ctx.lineWidth = 1; ctx.strokeStyle = intro ? 'rgba(201,162,39,0.022)' : 'rgba(201,162,39,0.04)'; ctx.beginPath();
    for (let x = Math.floor(-ox / s / step) * step; x * s + ox < vw; x += step) { const X = Math.round(x * s + ox) + 0.5; ctx.moveTo(X, 0); ctx.lineTo(X, vh); }
    for (let y = Math.floor(-oy / s / step) * step; y * s + oy < vh; y += step) { const Y = Math.round(y * s + oy) + 0.5; ctx.moveTo(0, Y); ctx.lineTo(vw, Y); }
    ctx.stroke();
    // 4) 거리 고리 (왓슨 원을 가운데로)
    ctx.strokeStyle = 'rgba(201,162,39,0.09)';
    for (const R of [420, 780, 1140]) {
      const r = R * s; ctx.beginPath(); ctx.arc(ox, oy, r, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      for (let i = 0; i < 72; i++) { const a = (i / 72) * Math.PI * 2, L = i % 6 === 0 ? 9 : 4; ctx.moveTo(ox + Math.cos(a) * r, oy + Math.sin(a) * r); ctx.lineTo(ox + Math.cos(a) * (r - L), oy + Math.sin(a) * (r - L)); }
      ctx.stroke();
    }
    // 5) 기울어진 궤도와 그 위를 도는 빛
    for (const o of orbits) {
      const rx = o.R * s, ry = o.R * s * o.k, ang = RM.matches ? 0.8 : t * o.sp;
      ctx.strokeStyle = `rgba(${o.c},0.13)`; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(ox, oy, rx, ry, o.tilt, 0, Math.PI * 2); ctx.stroke();
      const ca = Math.cos(o.tilt), sa = Math.sin(o.tilt), ex = Math.cos(ang) * rx, ey = Math.sin(ang) * ry;
      const px = ox + ex * ca - ey * sa, py = oy + ex * sa + ey * ca, gr = 10 + 6 * s;
      const g = ctx.createRadialGradient(px, py, 0, px, py, gr); g.addColorStop(0, `rgba(${o.c},.85)`); g.addColorStop(0.25, `rgba(${o.c},.3)`); g.addColorStop(1, `rgba(${o.c},0)`);
      ctx.fillStyle = g; ctx.fillRect(px - gr, py - gr, gr * 2, gr * 2);
    }
    // 6) 천천히 떠오르는 먼지
    for (const p of dust) {
      const x = wrap((p.x + t * p.vx) * vw - cam.x * s * 0.06, vw), y = wrap((p.y + t * p.vy + Math.sin(t * 0.0004 + p.ph) * 0.006) * vh - cam.y * s * 0.06, vh);
      ctx.globalAlpha = 0.2 + 0.35 * Math.abs(Math.sin(t * 0.0005 + p.ph * 3));
      const r = p.s * 2.8; ctx.drawImage(moteSprite(), x - r, y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
    // 7) 가장자리 어둡게
    const v = ctx.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.32, vw / 2, vh / 2, big * 0.78);
    v.addColorStop(0, 'rgba(5,6,9,0)'); v.addColorStop(1, 'rgba(5,6,9,0.72)'); ctx.fillStyle = v; ctx.fillRect(0, 0, vw, vh);
  }

  // ---------- 매 장면 ----------
  let clockMin = -1, dirty = true;
  function kick() { dirty = true; if (visible && !raf) raf = requestAnimationFrame(frame); }
  function frame(t) {
    raf = 0;
    if (!visible) return;
    const dt = lastT ? Math.min(64, t - lastT) : 16; lastT = t;
    if (camAnim) {
      const k = clamp((t - camAnim.t0) / camAnim.dur, 0, 1), e = ease(k), f = camAnim.from, to = camAnim.to;
      cam.x = f.x + (to.x - f.x) * e; cam.y = f.y + (to.y - f.y) * e; cam.s = Math.exp(Math.log(f.s) + (Math.log(to.s) - Math.log(f.s)) * e);
      if (k >= 1) camAnim = null;
    }
    applyCam();
    const still = RM.matches;
    for (const p of panels.values()) {
      if (p.el.hidden) continue;
      if (p.vel) { p.x += p.vel.x * dt; p.y += p.vel.y * dt; p.vel.x *= 0.96; p.vel.y *= 0.96; }
      const drag = gesture && gesture.p === p;
      const fx = still || drag ? 0 : Math.sin(t / 2700 + p.phase) * 5, fy = still || drag ? 0 : Math.cos(t / 3300 + p.phase * 1.3) * 7;
      p.rx = p.x + fx; p.ry = p.y + fy;
      p.el.style.transform = `translate(${(p.rx - p.w / 2).toFixed(1)}px, ${(p.ry - p.h / 2).toFixed(1)}px)`;
    }
    core.rx = 0; core.ry = 0;
    updateLinks(t);
    drawFog(t);
    const now = new Date();
    if (now.getMinutes() !== clockMin) { clockMin = now.getMinutes(); paintClock(now); }
    dirty = false;
    if (!still || camAnim || gesture) raf = requestAnimationFrame(frame);
  }

  // ---------- 가운데 (왓슨) ----------
  function buildCore() {
    const ring1 = S('svg', { viewBox: '-150 -150 300 300', class: 'r1', 'aria-hidden': 'true' },
      S('defs', null, S('path', { id: 'opsRingPath', d: 'M -131 0 A 131 131 0 1 1 131 0 A 131 131 0 1 1 -131 0' })),
      S('circle', { r: 143, class: 'c-line' }), S('circle', { r: 120, class: 'c-line faint' }),
      S('text', { class: 'c-ring-text' }, S('textPath', { href: '#opsRingPath', startOffset: '0' }, 'WATSON · PERSONAL INTELLIGENCE · 221B BAKER STREET · LONDON · EST. 2026 · ')));
    const ring2 = S('svg', { viewBox: '-150 -150 300 300', class: 'r2', 'aria-hidden': 'true' });
    for (let i = 0; i < 120; i++) { const a = (i / 120) * Math.PI * 2, L = i % 10 === 0 ? 10 : 4; ring2.append(S('line', { x1: Math.cos(a) * 112, y1: Math.sin(a) * 112, x2: Math.cos(a) * (112 - L), y2: Math.sin(a) * (112 - L), class: i % 10 === 0 ? 'c-tick big' : 'c-tick' })); }
    const ring3 = S('svg', { viewBox: '-150 -150 300 300', class: 'r3', 'aria-hidden': 'true' },
      S('circle', { r: 96, class: 'c-arc', 'stroke-dasharray': '60 22 8 22 120 40' }),
      S('circle', { r: 150, class: 'c-pulse' }));
    // 시계는 원 밖(화면 위 가운데, buildClock)으로 옮김. 원 안에는 'watson' 글자만 (2026-12-03)
    coreEl = h('div', { class: 'ops-core', role: 'button', tabindex: 0, 'aria-label': '왓슨. 누르면 작전실이 열립니다' }, ring1, ring2, ring3,
      h('div', { class: 'core-in' },
        h('div', { class: 'core-word', 'aria-hidden': 'true' }, 'watson'),
        h('div', { class: 'core-state', id: 'opsState' }, '눌러서 열기')));
    coreEl.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); if (intro) reveal(); else micToggle(); } });
    core.el = coreEl;
    world.append(coreEl);
  }
  function buildClock() {
    clockEl = h('div', { class: 'ops-clock', 'aria-label': '지금 시각' },
      h('div', { class: 'ops-time num', id: 'opsTime' }, '--:--'),
      h('div', { class: 'ops-date serif', id: 'opsDate' }, ''));
    // 시계 크기가 바뀌는 동안 잰 위쪽 높이로 원 자리를 잡았으므로, 다 바뀐 뒤 한 번 더 맞춤
    clockEl.addEventListener('transitionend', (e) => { if (e.propertyName === 'font-size' && intro && visible && !gesture) introCam(true); });
    return clockEl;
  }
  function paintClock(now) {
    const t = document.getElementById('opsTime'), d = document.getElementById('opsDate');
    if (t) t.textContent = `${p2(now.getHours())}:${p2(now.getMinutes())}`;
    if (d) d.textContent = `${now.getMonth() + 1}월 ${now.getDate()}일 ${WD[now.getDay()]}요일`;
  }
  function coreState(t) { const el = document.getElementById('opsState'); if (el) el.textContent = t; }

  // ---------- 손가락·마우스 ----------
  const pts = new Map();
  let gesture = null, lastTap = { t: 0, x: 0, y: 0 };
  const interactive = (el) => el.closest('button, a, input, select, textarea, summary, label, .ops-lock, .lock-chip');
  function onDown(e) {
    if (e.button > 0) return;
    if (interactive(e.target)) return;
    if (e.target.closest('.ops-scroll') && !e.target.closest('.ops-ph')) return; // 문서 판 안은 글 넘기기
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { stage.setPointerCapture(e.pointerId); } catch { /* 없음 */ }
    camAnim = null;
    if (pts.size === 2) {
      if (intro) { gesture = { type: 'pinch', intro: true }; return; } // 첫 화면에서 꼬집으면 작전실 열기
      if (gesture && gesture.p) { gesture.p.userMoved = true; }
      const [a, b] = [...pts.values()], A = areaBox(), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      gesture = { type: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, s0: cam.s, wx: (mx - A.cx) / cam.s + cam.x, wy: (my - A.cy) / cam.s + cam.y };
      kick(); return;
    }
    if (pts.size > 2) return;
    const panelEl = e.target.closest('.ops-panel');
    const isCore = !!e.target.closest('.ops-core');
    if (panelEl) {
      const p = panels.get(panelEl.dataset.id); if (!p) return;
      front(p);
      gesture = { type: 'panel', p, sx: e.clientX, sy: e.clientY, ox: p.x, oy: p.y, moved: false, samples: [{ t: performance.now(), x: e.clientX, y: e.clientY }] };
    } else {
      gesture = { type: 'pan', core: isCore, sx: e.clientX, sy: e.clientY, cx: cam.x, cy: cam.y, moved: false };
      stage.classList.add('grabbing');
    }
    kick();
  }
  function onMove(e) {
    if (!pts.has(e.pointerId) || !gesture) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (gesture.type === 'pinch') {
      if (gesture.intro || pts.size < 2) return;
      const [a, b] = [...pts.values()], A = areaBox(), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const ns = clamp(gesture.s0 * (Math.hypot(a.x - b.x, a.y - b.y) / gesture.d0), 0.2, 2.4);
      cam.s = ns; cam.x = gesture.wx - (mx - A.cx) / ns; cam.y = gesture.wy - (my - A.cy) / ns;
    } else {
      const dx = e.clientX - gesture.sx, dy = e.clientY - gesture.sy;
      if (!gesture.moved && Math.hypot(dx, dy) > 6) gesture.moved = true;
      if (!gesture.moved) return;
      if (intro) return; // 첫 화면은 움직이지 않음 (손을 떼면 열림)
      if (gesture.type === 'panel') {
        const p = gesture.p; p.x = gesture.ox + dx / cam.s; p.y = gesture.oy + dy / cam.s;
        gesture.samples.push({ t: performance.now(), x: e.clientX, y: e.clientY }); if (gesture.samples.length > 8) gesture.samples.shift();
      } else { cam.x = gesture.cx - dx / cam.s; cam.y = gesture.cy - dy / cam.s; }
    }
    kick();
  }
  function onUp(e) {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    stage.classList.remove('grabbing');
    const g = gesture;
    if (!g) return;
    if (g.type === 'pinch') {
      if (g.intro) { gesture = null; reveal(); return; }
      if (pts.size === 1) { const [r] = [...pts.values()]; gesture = { type: 'pan', sx: r.x, sy: r.y, cx: cam.x, cy: cam.y, moved: true }; } else gesture = null;
      kick(); return;
    }
    gesture = null;
    if (e.type === 'pointercancel') { kick(); return; }
    if (intro) {
      // 첫 화면: 원 누르기 · 빈 곳 밀기 · 빈 곳 두 번 누르기 → 작전실 열기
      const now = performance.now();
      if (g.core || g.moved) reveal();
      else if (now - lastTap.t < 330 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 34) { lastTap.t = 0; reveal(); }
      else lastTap = { t: now, x: e.clientX, y: e.clientY };
      kick(); return;
    }
    if (g.type === 'panel') {
      const p = g.p;
      if (!g.moved) { if (hotId !== p.id) summon(p); }
      else {
        const s = g.samples, b = s[s.length - 1], a = s.find((x) => x.t >= b.t - 110) || s[0], dt = Math.max(1, b.t - a.t);
        const vx = (b.x - a.x) / dt, vy = (b.y - a.y) / dt, sp = Math.hypot(vx, vy);
        if (sp > 0.9 && performance.now() - b.t < 100) toss(p, vx, vy); else p.userMoved = true; // 세게 밀면 치우기
      }
    } else if (!g.moved) {
      if (g.core) micToggle();
      else {
        const now = performance.now();
        if (now - lastTap.t < 330 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 34) { overview(); lastTap.t = 0; }
        else { lastTap = { t: now, x: e.clientX, y: e.clientY }; if (hotId) clearHot(); }
      }
    }
    kick();
  }
  function onWheel(e) {
    const sc = e.target.closest('.ops-scroll');
    if (sc && !e.ctrlKey && sc.scrollHeight > sc.clientHeight + 2) return; // 문서 판 안은 글 넘기기
    if (e.target.closest('.ops-top, .ops-bottom')) return;
    e.preventDefault();
    if (intro) { reveal(); return; } // 첫 화면에서 휠·트랙패드 → 작전실 열기
    if (performance.now() < inputHold) return; // 열리는 동안 들어온 휠은 무시
    camAnim = null;
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? vh : 1;
    const dx = e.deltaX * unit, dy = e.deltaY * unit;
    const mouseWheel = e.deltaMode !== 0 || (dx === 0 && Math.abs(dy) >= 50 && Number.isInteger(dy));
    if (e.ctrlKey || e.metaKey || mouseWheel) zoomAt(e.clientX, e.clientY, cam.s * Math.exp(-dy * (e.ctrlKey ? 0.012 : 0.0016)));
    else { cam.x += dx / cam.s; cam.y += dy / cam.s; kick(); }
  }
  let gs = null;
  function onGesture(e) {
    e.preventDefault();
    if (e.type === 'gesturestart') { gs = pts.size ? null : { s0: cam.s }; return; }
    if (e.type === 'gestureend') { gs = null; return; }
    if (intro) { gs = null; reveal(); return; }
    if (performance.now() < inputHold) return;
    if (gs) zoomAt(e.clientX || vw / 2, e.clientY || vh / 2, gs.s0 * e.scale);
  }
  function onKey(e) {
    if (!visible || e.defaultPrevented) return;
    if (document.getElementById('watsonGate') && document.getElementById('watsonGate').style.display !== 'none') return;
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea') { if (e.key === 'Escape') e.target.blur(); return; }
    if (e.target !== document.body && e.target.closest && e.target.closest('.ops-panel, .ops-core, button, a') && (e.key === ' ' || e.key === 'Enter')) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const A = areaBox();
    if (e.key === ' ') { e.preventDefault(); micToggle(); }
    else if (e.key === '/') { e.preventDefault(); if (intro) reveal(); setTimeout(() => cmdInput.focus(), 0); }
    else if (e.key === 'Home') { e.preventDefault(); setIntro(true); }
    else if (intro && (e.key === 'Enter' || e.key === 'Escape' || e.key === '0')) { e.preventDefault(); reveal(); }
    else if (intro) return; // 첫 화면에서는 확대·이동 키를 쓰지 않음
    else if (e.key === 'Escape' && api && api.unlockOpen()) api.closeUnlock();
    else if (e.key === 'Escape' || e.key === '0') overview();
    else if (e.key === '+' || e.key === '=') zoomAt(A.cx, A.cy, cam.s * 1.25);
    else if (e.key === '-' || e.key === '_') zoomAt(A.cx, A.cy, cam.s / 1.25);
    else if (e.key.startsWith('Arrow')) { e.preventDefault(); camAnim = null; const k = 90 / cam.s; if (e.key === 'ArrowLeft') cam.x -= k; if (e.key === 'ArrowRight') cam.x += k; if (e.key === 'ArrowUp') cam.y -= k; if (e.key === 'ArrowDown') cam.y += k; kick(); }
  }

  // ---------- 음성 ----------
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null, listening = false, voiceOn = store.get('watson.voice', '1') === '1';
  function setListening(on) {
    listening = on;
    root.classList.toggle('listening', on);
    micBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    micBtn.querySelector('.lab').textContent = on ? '듣는 중' : '말하기';
    coreState(on ? '듣고 있습니다…' : idleText());
    kick();
  }
  function micToggle() { if (listening) stopMic(); else startMic(); }
  function stopMic() { try { if (rec) rec.stop(); } catch { /* 없음 */ } }
  function startMic() {
    if (intro) reveal(); // 들은 말·대답 칸이 보이도록 작전실을 엶
    if (!SR) { caption('', '이 브라우저는 음성 인식을 지원하지 않습니다. 아래 칸에 글로 적어 주세요.'); cmdInput.focus(); return; }
    try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch { /* 없음 */ }
    try {
      rec = new SR(); rec.lang = 'ko-KR'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 3;
      rec.onstart = () => { setListening(true); caption('', '말씀하세요…'); };
      rec.onresult = (e) => {
        let interim = '', fin = null;
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) fin = Array.from(r).map((a) => a.transcript); else interim += r[0].transcript;
        }
        if (interim) caption(interim, '');
        if (fin) { caption(fin[0], ''); runCommand(fin, true); }
      };
      rec.onerror = (e) => {
        setListening(false);
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') micDenied();
        else if (e.error === 'no-speech') caption('', '아무 말도 듣지 못했습니다. 다시 눌러 말씀해 주세요.');
        else if (e.error === 'network') caption('', '음성 인식 연결이 끊겼습니다. 아래 칸에 글로 적어 주세요.');
        else if (e.error !== 'aborted') caption('', `음성 인식을 하지 못했습니다 (${e.error}).`);
      };
      rec.onend = () => setListening(false);
      rec.start();
    } catch (err) { setListening(false); caption('', '음성 인식을 시작하지 못했습니다. 아래 칸에 글로 적어 주세요.'); }
  }
  function micDenied() {
    capSaid.replaceChildren('마이크를 쓸 수 없습니다. 아래 칸에 글로 적거나 ', h('a', { href: '#today', class: 'ops-inline' }, '목록 화면'), '을 쓰세요.');
    micBtn.classList.add('off');
  }
  function speak(t) {
    if (!voiceOn || !window.speechSynthesis || !t) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(t); u.lang = 'ko-KR'; u.rate = 1.05;
      const v = speechSynthesis.getVoices().find((x) => /^ko/i.test(x.lang)); if (v) u.voice = v;
      speechSynthesis.speak(u);
    } catch { /* 소리 없이 진행 */ }
  }
  function caption(heard, said) { capHeard.textContent = heard ? `“${heard}”` : ''; capSaid.textContent = said || ''; }
  function reply(t, talk = true) { capSaid.textContent = t; if (talk) speak(t); }

  // ---------- 명령 알아듣기 ----------
  const norm = (t) => String(t || '').toLowerCase().replace(/[\s.,!?~·'"“”‘’()\-]/g, '').replace(/^(왓슨|watson|헤이|야)+/, '');
  const CMDS = [
    { k: ['도움말', '뭐할수', '무엇을할수', '명령어', '사용법', '어떻게써'], run: () => { openHelp(); reply('쓸 수 있는 말을 띄웁니다.'); } },
    { k: ['목록화면', '기본화면', '예전화면', '메뉴화면', '목록으로', '목록보기'], run: () => { reply('목록 화면으로 갑니다.'); setTimeout(() => api.classic(), 350); } },
    { k: ['첫화면', '처음화면', '처음으로', '시작화면', '왓슨만', '다숨겨', '접어'], run: () => { setIntro(true); reply('첫 화면으로 돌아갑니다.'); } },
    { k: ['전체보기', '전체화면', '다보여', '한눈에', '원래대로', '리셋', '작전실'], run: () => { overview(); reply('전체를 보여 드립니다.'); } },
    { k: ['다닫아', '모두닫아', '전부닫아', '다치워', '화면정리'], run: () => { closeDocs(); overview(); reply('정리했습니다.'); } },
    { k: ['다불러', '모두불러', '전부불러', '다시불러', '되돌려'], run: () => { const n = recallAll(); overview(); reply(n ? `치운 판 ${n}개를 다시 불렀습니다.` : '치운 판이 없습니다.'); } },
    { k: ['잠금풀', '잠금해제', '풀어줘', '비밀번호'], run: () => { if (!api.hasLock()) reply('잠긴 문구가 없습니다.'); else { api.openUnlock(); reply('비밀번호를 넣어 주세요. 입력은 주인님께서 직접 해 주셔야 합니다.'); } } },
    { k: ['다시잠가', '잠가줘', '잠그'], run: () => { if (api.unlocked()) { api.relock(); reply('다시 잠갔습니다.'); } else reply('이미 잠겨 있습니다.'); } },
    { k: ['새로고침', '다시불러와', '최신으로'], run: () => { reply('새로 불러옵니다.'); setTimeout(() => location.reload(), 500); } },
    { k: ['확대', '크게', '가까이'], run: () => { const A = areaBox(); zoomAt(A.cx, A.cy, cam.s * 1.35); reply('확대했습니다.', false); } },
    { k: ['축소', '작게', '멀리'], run: () => { const A = areaBox(); zoomAt(A.cx, A.cy, cam.s / 1.35); reply('축소했습니다.', false); } },
    { k: ['몇시', '지금시간'], run: () => { const n = new Date(); reply(`지금은 ${n.getHours()}시 ${n.getMinutes()}분입니다.`); } },
    { k: ['소리꺼', '조용히', '음소거'], run: () => { setVoice(false); reply('소리를 껐습니다.', false); } },
    { k: ['소리켜', '말해줘'], run: () => { setVoice(true); reply('소리를 켰습니다.'); } },
  ];
  const PANEL_KEYS = {
    schedule: ['일정', '스케줄', '캘린더', '약속', '회중시계', '시계'],
    tasks: ['할일', '할것', '마감', '투두', '숙제', '과제'],
    production: ['생산', '공장', '실적', '생산량'],
    equipment: ['설비', '기계', '고장', '가동률', '비가동'],
    channel: ['숏폼', '채널', '유튜브', '조회수', '구독자', '릴스', '틱톡'],
    study: ['공부', '학습', '자격증', '수업', '독서', '강의'],
    ideas: ['아이디어', '생각', '지도', '메모', '회의'],
    brief: ['브리핑', '요약', '오늘', '알림', '아침', '소식'],
  };
  const VIEW_TO_PANEL = { today: 'brief', alerts: 'brief', schedule: 'schedule', tasks: 'tasks', production: 'production', equipment: 'equipment', 'sf-stats': 'channel', 'sf-dash': 'channel', study: 'study', ideas: 'ideas', memos: 'ideas' };
  const STOP = new Set(['전체', '대시보드', '홈', '오늘한눈에']);
  function viewIndex() {
    const out = [];
    for (const v of api.views()) {
      const keys = new Set([norm(v.name), norm(v.mid + v.name)]);
      if (v.first) keys.add(norm(v.mid));
      for (const k of keys) if (k.length >= 2 && !STOP.has(k)) out.push({ id: v.id, name: v.name, k });
    }
    return out;
  }
  function interpret(raw) {
    const t = norm(raw); if (!t) return null;
    for (const c of CMDS) if (c.k.some((k) => t.includes(k))) return { cmd: c };
    let best = null; for (const e of viewIndex()) if (t.includes(e.k) && (!best || e.k.length > best.len)) best = { id: e.id, name: e.name, len: e.k.length };
    let bp = null; for (const [id, ks] of Object.entries(PANEL_KEYS)) for (const k of ks) if (t.includes(k) && (!bp || k.length > bp.len)) bp = { id, len: k.length };
    if (best && VIEW_TO_PANEL[best.id]) return { panel: VIEW_TO_PANEL[best.id] };
    if (best && (!bp || best.len > bp.len)) return { view: best.id, name: best.name };
    if (bp) return { panel: bp.id };
    return null;
  }
  function runCommand(alts, byVoice) {
    if (!api || !api.data()) { reply('아직 데이터를 불러오는 중입니다.'); return; }
    const list = [].concat(alts).filter(Boolean);
    for (const a of list) {
      const r = interpret(a); if (!r) continue;
      if (r.cmd) { r.cmd.run(); return; }
      if (r.panel) { const p = panels.get(r.panel); summon(p); reply(`${eul(p.def.ko)} 띄웁니다.`); return; }
      if (r.view) { if (openDoc(r.view)) reply(`${eul(r.name)} 띄웁니다.`); return; }
    }
    reply(`“${list[0] || ''}”은(는) 아직 모르는 말입니다. “도움말”이라고 해 보세요.`, byVoice);
  }
  function openHelp() {
    const key = 'doc:help';
    let p = panels.get(key);
    const ex = (t) => h('button', { class: 'ops-ex-chip', type: 'button', onclick: (e) => { e.stopPropagation(); caption(t, ''); runCommand([t], false); } }, t);
    const content = h('div', { class: 'ops-help' },
      h('h3', null, '판 띄우기'), h('p', null, ex('오늘 일정'), ex('할 일'), ex('생산 현황'), ex('설비'), ex('숏폼 채널'), ex('공부'), ex('생각 지도'), ex('브리핑')),
      h('h3', null, '목록 화면의 메뉴도 이름으로'), h('p', null, ex('회사 일정'), ex('주소록'), ex('회의 요약'), ex('돈 기록'), ex('지운 것 기록'), ex('연결 현황')),
      h('h3', null, '화면 다루기'), h('p', null, ex('첫 화면'), ex('전체 보기'), ex('다 닫아'), ex('다 불러'), ex('확대'), ex('축소'), ex('잠금 풀어'), ex('목록 화면'), ex('새로고침'), ex('소리 꺼')),
      h('h3', null, '손가락·마우스'),
      h('ul', null,
        h('li', null, '빈 곳 끌기: 지도 옮기기 · 두 손가락 벌리기(트랙패드 꼬집기, 마우스 휠): 확대·축소'),
        h('li', null, '판 누르기: 가까이 보기 · 판 끌기: 옮기기 · 판을 세게 밀어 던지기: 치우기'),
        h('li', null, '빈 곳 두 번 누르기: 전체 보기 · 가운데 원 누르기: 듣기 시작'),
        h('li', null, '첫 화면(시계와 원만 보임): 원 누르기 · 빈 곳 밀기 · 두 번 누르기 · 휠로 작전실 열기 / 위 왼쪽 “◯ 첫 화면” 또는 “첫 화면”이라고 말하면 돌아감'),
        h('li', null, '키보드: 스페이스 = 듣기, / = 글자 명령, Esc = 전체 보기, Home = 첫 화면, +/− = 확대·축소')),
      h('p', { class: 'ops-note' }, '음성 인식은 브라우저 기능입니다. 크롬에서는 소리가 구글 서버에서 글자로 바뀝니다.'));
    if (!p) {
      p = makePanel({ id: key, en: 'HANDBOOK', ko: '쓸 수 있는 말', w: layoutMode === 'tall' ? 380 : 520, doc: true, viewId: 'today', path: '' });
      p.el.querySelector('.ops-pf').remove();
      p.x = p.hx = cam.x; p.y = p.hy = cam.y; p.userMoved = true;
      links.push(makeLink(core, p, false));
    } else if (p.gone) recall(p);
    p.body.replaceChildren(content);
    measure(p); summon(p);
  }
  function setVoice(on) { voiceOn = on; store.set('watson.voice', on ? '1' : '0'); voiceBtn.setAttribute('aria-pressed', on ? 'true' : 'false'); voiceBtn.textContent = on ? '소리 켬' : '소리 끔'; if (!on) try { speechSynthesis.cancel(); } catch { /* 없음 */ } }

  // ---------- 틀 만들기 ----------
  function build() {
    if (built) return; built = true;
    injectStyle();
    root = h('div', { id: 'ops', class: 'ops intro', hidden: true, role: 'region', 'aria-label': '작전실 — 데이터 맵' });
    fog = h('canvas', { class: 'ops-fog', 'aria-hidden': 'true' }); ctx = fog.getContext('2d');
    stage = h('div', { class: 'ops-stage' });
    world = h('div', { class: 'ops-world' });
    linksSvg = S('svg', { class: 'ops-links', 'aria-hidden': 'true' });
    world.append(linksSvg);
    stage.append(world);
    buildCore();
    for (const d of DEFS) makePanel(d);
    for (const d of DEFS) links.push(makeLink(core, panels.get(d.id), false));
    for (const [a, b] of CROSS) links.push(makeLink(panels.get(a), panels.get(b), true));

    updEl = h('span', { class: 'ops-upd' }, '최근 업데이트 —');
    exEl = h('span', { class: 'ops-tag ex', hidden: true }, '시험판 · 예시 데이터');
    lockBtn = h('button', { class: 'ops-btn', type: 'button', hidden: true, onclick: () => { if (api.unlocked()) { api.relock(); reply('다시 잠갔습니다.', false); } else api.toggleUnlock(); } }, '잠금 풀기');
    voiceBtn = h('button', { class: 'ops-btn', type: 'button', 'aria-pressed': voiceOn ? 'true' : 'false', title: '왓슨이 대답을 소리로 읽을지', onclick: () => setVoice(!voiceOn) }, voiceOn ? '소리 켬' : '소리 끔');
    outBtn = h('button', { class: 'ops-btn', type: 'button', hidden: true, onclick: () => api.logout() }, '나가기');
    homeBtn = h('button', { class: 'ops-btn', type: 'button', title: '첫 화면 — 시계와 왓슨 원만 보기 (Home 키)', onclick: () => setIntro(true) }, '◯ 첫 화면');
    // 위쪽: 가운데 큰 시계, 왼쪽·오른쪽에 버튼. 첫 화면에서는 버튼이 숨고 시계만 남음
    topHud = h('header', { class: 'ops-top' },
      h('div', { class: 'ops-side l' }, homeBtn, lockBtn, exEl),
      buildClock(),
      h('div', { class: 'ops-side r' }, updEl, voiceBtn,
        h('a', { class: 'ops-btn', href: '#today', title: '메뉴가 있는 기존 화면 (마이크를 쓸 수 없을 때)' }, '목록 화면'), outBtn));
    capHeard = h('span', { class: 'heard' }); capSaid = h('span', { class: 'said' });
    micBtn = h('button', { class: 'ops-mic', type: 'button', 'aria-pressed': 'false', title: '누르고 말씀하세요 (스페이스)', onclick: micToggle },
      S('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, S('rect', { x: 9, y: 3, width: 6, height: 11, rx: 3 }), S('path', { d: 'M6 11a6 6 0 0 0 12 0M12 17v4M8.5 21h7' })),
      h('span', { class: 'lab' }, '말하기'));
    cmdInput = h('input', { type: 'text', placeholder: '글로 명령 (예: 오늘 일정, 회사 일정, 도움말)', 'aria-label': '글로 명령하기', autocomplete: 'off', enterkeyhint: 'go', maxlength: 80 });
    const form = h('form', { class: 'ops-cmd', onsubmit: (e) => { e.preventDefault(); const v = cmdInput.value.trim(); if (!v) return; cmdInput.value = ''; caption(v, ''); runCommand([v], false); cmdInput.blur(); } },
      cmdInput, h('button', { type: 'submit', 'aria-label': '명령 실행' }, '↵'));
    botHud = h('footer', { class: 'ops-bottom' },
      h('p', { class: 'ops-cap', 'aria-live': 'polite' }, capHeard, capSaid),
      h('div', { class: 'ops-ctl' }, h('button', { class: 'ops-help-btn', type: 'button', 'aria-label': '도움말', title: '쓸 수 있는 말', onclick: () => openHelp() }, '?'), micBtn, form));
    dock = h('div', { class: 'ops-dock', 'aria-label': '치운 판' });
    root.append(fog, stage, topHud, dock, botHud);
    document.body.append(root);
    if (!SR) micBtn.classList.add('off');

    stage.addEventListener('pointerdown', onDown);
    stage.addEventListener('pointermove', onMove);
    stage.addEventListener('pointerup', onUp);
    stage.addEventListener('pointercancel', onUp);
    stage.addEventListener('lostpointercapture', (e) => { if (pts.has(e.pointerId)) onUp(e); });
    stage.addEventListener('wheel', onWheel, { passive: false });
    for (const t of ['gesturestart', 'gesturechange', 'gestureend']) root.addEventListener(t, onGesture, { passive: false });
    document.addEventListener('keydown', onKey);
    let rt = 0;
    window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (!visible) return; resizeCanvas(); const changed = layout(false); if (changed || !hotId) fit(false); else { const p = panels.get(hotId); if (p) focusOn(p, false); } kick(); }, 120); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; lastT = 0; stopMic(); } else kick(); });
    if (window.speechSynthesis) try { speechSynthesis.getVoices(); } catch { /* 없음 */ }
    // 움직임 줄이기 설정이면 장면을 계속 그리지 않으므로, 시계는 따로 챙김
    setInterval(() => { if (!visible) return; const n = new Date(); if (n.getMinutes() !== clockMin) { clockMin = n.getMinutes(); paintClock(n); } }, 5000);
  }

  // ---------- 바깥 창구 ----------
  function refresh() {
    if (!built || !api) return;
    const d = api.data();
    for (const p of panels.values()) if (!p.doc) fill(p);
    for (const p of panels.values()) if (p.doc && p.id !== 'doc:help' && !p.gone) { const v = api.renderView(p.def.viewId); if (v) p.body.replaceChildren(h('div', { class: 'ops-doc' }, v.el)); }
    exEl.hidden = !(d && d.meta && d.meta.example);
    lockBtn.hidden = !api.hasLock(); lockBtn.textContent = api.unlocked() ? '다시 잠그기' : '잠금 풀기';
    outBtn.hidden = !api.canLogout();
    const t = api.loadedAt && api.loadedAt();
    if (t) updEl.textContent = `최근 업데이트 ${p2(t.getHours())}:${p2(t.getMinutes())}`;
    if (visible) {
      const changed = layout(false);
      if (d && (!firstFit || changed)) { firstFit = true; fit(false); }
      for (const p of panels.values()) if (p.doc && !p.gone) measure(p);
      kick();
    }
    seenData = d;
  }
  function show(a) {
    if (a) api = a;
    build();
    visible = true; root.hidden = false;
    resizeCanvas();
    setIntro(true, false); // 열 때마다 첫 화면(시계 + watson 원)부터
    refresh();
    if (!capSaid.textContent) caption('', !SR ? '이 브라우저는 음성 인식을 지원하지 않습니다. 아래 칸에 글로 적거나 판을 눌러 보세요.'
      : window.innerWidth < 560 ? '가운데 원을 누르고 “오늘 일정”처럼 말씀하세요.' : '가운데 원이나 말하기 버튼을 누르고 말씀하세요. 예: “오늘 일정”, “생산 현황”');
    if (api && api.data() && !firstFit) { firstFit = true; layout(true); }
    clockMin = -1; fit(false);
    kick();
  }
  function hide() {
    if (!built) return;
    visible = false; root.hidden = true; stopMic();
    try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch { /* 없음 */ }
    cancelAnimationFrame(raf); raf = 0; lastT = 0;
  }
  function update(a) { api = a; if (built) refresh(); }
  window.WatsonMap = { show, hide, update, _interpret: (t) => (api ? interpret(t) : null) };

  // ---------- 모양 ----------
  function injectStyle() {
    const css = `
#ops{--ink:#0E1116;--ink2:#141920;--brass:#C9A227;--brass2:#E0BE57;--brass-d:rgba(201,162,39,.36);--brass-f:rgba(201,162,39,.15);--parch:#E8DCC0;--parch2:#BDB297;--parch3:#8C836F;--ox:#7A1F2B;--ox2:#D06470;--verd:#6E8B74;--verd2:#98BBA0;--fogc:#5C6670;
position:fixed;inset:0;z-index:50;overflow:hidden;background:#0B0E13 radial-gradient(ellipse 90% 70% at 50% 38%,#161C25 0%,#0E1116 52%,#07090C 100%);color:var(--parch);font-family:"Noto Sans KR",-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo",system-ui,sans-serif;font-size:14px;line-height:1.5;letter-spacing:-.01em;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent;color-scheme:dark}
#ops[hidden]{display:none}
#ops .serif{font-family:"Noto Serif KR","Apple SD Gothic Neo",serif}
#ops .num{font-family:"Cormorant Garamond","Noto Serif KR",Georgia,serif;font-variant-numeric:lining-nums tabular-nums}
#ops :focus-visible{outline:2px solid var(--brass2);outline-offset:3px}
.ops-fog{position:absolute;inset:0;width:100%;height:100%;display:block}
.ops-stage{position:absolute;inset:0;touch-action:none;cursor:grab;overflow:hidden}
.ops-stage.grabbing{cursor:grabbing}
.ops-world{position:absolute;left:0;top:0;transform-origin:0 0}
.ops-links{position:absolute;left:0;top:0;width:1px;height:1px;overflow:visible;pointer-events:none}
.ops-links path{fill:none;stroke:var(--brass);stroke-opacity:.32;stroke-width:1.4;stroke-dasharray:2 7;animation:opsFlow 2.6s linear infinite}
.ops-links path.x{stroke-opacity:.16;stroke-dasharray:1 10;stroke-width:1.1}
.ops-links path.hot{stroke-opacity:.9;stroke-width:2.2;stroke-dasharray:7 6;animation-duration:.8s}
.ops-links circle{fill:var(--brass2);opacity:.8}
.ops-links circle.hot{fill:#FFF1C9;opacity:1}
@keyframes opsFlow{to{stroke-dashoffset:-18}}
@keyframes opsSpin{to{transform:rotate(360deg)}}
@keyframes opsPulse{0%{opacity:.7;transform:scale(.6)}100%{opacity:0;transform:scale(1.5)}}
@keyframes opsArrive{0%{opacity:0;filter:brightness(2.2) blur(3px)}100%{opacity:1;filter:none}}
@keyframes opsBreath{0%,100%{opacity:.5}50%{opacity:1}}
/* 첫 화면: 판·연결선·버튼·아래 칸을 완전히 숨김 (지워지는 것은 없음, 원을 누르면 다시 보임) */
.ops-links,.ops-bottom,.ops-dock,.ops-side{transition:opacity .7s ease .15s,visibility 0s}
#ops.intro .ops-panel,#ops.intro .ops-links,#ops.intro .ops-bottom,#ops.intro .ops-dock,#ops.intro .ops-side{opacity:0!important;visibility:hidden!important;pointer-events:none!important;transition:opacity .3s,visibility 0s linear .3s}
.ops-core{position:absolute;left:-150px;top:-150px;width:300px;height:300px;border-radius:50%;display:grid;place-items:center;cursor:pointer;background:radial-gradient(circle,rgba(201,162,39,.16) 0,rgba(16,20,27,.9) 52%,rgba(14,17,22,.55) 64%,rgba(14,17,22,0) 72%)}
.ops-core::before{content:"";position:absolute;inset:-14%;border-radius:50%;background:radial-gradient(circle,rgba(201,162,39,.05) 28%,rgba(201,162,39,.13) 46%,rgba(201,162,39,.05) 58%,rgba(201,162,39,0) 70%);pointer-events:none;animation:opsBreath 7s ease-in-out infinite}
#ops.listening .ops-core::before{background:radial-gradient(circle,rgba(208,100,112,.08) 28%,rgba(208,100,112,.22) 46%,rgba(208,100,112,.08) 58%,rgba(208,100,112,0) 70%)}
.ops-core>svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.ops-core .r1{animation:opsSpin 120s linear infinite}
.ops-core .r2{animation:opsSpin 70s linear infinite reverse}
.ops-core .r3{animation:opsSpin 18s linear infinite}
.c-line{fill:none;stroke:var(--brass);stroke-opacity:.55;stroke-width:1.2}
.c-line.faint{stroke-opacity:.22}
.c-ring-text{fill:var(--brass);font-family:"Cormorant Garamond",serif;font-size:12.5px;font-weight:700;letter-spacing:3.2px;opacity:.85}
.c-tick{stroke:var(--brass);stroke-opacity:.35;stroke-width:1}
.c-tick.big{stroke-opacity:.8;stroke-width:1.6}
.c-arc{fill:none;stroke:var(--brass2);stroke-width:2.2;stroke-opacity:.7}
.c-pulse{fill:none;stroke:var(--ox2);stroke-width:2;opacity:0;transform-box:view-box;transform-origin:0 0}
#ops.listening .c-pulse{animation:opsPulse 1.4s ease-out infinite}
#ops.listening .c-arc{stroke:var(--ox2);stroke-opacity:1}
#ops.listening .ops-core .r3{animation-duration:3s}
.core-in{position:relative;text-align:center;pointer-events:none}
.core-word{font-family:"Cormorant Garamond","Noto Serif KR",Georgia,serif;font-size:60px;font-weight:600;line-height:1;letter-spacing:.12em;padding-left:.12em;color:var(--parch);text-shadow:0 0 26px rgba(224,190,87,.45),0 0 2px rgba(0,0,0,.9)}
.core-state{margin-top:12px;font-size:11.5px;font-weight:600;color:var(--brass);letter-spacing:.08em;opacity:.85}
#ops.listening .core-state{color:var(--ox2)}
/* 판: 테두리·상자 없이 떠 있는 글자. 읽기 쉽게 글자 그림자와 가장자리가 없는 어두운 번짐만 둠 */
.ops-panel{position:absolute;left:0;top:0;z-index:1;isolation:isolate;box-sizing:border-box;padding:13px 16px 10px;color:var(--parch);background:none;border:0;box-shadow:none;text-shadow:0 1px 2px rgba(5,6,9,.95),0 0 14px rgba(5,6,9,.9);transition:opacity .6s ease .1s,filter .4s,visibility 0s;cursor:grab}
.ops-panel::before{content:"";position:absolute;inset:-46px -60px;z-index:-1;background:radial-gradient(farthest-side,rgba(8,10,14,.62) 0,rgba(8,10,14,.55) 58%,rgba(8,10,14,.28) 82%,rgba(8,10,14,0) 100%);pointer-events:none;transition:opacity .4s}
.ops-panel.dim{opacity:.13;filter:saturate(.4)}
.ops-panel.hot::before{background:radial-gradient(farthest-side,rgba(8,10,14,.74) 0,rgba(8,10,14,.66) 60%,rgba(8,10,14,.32) 84%,rgba(8,10,14,0) 100%)}
.ops-panel.hot .ops-ph h2,.ops-panel:focus-visible .ops-ph h2{color:#FFF3CF;text-shadow:0 0 18px rgba(224,190,87,.6),0 1px 2px rgba(5,6,9,.95)}
#ops .ops-panel:focus-visible{outline:none}
.ops-panel.tossing{opacity:0;filter:blur(2px);transition:opacity .45s,filter .45s}
.ops-panel.arrive{animation:opsArrive .55s ease-out}
.ops-panel[hidden]{display:none}
.ops-ph{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 10px;margin:0 0 14px}
.ops-en{font-family:"Cormorant Garamond",serif;font-weight:700;font-size:12.5px;letter-spacing:.24em;color:var(--brass)}
.ops-ph h2{margin:0;font-family:"Noto Serif KR",serif;font-size:21px;font-weight:700;color:var(--parch);transition:color .4s,text-shadow .4s}
.ops-x{margin-left:auto;align-self:center;width:30px;height:30px;border:0;border-radius:50%;background:none;color:var(--parch3);font-size:19px;line-height:1;cursor:pointer}
.ops-x:hover{color:var(--parch);text-shadow:0 0 12px rgba(224,190,87,.6)}
.ops-pf{display:flex;align-items:center;gap:8px;margin-top:14px}
.ops-path{font-size:11px;color:var(--parch3);margin-right:auto}
.ops-more{margin-left:auto;min-height:30px;padding:0 4px;border:0;background:none;color:var(--brass);font:600 12px/1 "Noto Sans KR",sans-serif;cursor:pointer}
.ops-more:hover{color:var(--brass2);text-decoration:underline}
.ops-center{display:flex;justify-content:center}
.ops-split{display:flex;align-items:center;gap:16px}
.ops-split>.ops-center{flex:none}
#ops.tall .ops-split{flex-direction:column;align-items:stretch;gap:6px}
.ops-dial,.ops-radar{width:196px;height:196px;overflow:visible}
.ops-sub.first{margin-top:0}
.d-rim{fill:rgba(201,162,39,.035);stroke:var(--brass-d);stroke-width:1}
.d-ring{fill:none;stroke:var(--brass);stroke-opacity:.5;stroke-width:1}
.d-ring.thin{stroke-opacity:.18}
.d-tick{stroke:var(--brass);stroke-opacity:.55;stroke-width:1}
.d-tick.fine{stroke-opacity:.25}
.d-tick.big{stroke-opacity:1;stroke-width:1.8}
.d-lab{fill:var(--parch3);font-family:"Cormorant Garamond",serif;font-size:12px;font-weight:700}
.d-ev{fill:none;stroke-width:9;stroke-linecap:butt;cursor:help}
.d-ev.co{stroke:var(--brass)}
.d-ev.me{stroke:var(--verd2)}
.d-ev.past{stroke-opacity:.35}
.d-allday{fill:none;stroke:var(--verd2);stroke-width:2;stroke-dasharray:3 3}
.d-hand{stroke:var(--ox2);stroke-width:2;stroke-linecap:round}
.d-pin{fill:var(--ox2)}
.d-num{fill:var(--parch);font-family:"Cormorant Garamond",serif;font-size:38px;font-weight:600}
.d-cap{fill:var(--parch2);font-size:10.5px}
.r-ring{fill:none;stroke:var(--brass);stroke-opacity:.3;stroke-width:1}
.r-lab{fill:var(--parch3);font-size:9px}
.r-axis{stroke:var(--brass);stroke-opacity:.12}
.r-sweep{transform-box:view-box;transform-origin:0 0;animation:opsSpin 7s linear infinite}
.r-wedge{fill:var(--brass);fill-opacity:.09}
.r-edge{stroke:var(--brass2);stroke-opacity:.6;stroke-width:1.2}
.r-dot{fill:var(--parch2);cursor:help}
.r-dot.warm{fill:var(--brass2)}
.r-dot.hot{fill:var(--ox2)}
.r-pulse{fill:none;stroke:var(--ox2);stroke-width:1.5;transform-box:fill-box;transform-origin:50% 50%;animation:opsPulse 1.8s ease-out infinite}
.ops-list{list-style:none;margin:10px 0 0;padding:0;display:grid;gap:8px}
.ops-list li{display:flex;gap:10px;align-items:baseline;font-size:14.5px;font-weight:500;line-height:1.4;min-width:0}
.ops-list .k{flex:none;min-width:44px;font-size:17px;font-weight:700;color:var(--brass)}
.ops-list .k.warn{color:var(--ox2)}
.ops-list .t{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ops-note{margin:8px 0 0;font-size:12.5px;color:var(--parch3)}
.ops-date{margin:0 0 6px;font-size:14px;color:var(--parch2)}
.ops-brief{margin:0;padding-left:20px;display:grid;gap:4px;font-size:14px;line-height:1.45}
.ops-brief li::marker{color:var(--brass);font-family:"Cormorant Garamond",serif;font-weight:700}
.ops-sub{display:flex;align-items:baseline;gap:8px;margin:12px 0 0;font-size:13px}
.ops-sub b{font-family:"Noto Serif KR",serif;font-weight:700}
.ops-count{margin-left:auto;font-size:16px;font-weight:700;color:var(--brass)}
.ops-tag{display:inline-flex;align-items:center;padding:0;min-height:19px;border:0;font-size:10.5px;font-weight:700;letter-spacing:.06em;color:var(--brass2);white-space:nowrap;flex:none}
.ops-tag::before{content:"◆";margin-right:4px;font-size:7px;opacity:.8}
.ops-tag.ex{color:var(--ox2)}
.ops-lock{display:inline-flex;align-items:center;min-height:22px;padding:0;border:0;background:none;color:var(--brass);font:600 11.5px/1 "Noto Sans KR",sans-serif;text-decoration:underline dotted;text-underline-offset:3px;text-shadow:inherit;cursor:pointer}
.ops-row{display:flex;align-items:center;gap:14px}
.ops-grow{flex:1;min-width:0}
.ops-big{font-size:52px;font-weight:600;line-height:1;color:var(--parch)}
.ops-big small{margin-left:4px;font-family:"Noto Sans KR",sans-serif;font-size:13px;font-weight:500;color:var(--parch2)}
.ops-cap2{margin-top:4px;font-size:11.5px;color:var(--parch3)}
.ops-gauge{flex:none;overflow:visible}
.g-bg{fill:none;stroke:var(--brass);stroke-opacity:.14;stroke-width:7}
.g-fg{fill:none;stroke:var(--brass);stroke-width:7;stroke-linecap:butt}
.ops-gauge.under .g-fg{stroke:var(--ox2)}
.g-tick{stroke:var(--brass);stroke-opacity:.35;stroke-width:.8}
.g-tgt{stroke:var(--parch);stroke-width:1.6}
.g-num{fill:var(--parch);font-family:"Cormorant Garamond",serif;font-size:19px;font-weight:700}
.g-sub{fill:var(--parch3);font-size:9px}
.ops-cols,.ops-spark{display:block;width:100%;height:auto;margin-top:10px;overflow:visible}
.c-bar{fill:var(--brass);fill-opacity:.32;cursor:help}
.c-now{fill:var(--brass);cursor:help}
.c-tgt{stroke:var(--parch);stroke-opacity:.5;stroke-dasharray:3 3}
.c-lab{fill:var(--parch3);font-family:"Cormorant Garamond",serif;font-size:11px;font-weight:700}
.s-area{fill:var(--brass);fill-opacity:.1}
.s-line{fill:none;stroke:var(--brass);stroke-width:1.8}
.s-dot{fill:var(--brass);cursor:help}
.s-now{fill:var(--brass2);stroke:#fff3cf;stroke-width:1;cursor:help}
.ops-hbars,.ops-plants{list-style:none;margin:8px 0 0;padding:0;display:grid;gap:6px}
.ops-hbars li,.ops-plants li{display:grid;grid-template-columns:minmax(0,7.5em) 1fr 4.4em;align-items:center;gap:8px;font-size:12px;cursor:help}
.hb-n{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--parch2)}
.hb-b{position:relative;height:7px;background:rgba(201,162,39,.12)}
.hb-b i{position:absolute;left:0;top:0;bottom:0;background:var(--brass)}
.hb-b i.ok{background:var(--verd2)}
.hb-b em{position:absolute;top:-3px;bottom:-3px;width:1.5px;background:var(--parch);opacity:.7}
.hb-v{text-align:right;font-size:15px;font-weight:700;color:var(--parch)}
.hb-v.ok{color:var(--verd2)}
.ops-chips{display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:10px;font-size:12px;color:var(--parch3)}
.ops-chips b{font-size:16px;color:var(--parch);margin-left:2px}
.ops-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:6px}
.ops-stats div{padding:2px 4px;text-align:center}
.ops-stats b{display:block;font-size:28px;line-height:1.1;color:var(--parch);text-shadow:0 0 16px rgba(224,190,87,.25),0 1px 2px rgba(5,6,9,.95)}
.ops-stats .warn b{color:var(--ox2)}
.ops-stats span{font-size:10.5px;color:var(--parch3)}
.ops-goals{display:flex;justify-content:space-around;gap:6px}
.ops-goal{display:flex;flex-direction:column;align-items:center;gap:4px;max-width:96px;text-align:center;font-size:11.5px;line-height:1.3;color:var(--parch2);cursor:help}
.ops-const{width:100%;height:auto;display:block;overflow:visible}
.k-star{fill:var(--parch);opacity:.35}
.k-edge{stroke:var(--brass);stroke-opacity:.45;stroke-width:1}
.k-node{cursor:help}
.k-node circle{fill:var(--parch2)}
.k-node.co circle{fill:var(--brass)}
.k-node.c circle{fill:var(--brass2);stroke:#fff3cf;stroke-width:1}
.k-node text{fill:var(--parch2);font-size:10px}
.k-node.c text{fill:var(--parch);font-family:"Noto Serif KR",serif;font-size:11.5px;font-weight:700}
.ops-panel.doc{cursor:default}
.ops-panel.doc .ops-ph{cursor:grab}
.ops-scroll{max-height:560px;overflow:auto;overscroll-behavior:contain;-webkit-user-select:text;user-select:text;touch-action:pan-y;scrollbar-width:thin;scrollbar-color:var(--brass-d) transparent}
.ops-doc{--bg:transparent;--surface:transparent;--card:transparent;--line:transparent;--line-strong:transparent;--text:#E8DCC0;--muted:#BDB297;--faint:#8C836F;--accent:#C9A227;--accent-soft:rgba(201,162,39,.12);--accent-line:transparent;--on-accent:#0E1116;--navy:#E8DCC0;--on-navy:#0E1116;--warn:#E07A85;--warn-soft:rgba(122,31,43,.4);--ok:#98BBA0;--ok-soft:rgba(110,139,116,.2);--item:transparent;--shadow:none;color:var(--text);font-size:14px}
.ops-doc ul.list>li,.ops-doc .slot,.ops-doc .kpi,.ops-doc .viz-box,.ops-doc .viz-g{border:0;padding-left:0;padding-right:0}
.ops-doc ul.list{gap:12px}
.ops-doc table th,.ops-doc table td{border:0!important;padding:6px 10px 6px 0}
.ops-doc table thead th{color:var(--brass);font-weight:700;letter-spacing:.04em}
.ops-doc .bar{background:rgba(201,162,39,.14)}
.ops-doc .empty{border:0}
.ops-doc .subtabs a{border:0}
.ops-doc .subtabs a[aria-current="page"]{background:rgba(201,162,39,.16);color:var(--parch)}
.ops-doc section.card{margin:0;padding:0;background:transparent;box-shadow:none}
.ops-doc section.card>h2{display:none}
.ops-doc .tag{background:transparent}
.ops-doc .card h3{font-family:"Noto Serif KR",serif}
.ops-help h3{margin:12px 0 6px;font-family:"Noto Serif KR",serif;font-size:14px;color:var(--brass)}
.ops-help h3:first-child{margin-top:0}
.ops-help p{margin:0;display:flex;flex-wrap:wrap;gap:6px}
.ops-help ul{margin:0;padding-left:18px;font-size:13px;color:var(--parch2);display:grid;gap:4px}
.ops-ex-chip{min-height:30px;padding:0 12px;border:0;border-radius:999px;background:rgba(201,162,39,.1);color:var(--parch);font:500 12.5px/1 "Noto Sans KR",sans-serif;cursor:pointer}
.ops-ex-chip:hover{background:rgba(201,162,39,.2);color:#fff}
.ops-top{position:absolute;left:0;right:0;top:0;z-index:3;display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:start;gap:10px;padding:12px 18px 26px;padding-top:calc(12px + env(safe-area-inset-top));background:linear-gradient(180deg,rgba(8,10,14,.88) 38%,rgba(8,10,14,0));pointer-events:none;transition:background .6s}
#ops.intro .ops-top{background:none;padding-top:calc(30px + env(safe-area-inset-top))}
.ops-side{display:flex;flex-wrap:wrap;align-items:center;align-content:flex-start;gap:6px;min-width:0;pointer-events:auto}
.ops-side.r{justify-content:flex-end}
.ops-clock{grid-column:2;text-align:center;line-height:1;pointer-events:none;-webkit-user-select:none;user-select:none}
.ops-time{font-size:clamp(56px,7vw,92px);font-weight:600;line-height:.92;letter-spacing:.03em;color:var(--parch);text-shadow:0 0 30px rgba(224,190,87,.38),0 0 2px rgba(0,0,0,.9);transition:font-size .6s ease}
#ops.intro .ops-time{font-size:clamp(84px,13vw,140px)}
.ops-date{margin-top:6px;font-size:clamp(13px,1.3vw,17px);color:var(--parch2);letter-spacing:.08em;text-shadow:0 1px 3px rgba(0,0,0,.9)}
.ops-upd{font-size:11px;color:var(--parch3);font-variant-numeric:tabular-nums;margin-right:4px}
.ops-btn{display:inline-flex;align-items:center;gap:6px;min-height:34px;padding:0 13px;border:0;border-radius:999px;background:rgba(232,220,192,.07);color:var(--parch);font:600 12px/1 "Noto Sans KR",sans-serif;text-decoration:none;cursor:pointer;white-space:nowrap;text-shadow:0 1px 2px rgba(0,0,0,.8)}
.ops-btn:hover{background:rgba(201,162,39,.18);color:#fff}
.ops-btn[aria-pressed="false"]{color:var(--parch3)}
.ops-btn[hidden]{display:none}
.ops-bottom{position:absolute;left:0;right:0;bottom:0;z-index:3;display:flex;flex-direction:column;align-items:center;gap:8px;padding:30px 16px calc(24px + env(safe-area-inset-bottom));background:linear-gradient(0deg,rgba(10,12,16,.96) 45%,rgba(10,12,16,0));pointer-events:none}
.ops-bottom>*{pointer-events:auto}
.ops-cap{min-height:21px;max-width:min(760px,94vw);margin:0;text-align:center;font-size:13.5px;line-height:1.5;color:var(--parch2)}
.ops-cap .heard{margin-right:8px;font-family:"Noto Serif KR",serif;font-style:italic;color:var(--parch)}
.ops-inline{color:var(--brass)}
.ops-ctl{display:flex;align-items:center;gap:12px;width:min(760px,100%)}
.ops-help-btn{flex:none;width:40px;height:40px;border:0;border-radius:50%;background:rgba(232,220,192,.08);color:var(--brass);font:700 17px/1 "Cormorant Garamond",serif;cursor:pointer}
.ops-mic{flex:none;position:relative;width:66px;height:66px;display:grid;place-items:center;border:1.5px solid var(--brass);border-radius:50%;background:radial-gradient(circle,#1c222b 0,#0E1116 70%);color:var(--brass);cursor:pointer;box-shadow:0 0 0 4px rgba(201,162,39,.1),0 0 26px rgba(201,162,39,.2)}
.ops-mic svg{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round}
.ops-mic svg rect{fill:currentColor;stroke:none}
.ops-mic .lab{position:absolute;bottom:-17px;left:50%;transform:translateX(-50%);font-size:10px;font-weight:600;color:var(--parch3);white-space:nowrap}
.ops-mic[aria-pressed="true"]{color:#fff;border-color:var(--ox2);background:radial-gradient(circle,#5a1a24 0,#2a0f14 75%);box-shadow:0 0 0 6px rgba(208,100,112,.18),0 0 34px rgba(208,100,112,.45)}
.ops-mic.off{opacity:.45}
.ops-cmd{flex:1;display:flex;align-items:center;min-width:0;border:0;border-radius:999px;background:rgba(232,220,192,.08);transition:box-shadow .3s,background .3s}
.ops-cmd input{flex:1;min-width:0;min-height:42px;padding:0 6px 0 16px;border:0;background:transparent;color:var(--parch);font:400 16px/1 "Noto Sans KR",sans-serif;outline:none}
.ops-cmd input::placeholder{color:var(--parch3);font-size:13.5px}
.ops-cmd button{flex:none;width:42px;height:42px;border:0;background:none;color:var(--brass);font-size:17px;cursor:pointer}
.ops-cmd:focus-within{background:rgba(232,220,192,.12);box-shadow:0 0 22px rgba(201,162,39,.25)}
.ops-dock{position:absolute;left:16px;right:16px;bottom:calc(134px + env(safe-area-inset-bottom));z-index:3;display:flex;flex-wrap:wrap;gap:6px;pointer-events:none}
.ops-chip{pointer-events:auto;min-height:30px;padding:0 12px;border:0;border-radius:999px;background:rgba(232,220,192,.08);color:var(--parch2);font:600 12px/1 "Noto Sans KR",sans-serif;cursor:pointer}
.ops-chip:hover{color:var(--parch);background:rgba(201,162,39,.18)}
body.mode-map #unlockPanel.open{border:0;background:rgba(10,12,16,.94);box-shadow:0 0 70px 30px rgba(0,0,0,.6)}
@media (max-width:720px){
.ops-top{padding:10px 10px 22px;padding-top:calc(10px + env(safe-area-inset-top));gap:6px}
.ops-upd{display:none}
.ops-time{font-size:52px}
.ops-btn{min-height:30px;padding:0 10px;font-size:11px}
.ops-top .ops-tag.ex{display:none}
.ops-ctl{flex-wrap:wrap;justify-content:center;gap:10px 18px}
.ops-cmd{order:3;flex-basis:100%}
.ops-bottom{padding-top:22px;background:linear-gradient(0deg,rgba(10,12,16,.98) 62%,rgba(10,12,16,0))}
.ops-dock{bottom:calc(168px + env(safe-area-inset-bottom))}
}
@media (prefers-reduced-motion: reduce){
.ops-core>svg,.ops-core::before,.r-sweep,.r-pulse,.c-pulse,.ops-links path{animation:none!important}
.ops-panel,.ops-time,.ops-links,.ops-bottom,.ops-dock,.ops-side{transition:none!important}
}`;
    document.head.append(h('style', { id: 'ops-style' }, css));
  }
})();

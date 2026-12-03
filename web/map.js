// 왓슨 작전실 — 주인 화면의 기본 모양 (2026-12-03 개편: 221B 방)
// - 가운데 큰 'watson' 원만 또렷하고, 나머지는 흐린 배경입니다(심도 효과).
//   왼쪽: 책상 위에 흩어진 서류(생산 현황·일정·할 일 …, 진짜 데이터). 마우스를 올리거나 누르면 또렷하게 앞으로 나옵니다.
//   오른쪽: 일하는 AI 직원들(화면·서버·저장소·연결·잠금·알림·두뇌·검사) 그림. SVG·CSS로만 그림.
//   전체: 담배 연기·안개가 천천히 흐르는 층(캔버스, 낮은 해상도·초당 장면 수 제한, 움직임 줄이기 설정이면 멈춤).
// - '눌러서 들어가기' 첫 화면은 없앴습니다. 잠금(비밀번호)을 지나면 바로 이 화면입니다.
// - 아래 명령 칸(글 입력·?·말하기 버튼)은 없앴습니다. 가운데 왓슨을 누르면 듣기 시작합니다. 도움말은 "도움말"이라고 말하면 뜹니다.
// - 데이터는 index.html 이 넘겨 주는 창구(api)에서만 읽습니다. 이 파일은 바깥으로 아무것도 보내지 않습니다.
//   (음성 인식은 브라우저 기능입니다. 크롬은 소리를 구글 서버에서 글자로 바꿉니다.)
// - 외부 라이브러리·그림 파일 없음. CSP: 이 파일은 script-src 'self' 로 읽히고, 스타일은 <style> 로 넣습니다(style-src 'unsafe-inline').
(function () {
  'use strict';
  if (typeof document === 'undefined') return;

  // ---------- 작은 도구 ----------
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
  let api = null, built = false, visible = false;
  let root, smoke, sctx, desk, staff, veil, coreEl, topHud, clockEl, capEl, capHeard, capSaid, voiceBtn, lockBtn, outBtn, updEl, exEl, homeBtn, docEl, docBody, docTitle, docEn, docPath, docMore;
  let vw = 0, vh = 0, tall = false;
  const panels = new Map();
  let zTop = 10, focusId = null, docView = null;

  // ---------- 서류(판) 목록 ----------
  // deco: 핀(pin) · 클립(clip) · 테이프(tape) 모양
  const DEFS = [
    { id: 'production', en: 'THE WORKS', ko: '생산 현황', view: 'production', w: 410, build: pProduction, example: true, deco: '' },
    { id: 'schedule', en: 'TIMEPIECE', ko: '일정', view: 'schedule', w: 450, build: pSchedule, deco: 'pin' },
    { id: 'ideas', en: 'MIND PALACE', ko: '생각 지도', view: 'ideas', w: 430, build: pIdeas, deco: 'clip' },
    { id: 'tasks', en: 'OPEN CASES', ko: '할 일', view: 'tasks', w: 450, build: pTasks, deco: '' },
    { id: 'brief', en: 'DAILY BRIEF', ko: '오늘 브리핑', view: 'today', w: 450, build: pBrief, deco: 'tape' },
    { id: 'channel', en: 'THE GAZETTE', ko: '숏폼 채널', view: 'sf-stats', w: 410, build: pChannel, example: true, deco: 'pin' },
    { id: 'equipment', en: 'MACHINERY', ko: '설비', view: 'equipment', w: 400, build: pEquipment, example: true, deco: 'clip' },
    { id: 'study', en: 'STUDIES', ko: '학습', view: 'study', w: 400, build: pStudy, deco: '' },
  ];
  // 서류 놓는 자리: [가로 비율, 세로 비율, 기울기(도)]. 넓은 화면은 왼쪽 책상, 세로 화면은 화면 전체에 흩음.
  const SLOT_WIDE = { production: [0.27, 0.15, -8], schedule: [0.74, 0.19, 7], ideas: [0.22, 0.40, 4], tasks: [0.72, 0.46, -11], brief: [0.30, 0.66, 10], channel: [0.80, 0.72, -5], equipment: [0.18, 0.91, -3], study: [0.70, 0.95, 12] };
  const SLOT_TALL = { channel: [0.50, 0.05, 3], schedule: [0.16, 0.20, -8], tasks: [0.84, 0.17, 9], production: [0.10, 0.50, 6], ideas: [0.90, 0.47, -7], brief: [0.22, 0.80, -10], study: [0.80, 0.86, 5], equipment: [0.50, 0.97, -4] };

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

  // ---------- 서류(판) 만들기 ----------
  const interactive = (el) => el.closest('button, a, input, select, textarea, summary, label, .ops-lock, .lock-chip, details');
  function makePanel(def) {
    const el = h('section', { class: 'ops-panel paper' + (def.deco ? ' ' + def.deco : ''), 'data-id': def.id, tabindex: 0, 'aria-labelledby': `opsh-${def.id}`, style: `width:${def.w}px` });
    const head = h('header', { class: 'ops-ph' },
      h('span', { class: 'ops-en' }, def.en),
      h('h2', { id: `opsh-${def.id}` }, def.ko),
      def.example ? exTag() : null,
      h('button', { class: 'ops-x', type: 'button', title: '제자리로 (Esc)', 'aria-label': `${def.ko} 제자리로`, onclick: (e) => { e.stopPropagation(); unfocus(); } }, '×'));
    const body = h('div', { class: 'ops-pb' });
    const foot = h('footer', { class: 'ops-pf' }, h('button', { class: 'ops-more', type: 'button', onclick: (e) => { e.stopPropagation(); openDoc(def.view); } }, '자세히 보기 ›'));
    el.append(head, body, foot);
    const p = { id: def.id, def, el, body };
    el.style.zIndex = String(2 + panels.size);
    el.addEventListener('click', (e) => { if (interactive(e.target)) return; if (focusId !== p.id) focusPanel(p); });
    el.addEventListener('keydown', (e) => { if (e.target === el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); focusPanel(p); } });
    desk.append(el);
    panels.set(def.id, p);
    return p;
  }
  function fill(p) {
    const d = api && api.data();
    if (!d) { p.body.replaceChildren(note('불러오는 중…')); return; }
    let kids;
    try { kids = p.def.build(d); } catch (e) { console.error('ops', p.id, e); kids = [note('이 서류를 그리지 못했습니다.')]; }
    p.body.replaceChildren(...[].concat(kids).filter(Boolean));
  }

  // ---------- 배치: 가운데 원 · 왼쪽 서류 · 오른쪽 직원 ----------
  let coreBox = { cx: 0, cy: 0, D: 0 };
  function layout() {
    vw = window.innerWidth; vh = window.innerHeight;
    tall = vw < 560 || (vw < 900 && vh > vw * 1.1);
    root.classList.toggle('tall', tall);
    const cb = Math.max(60, clockEl.getBoundingClientRect().bottom || 120);
    const gap = tall ? 18 : 6;
    let D = tall ? Math.min(vw * 0.85, vh * 0.55) : Math.min(vh * 0.75, vw * 0.5);
    let cy = tall ? Math.max(cb + gap + D / 2, vh * 0.42) : Math.max(cb + gap + D / 2, vh * 0.5);
    if (cy + D / 2 > vh - 8) { D = Math.max(150, vh - 8 - cb - gap); cy = cb + gap + D / 2; }
    const cx = vw / 2;
    coreBox = { cx, cy, D };
    // 원 그림은 300px 상자(바깥 고리 지름 286px)를 키워서 씀 → 글자·고리 비율 그대로
    coreEl.style.transform = `translate(${(cx - 150).toFixed(1)}px, ${(cy - 150).toFixed(1)}px) scale(${(D / 286).toFixed(4)})`;
    // 서류
    const slots = tall ? SLOT_TALL : SLOT_WIDE;
    let x0 = 0, x1 = vw, y0 = 0, y1 = vh, s;
    if (tall) s = clamp((vw / 390) * 0.46, 0.36, 0.62);
    else { x1 = Math.max(vw * 0.26, cx - D * 0.36); y0 = vh * 0.04; s = clamp(Math.min((vh / 1080) * 0.66, (x1 * 0.62) / 450), 0.34, 0.85); }
    for (const p of panels.values()) {
      const [fx, fy, r] = slots[p.id] || [0.5, 0.5, 0];
      p.el.style.width = `${tall ? 350 : p.def.w}px`;
      p.el.style.setProperty('--x', `${(x0 + fx * (x1 - x0)).toFixed(1)}px`);
      p.el.style.setProperty('--y', `${(y0 + fy * (y1 - y0)).toFixed(1)}px`);
      p.el.style.setProperty('--r', `${r}deg`);
      p.el.style.setProperty('--s', s.toFixed(3));
      // 마우스를 올렸을 때(1.3배) 화면 밖으로 나가지 않게 자리를 당김
      const hs = s * 1.3, hw = (p.el.offsetWidth || p.def.w) * hs / 2, hh = (p.el.offsetHeight || 300) * hs / 2;
      const px = x0 + fx * (x1 - x0), py = y0 + fy * (y1 - y0), topY = (topHud.offsetHeight || 60) * 0.5;
      p.el.style.setProperty('--hx', `${clamp(px, hw + 8, Math.max(hw + 8, vw - hw - 8)).toFixed(1)}px`);
      p.el.style.setProperty('--hy', `${clamp(py, topY + hh + 8, Math.max(topY + hh + 8, vh - hh - 8)).toFixed(1)}px`);
    }
    // 직원 그림
    if (tall) Object.assign(staff.style, { left: '0px', width: `${vw}px`, top: `${(vh * 0.52).toFixed(0)}px`, height: `${(vh * 0.48).toFixed(0)}px` });
    else { const sl = cx + D * 0.36; Object.assign(staff.style, { left: `${sl.toFixed(0)}px`, width: `${Math.max(160, vw - sl).toFixed(0)}px`, top: `${(vh * 0.06).toFixed(0)}px`, height: `${(vh * 0.94).toFixed(0)}px` }); }
    if (focusId) placeFocus(panels.get(focusId));
    resizeSmoke();
  }

  // ---------- 서류 앞으로 가져오기 ----------
  function placeFocus(p) {
    if (!p) return;
    const w = p.el.offsetWidth || p.def.w, hh = p.el.offsetHeight || 300;
    const fs = Math.min(tall ? 1.05 : 1.4, (vw - 24) / w, (vh - 90) / hh);
    p.el.style.setProperty('--fx', `${(vw / 2).toFixed(1)}px`);
    p.el.style.setProperty('--fy', `${(vh / 2 + (tall ? 0 : 10)).toFixed(1)}px`);
    p.el.style.setProperty('--fs', Math.max(0.4, fs).toFixed(3));
  }
  function focusPanel(p) {
    if (!p) return;
    closeDoc(true);
    if (focusId && focusId !== p.id) { const q = panels.get(focusId); if (q) q.el.classList.remove('focus'); }
    placeFocus(p);
    p.el.classList.add('focus');
    focusId = p.id;
    setVeil();
  }
  function unfocus(keepVeil) {
    if (focusId) { const q = panels.get(focusId); if (q) q.el.classList.remove('focus'); }
    focusId = null;
    if (!keepVeil) setVeil();
  }
  function setVeil() {
    const on = !!focusId || (docEl && !docEl.hidden);
    veil.classList.toggle('on', on);
    root.classList.toggle('focused', on);
  }

  // ---------- 문서(자세히 보기 · 도움말) ----------
  function buildDoc() {
    docEn = h('span', { class: 'ops-en' }, 'DOSSIER');
    docTitle = h('h2', { id: 'opsDocTitle' }, '');
    docBody = h('div', { class: 'ops-pb ops-scroll' });
    docPath = h('span', { class: 'ops-path' }, '');
    docMore = h('button', { class: 'ops-more', type: 'button', onclick: (e) => { e.stopPropagation(); if (docView && docView !== 'help') api.classic(docView); } }, '목록 화면에서 열기 ›');
    docEl = h('section', { class: 'ops-panel doc', hidden: true, tabindex: -1, role: 'dialog', 'aria-labelledby': 'opsDocTitle' },
      h('header', { class: 'ops-ph' }, docEn, docTitle, h('button', { class: 'ops-x', type: 'button', title: '닫기 (Esc)', 'aria-label': '닫기', onclick: (e) => { e.stopPropagation(); closeDoc(); } }, '×')),
      docBody, h('footer', { class: 'ops-pf' }, docPath, docMore));
    return docEl;
  }
  function showDoc(en, title, path, content, view) {
    unfocus(true);
    docView = view;
    docEn.textContent = en; docTitle.textContent = title; docPath.textContent = path || '';
    docMore.hidden = view === 'help';
    docBody.replaceChildren(content);
    docEl.hidden = false; docBody.scrollTop = 0;
    setVeil();
    try { docEl.focus({ preventScroll: true }); } catch { /* 없음 */ }
  }
  function openDoc(viewId) {
    const v = api && api.renderView(viewId);
    if (!v) { reply('그 화면은 아직 띄울 수 없습니다.'); return false; }
    showDoc('DOSSIER', v.name, v.path, h('div', { class: 'ops-doc' }, v.el || note('이 화면에 보여 줄 것이 없습니다.')), viewId);
    return true;
  }
  function closeDoc(keepVeil) {
    if (!docEl || docEl.hidden) return false;
    docEl.hidden = true; docView = null; docBody.replaceChildren();
    if (!keepVeil) setVeil();
    return true;
  }
  // 221B: 처음 모습(서류는 제자리, 문서는 닫힘)
  function reset() { closeDoc(true); unfocus(true); setVeil(); }

  // ---------- 오른쪽 배경: 일하는 AI 직원들 (SVG·CSS로만 그림) ----------
  function station(x, y, k, role, kind, i) {
    const dl = (n) => `animation-delay:-${(n * 0.7 + hash01(role + n) * 2.4).toFixed(2)}s`;
    const g = S('g', { transform: `translate(${x} ${y}) scale(${k})` });
    g.append(S('ellipse', { cx: -40, cy: -20, rx: 82, ry: 58, fill: 'url(#stLamp)', class: 'st-glow', style: dl(1) }));
    // 사람 (앞을 보고 앉음)
    const fig = S('g', { class: 'st-fig' + (i % 3 === 1 ? ' nod' : ''), style: dl(2) },
      S('path', { d: 'M-24 2 C-26 -30 -16 -44 0 -46 C16 -44 26 -30 24 2 Z', fill: '#1d222b' }),
      S('rect', { x: -4, y: -53, width: 8, height: 9, fill: '#1d222b' }),
      S('circle', { cy: -63, r: 11, fill: '#262c37' }));
    if (i % 4 === 0) fig.append(S('rect', { x: -9, y: -94, width: 18, height: 22, fill: '#0c0e12' }), S('rect', { x: -15, y: -74, width: 30, height: 4, fill: '#0c0e12' }));
    else if (i % 4 === 2) fig.append(S('path', { d: 'M-11 -69 A11 11 0 0 1 11 -69 Z', fill: '#0c0e12' }), S('rect', { x: -16, y: -70, width: 32, height: 3.5, rx: 1.5, fill: '#0c0e12' }));
    else if (i % 4 === 3) fig.append(S('path', { d: 'M-12 -67 Q0 -84 12 -67 L15 -65 L-15 -65 Z', fill: '#3a2f1f' }));
    g.append(fig);
    // 팔 (치기 · 쓰기)
    const arm = (side, cls, n) => S('g', { class: cls, style: dl(n) }, S('path', { d: side < 0 ? 'M-18 -32 Q-24 -12 -9 -5' : 'M18 -32 Q24 -12 9 -5', stroke: '#1d222b', 'stroke-width': 7, fill: 'none', 'stroke-linecap': 'round' }), S('circle', { cx: side * 9, cy: -5, r: 3.6, fill: '#8c7f68' }));
    // 책상
    g.append(S('rect', { x: -64, y: -4, width: 128, height: 7, fill: '#4a3522' }), S('rect', { x: -59, y: 3, width: 118, height: 32, fill: '#2b1f14' }), S('circle', { cx: 0, cy: 18, r: 2.2, fill: '#8a6f2a' }));
    // 등 (초록 갓)
    g.append(S('g', { class: 'st-lamp' },
      S('ellipse', { cx: -46, cy: -5, rx: 9, ry: 2.6, fill: '#6b5530' }), S('line', { x1: -46, y1: -5, x2: -46, y2: -30, stroke: '#6b5530', 'stroke-width': 2 }),
      S('path', { d: 'M-61 -28 L-31 -28 L-37 -39 L-55 -39 Z', fill: '#2f5d3a' }), S('ellipse', { cx: -46, cy: -27, rx: 11, ry: 2.4, fill: '#F4D27A', class: 'st-bulb', style: dl(4) })));
    if (kind === 'screen') {
      g.append(S('rect', { x: 16, y: -40, width: 42, height: 32, rx: 3, fill: '#0c1410', stroke: '#8a6f2a', 'stroke-width': 2 }),
        S('rect', { x: 20, y: -36, width: 34, height: 24, fill: '#6E8B74', class: 'st-scr', style: dl(5) }),
        S('rect', { x: 23, y: -32, width: 20, height: 2, fill: '#cfe3d2', class: 'st-txt', style: dl(6) }), S('rect', { x: 23, y: -27, width: 26, height: 2, fill: '#cfe3d2', class: 'st-txt', style: dl(7) }), S('rect', { x: 23, y: -22, width: 14, height: 2, fill: '#cfe3d2', class: 'st-txt', style: dl(8) }),
        S('rect', { x: 34, y: -8, width: 6, height: 4, fill: '#8a6f2a' }));
      g.append(arm(-1, 'st-hl', 3), arm(1, 'st-hr', 4));
    } else if (kind === 'type') {
      g.append(S('g', { class: 'st-sheet', style: dl(5) }, S('rect', { x: -13, y: -34, width: 26, height: 22, fill: '#e8dcc0' }), S('rect', { x: -9, y: -30, width: 18, height: 1.6, fill: '#6d604c' }), S('rect', { x: -9, y: -26, width: 14, height: 1.6, fill: '#6d604c' })),
        S('path', { d: 'M-24 -2 L24 -2 L18 -16 L-18 -16 Z', fill: '#26272b', stroke: '#8a6f2a', 'stroke-width': 1 }));
      g.append(arm(-1, 'st-hl', 3), arm(1, 'st-hr', 4));
      g.append(S('rect', { x: 30, y: -9, width: 22, height: 5, fill: '#d8ccb0' }), S('rect', { x: 32, y: -13, width: 20, height: 4, fill: '#cbbd9e' }));
    } else {
      g.append(S('rect', { x: -18, y: -9, width: 34, height: 6, fill: '#e8dcc0', transform: 'skewX(-20)' }));
      g.append(arm(-1, '', 3), S('g', { class: 'st-write', style: dl(4) }, S('path', { d: 'M18 -32 Q22 -14 8 -7', stroke: '#1d222b', 'stroke-width': 7, fill: 'none', 'stroke-linecap': 'round' }), S('circle', { cx: 8, cy: -7, r: 3.6, fill: '#8c7f68' }), S('line', { x1: 8, y1: -7, x2: 18, y2: -24, stroke: '#e8dcc0', 'stroke-width': 1.4 })));
      g.append(S('rect', { x: 26, y: -12, width: 26, height: 8, fill: '#5a2a26' }), S('rect', { x: 28, y: -18, width: 22, height: 6, fill: '#3d4a3a' }));
    }
    if (i % 2 === 0) {
      const cx0 = kind === 'screen' ? -22 : 40;
      g.append(S('rect', { x: cx0 - 5, y: -12, width: 10, height: 8, rx: 2, fill: '#d9cfb8' }), S('path', { d: `M${cx0 + 5} -10 q4 1 0 5`, stroke: '#d9cfb8', 'stroke-width': 1.4, fill: 'none' }));
      for (let j = 0; j < 2; j++) g.append(S('path', { d: `M${cx0 - 2 + j * 4} -14 q-4 -6 0 -12 q4 -6 0 -12`, stroke: '#d6cdb6', 'stroke-width': 1.5, fill: 'none', 'stroke-linecap': 'round', class: 'st-steam', style: dl(9 + j) }));
    }
    g.append(S('text', { x: 0, y: 52, 'text-anchor': 'middle', class: 'st-lab' }, role));
    return g;
  }
  function buildStaff() {
    const svg = S('svg', { viewBox: '0 0 600 800', preserveAspectRatio: 'xMidYMax slice', class: 'ops-staff-svg', 'aria-hidden': 'true' });
    svg.append(S('defs', null,
      S('radialGradient', { id: 'stLamp' }, S('stop', { offset: '0', 'stop-color': '#F4D27A', 'stop-opacity': '.75' }), S('stop', { offset: '1', 'stop-color': '#F4D27A', 'stop-opacity': '0' })),
      S('radialGradient', { id: 'stGas' }, S('stop', { offset: '0', 'stop-color': '#FFE7A8', 'stop-opacity': '.7' }), S('stop', { offset: '1', 'stop-color': '#FFE7A8', 'stop-opacity': '0' })),
      S('linearGradient', { id: 'stWin', x1: 0, y1: 0, x2: 0, y2: 1 }, S('stop', { offset: '0', 'stop-color': '#34404c' }), S('stop', { offset: '1', 'stop-color': '#171c23' }))));
    // 벽 · 창문 · 책장 · 바닥
    svg.append(S('rect', { x: 0, y: 0, width: 600, height: 270, fill: '#1b2029' }), S('rect', { x: 0, y: 266, width: 600, height: 534, fill: '#211a12' }), S('rect', { x: 0, y: 262, width: 600, height: 5, fill: '#2e2318' }));
    for (const wx of [40, 430]) svg.append(S('g', null, S('rect', { x: wx, y: 44, width: 130, height: 170, fill: 'url(#stWin)', stroke: '#3a2c1d', 'stroke-width': 6 }), S('line', { x1: wx + 65, y1: 44, x2: wx + 65, y2: 214, stroke: '#3a2c1d', 'stroke-width': 4 }), S('line', { x1: wx, y1: 129, x2: wx + 130, y2: 129, stroke: '#3a2c1d', 'stroke-width': 4 })));
    const shelf = S('g', null, S('rect', { x: 214, y: 34, width: 172, height: 222, fill: '#21170e' }));
    for (let r = 0; r < 4; r++) {
      let x = 220;
      while (x < 380) {
        const w = 5 + Math.floor(hash01(`bk${r}-${x}`) * 9), hh = 30 + hash01(`bh${r}-${x}`) * 16;
        shelf.append(S('rect', { x, y: 34 + 54 * r + (50 - hh), width: Math.min(w, 380 - x), height: hh, fill: ['#5a2a26', '#3d4a3a', '#6b5530', '#2d3442', '#4a3826'][Math.floor(hash01(`bc${r}-${x}`) * 5)] }));
        x += w + 1;
      }
      shelf.append(S('rect', { x: 214, y: 84 + 54 * r, width: 172, height: 4, fill: '#3a2c1d' }));
    }
    svg.append(shelf);
    // 천장에 걸린 가스등 둘
    for (const gx of [150, 470]) svg.append(S('g', null, S('line', { x1: gx, y1: 0, x2: gx, y2: 26, stroke: '#4a3a22', 'stroke-width': 2 }), S('circle', { cx: gx, cy: 34, r: 46, fill: 'url(#stGas)', class: 'st-gas' }), S('path', { d: `M${gx - 8} 26 L${gx + 8} 26 L${gx + 5} 40 L${gx - 5} 40 Z`, fill: '#8a6f2a' })));
    // 서류를 나르는 사람 (뒤쪽 벽 앞을 오감)
    svg.append(S('g', { transform: 'translate(0 300) scale(.6)' }, S('g', { class: 'st-courier' },
      S('circle', { cx: 0, cy: -70, r: 10, fill: '#262c37' }), S('rect', { x: -9, y: -92, width: 18, height: 18, fill: '#0c0e12' }), S('rect', { x: -14, y: -76, width: 28, height: 3.5, fill: '#0c0e12' }),
      S('path', { d: 'M-14 -58 L14 -58 L12 -14 L-12 -14 Z', fill: '#1d222b' }),
      S('g', { class: 'st-leg' }, S('line', { x1: -5, y1: -14, x2: -9, y2: 12, stroke: '#1d222b', 'stroke-width': 6, 'stroke-linecap': 'round' })),
      S('g', { class: 'st-leg b' }, S('line', { x1: 5, y1: -14, x2: 9, y2: 12, stroke: '#1d222b', 'stroke-width': 6, 'stroke-linecap': 'round' })),
      S('rect', { x: 10, y: -48, width: 20, height: 26, fill: '#e8dcc0', transform: 'rotate(-8 20 -35)' }))));
    const ST = [
      [150, 360, 0.6, '화면', 'screen'], [450, 362, 0.6, '서버', 'type'],
      [120, 480, 0.74, '저장소', 'write'], [440, 486, 0.74, '연결', 'screen'],
      [170, 610, 0.88, '잠금', 'type'], [455, 618, 0.88, '알림', 'screen'],
      [125, 742, 1.0, '두뇌', 'write'], [430, 748, 1.0, '검사', 'type'],
    ];
    ST.forEach(([x, y, k, role, kind], i) => svg.append(station(x, y, k, role, kind, i)));
    return h('div', { class: 'ops-staff', 'aria-hidden': 'true' }, svg);
  }

  // ---------- 담배 연기·안개 (캔버스 한 장, 낮은 해상도, 초당 장면 수 제한) ----------
  const SM = { sprites: [], fog: [], wisps: [], last: 0, emit: 0, raf: 0, k: 0.5, w: 0, h: 0 };
  const coarse = window.matchMedia ? matchMedia('(pointer: coarse)').matches : false;
  function smokeSprite(seed) {
    const c = document.createElement('canvas'); c.width = c.height = 160;
    const g = c.getContext('2d');
    for (let i = 0; i < 9; i++) {
      const x = 80 + (hash01(seed + 'x' + i) - 0.5) * 56, y = 80 + (hash01(seed + 'y' + i) - 0.5) * 44, r = 22 + hash01(seed + 'r' + i) * 20;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(214,206,188,.26)'); gr.addColorStop(0.55, 'rgba(196,188,170,.10)'); gr.addColorStop(1, 'rgba(186,178,160,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 160, 160);
    }
    return c;
  }
  function initSmoke() {
    SM.sprites = [0, 1, 2, 3].map((i) => smokeSprite('sm' + i));
    const n = coarse || tall ? 9 : 16;
    SM.fog = Array.from({ length: n }, (_, i) => ({
      x: hash01('fx' + i), y: 0.1 + hash01('fy' + i) * 0.95, r: 0.32 + hash01('fr' + i) * 0.4,
      vx: (0.35 + hash01('fv' + i)) * 0.0000075 * (hash01('fd' + i) > 0.3 ? 1 : -1), vy: -(0.000002 + hash01('fw' + i) * 0.000004),
      a: 0.16 + hash01('fa' + i) * 0.24, rot: hash01('fo' + i) * 6.28, vr: (hash01('fq' + i) - 0.5) * 0.00006, spr: i % 4, ph: hash01('fp' + i) * 6.28,
    }));
  }
  function resizeSmoke() {
    if (!smoke) return;
    SM.k = coarse || tall ? 0.4 : 0.5;
    SM.w = vw; SM.h = vh;
    smoke.width = Math.max(1, Math.round(vw * SM.k)); smoke.height = Math.max(1, Math.round(vh * SM.k));
    if (RM.matches) drawSmoke(performance.now(), 0);
  }
  // 담배 연기가 피어오르는 곳 (화면 비율): 왼쪽 책상 재떨이 · 오른쪽 직원 방
  const sources = () => (tall ? [[0.2, 0.99]] : [[0.3, 0.995], [Math.min(0.92, coreBox.cx / vw + (coreBox.D / vw) * 0.62), 0.97]]);
  function drawSmoke(t, dt) {
    const c = sctx, W = SM.w, H = SM.h, big = Math.max(W, H);
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, smoke.width, smoke.height); c.setTransform(SM.k, 0, 0, SM.k, 0, 0);
    // 1) 방 안에 가라앉은 안개
    for (const f of SM.fog) {
      if (dt) { f.x += f.vx * dt; f.y += f.vy * dt; f.rot += f.vr * dt; if (f.x > 1.35) f.x = -0.35; if (f.x < -0.35) f.x = 1.35; if (f.y < -0.3) f.y = 1.25; }
      const r = f.r * big, x = f.x * W, y = f.y * H + Math.sin(t * 0.00012 + f.ph) * 18;
      c.globalAlpha = f.a * (0.75 + 0.25 * Math.sin(t * 0.0002 + f.ph));
      c.save(); c.translate(x, y); c.rotate(f.rot); c.drawImage(SM.sprites[f.spr], -r, -r, r * 2, r * 2); c.restore();
    }
    // 2) 가늘게 피어오르는 담배 연기
    if (dt) {
      SM.emit += dt;
      const every = coarse || tall ? 520 : 300, cap = coarse || tall ? 18 : 34;
      while (SM.emit > every) {
        SM.emit -= every;
        if (SM.wisps.length < cap) for (const [sx, sy] of sources()) SM.wisps.push({ x: sx * W, y: sy * H, age: 0, life: 8000 + Math.random() * 4000, seed: Math.random() * 6.28, spr: Math.floor(Math.random() * 4), rot: Math.random() * 6.28 });
      }
      for (const w of SM.wisps) { w.age += dt; w.y -= dt * (0.028 + 0.01 * Math.sin(w.seed)); w.x += Math.sin(w.age * 0.0011 + w.seed) * dt * 0.022 + dt * 0.006; w.rot += dt * 0.0002; }
      SM.wisps = SM.wisps.filter((w) => w.age < w.life);
    }
    for (const w of SM.wisps) {
      const u = w.age / w.life, r = 14 + u * 150;
      c.globalAlpha = Math.min(1, u * 6) * (1 - u) * 0.9;
      c.save(); c.translate(w.x, w.y); c.rotate(w.rot); c.drawImage(SM.sprites[w.spr], -r, -r * 0.8, r * 2, r * 1.6); c.restore();
    }
    c.globalAlpha = 1;
  }
  function smokeLoop(t) {
    SM.raf = 0;
    if (!visible || document.hidden || RM.matches) return;
    const fpsGap = coarse || tall ? 50 : 33; // 휴대폰 초당 20장, 컴퓨터 30장
    if (!SM.last) SM.last = t;
    if (t - SM.last >= fpsGap) { drawSmoke(t, Math.min(120, t - SM.last)); SM.last = t; }
    SM.raf = requestAnimationFrame(smokeLoop);
  }
  function startSmoke() {
    if (RM.matches) { drawSmoke(performance.now(), 0); return; }
    if (!SM.raf) { SM.last = 0; SM.raf = requestAnimationFrame(smokeLoop); }
  }
  function stopSmoke() { if (SM.raf) cancelAnimationFrame(SM.raf); SM.raf = 0; SM.last = 0; }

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
    coreEl = h('div', { class: 'ops-core', role: 'button', tabindex: 0, 'aria-label': '왓슨. 누르면 듣기 시작', 'aria-pressed': 'false' }, ring1, ring2, ring3,
      h('div', { class: 'core-in' },
        h('div', { class: 'core-word', 'aria-hidden': 'true' }, 'watson'),
        h('div', { class: 'core-state', id: 'opsState' }, '')));
    coreEl.addEventListener('click', () => micToggle());
    coreEl.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); micToggle(); } });
    return coreEl;
  }
  function buildClock() {
    clockEl = h('div', { class: 'ops-clock', 'aria-label': '지금 시각' },
      h('div', { class: 'ops-time num', id: 'opsTime' }, '--:--'),
      h('div', { class: 'ops-date', id: 'opsDate' }, ''));
    return clockEl;
  }
  function paintClock(now) {
    const t = document.getElementById('opsTime'), d = document.getElementById('opsDate');
    if (t) t.textContent = `${p2(now.getHours())}:${p2(now.getMinutes())}`;
    if (d) d.textContent = `${now.getMonth() + 1}월 ${now.getDate()}일 ${WD[now.getDay()]}요일`;
  }
  function coreState(t) { const el = document.getElementById('opsState'); if (el) el.textContent = t; }

  // ---------- 키보드 ----------
  function onKey(e) {
    if (!visible || e.defaultPrevented) return;
    const gate = document.getElementById('watsonGate');
    if (gate && gate.style.display !== 'none') return;
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea') { if (e.key === 'Escape') e.target.blur(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape') {
      if (api && api.unlockOpen()) api.closeUnlock();
      else if (!closeDoc()) unfocus();
      return;
    }
    if (e.key === 'Home') { e.preventDefault(); reset(); return; }
    if (e.key === ' ' && !(e.target !== document.body && e.target.closest && e.target.closest('.ops-panel, .ops-core, button, a, summary'))) { e.preventDefault(); micToggle(); }
  }

  // ---------- 음성 ----------
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null, listening = false, voiceOn = store.get('watson.voice', '1') === '1';
  function setListening(on) {
    listening = on;
    root.classList.toggle('listening', on);
    coreEl.setAttribute('aria-pressed', on ? 'true' : 'false');
    coreState(on ? '듣고 있습니다…' : '');
  }
  function micToggle() { if (listening) stopMic(); else startMic(); }
  function stopMic() { try { if (rec) rec.stop(); } catch { /* 없음 */ } }
  function startMic() {
    if (!SR) { micDenied('이 브라우저는 음성 인식을 지원하지 않습니다. '); return; }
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
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') micDenied('마이크를 쓸 수 없습니다. ');
        else if (e.error === 'no-speech') caption('', '아무 말도 듣지 못했습니다. 왓슨을 다시 눌러 말씀해 주세요.');
        else if (e.error === 'network') caption('', '음성 인식 연결이 끊겼습니다. 잠시 뒤 다시 눌러 주세요.');
        else if (e.error !== 'aborted') caption('', `음성 인식을 하지 못했습니다 (${e.error}).`);
      };
      rec.onend = () => setListening(false);
      rec.start();
    } catch (err) { setListening(false); caption('', '음성 인식을 시작하지 못했습니다. 잠시 뒤 다시 눌러 주세요.'); }
  }
  function micDenied(why) {
    capHeard.textContent = '';
    capSaid.replaceChildren(why, h('a', { href: '#today', class: 'ops-inline' }, '목록 화면'), '을 쓰세요.');
    capSync();
  }
  // 목소리: 한국어 남자 목소리를 고르고, 낮고 느긋하게 (2026-12-03)
  let koVoice = null, koMale = false;
  const isFemale = (n) => /female|여성|여자|yuna|sora|sunhi|sun-hi|heami|seoyeon|jimin|yujin|jiyoung|google\s*한국/i.test(n || '');
  const isMale = (n) => !isFemale(n) && /injoon|hyunsu|bongjin|gookmin|minsu|jinho|\bmale\b|남성|남자/i.test(n || '');
  function pickVoice() {
    if (!window.speechSynthesis) return;
    let vs = [];
    try { vs = speechSynthesis.getVoices() || []; } catch { vs = []; }
    const ko = vs.filter((v) => /^ko/i.test(v.lang || '') || /korean|한국/i.test(v.name || ''));
    if (!ko.length) { koVoice = null; koMale = false; return; }
    const score = (v) => (isMale(v.name) ? 10 : 0) + (isFemale(v.name) ? -5 : 0) + (/online|natural|neural|premium|enhanced/i.test(v.name) ? 2 : 0) + (/^ko[-_]KR/i.test(v.lang || '') ? 1 : 0);
    koVoice = [...ko].sort((a, b) => score(b) - score(a))[0];
    koMale = isMale(koVoice.name);
  }
  function speak(t) {
    if (!voiceOn || !window.speechSynthesis || !t) return;
    try {
      speechSynthesis.cancel();
      if (!koVoice) pickVoice();
      const u = new SpeechSynthesisUtterance(t); u.lang = 'ko-KR';
      if (koVoice) u.voice = koVoice;
      u.pitch = koMale ? 0.65 : 0.55; // 남자 목소리가 없으면 더 낮춤
      u.rate = 0.9;
      speechSynthesis.speak(u);
    } catch { /* 소리 없이 진행 */ }
  }
  const capSync = () => { if (capEl) capEl.classList.toggle('on', !!(capHeard.textContent || capSaid.textContent)); };
  function caption(heard, said) { capHeard.textContent = heard ? `“${heard}”` : ''; capSaid.textContent = said || ''; capSync(); }
  function reply(t, talk = true) { capSaid.textContent = t; capSync(); if (talk) speak(t); }

  // ---------- 명령 알아듣기 ----------
  const norm = (t) => String(t || '').toLowerCase().replace(/[\s.,!?~·'"“”‘’()\-]/g, '').replace(/^(왓슨|watson|헤이|야)+/, '');
  const CMDS = [
    { k: ['도움말', '뭐할수', '무엇을할수', '명령어', '사용법', '어떻게써'], run: () => { openHelp(); reply('쓸 수 있는 말을 띄웁니다.'); } },
    { k: ['목록화면', '기본화면', '예전화면', '메뉴화면', '목록으로', '목록보기'], run: () => { reply('목록 화면으로 갑니다.'); setTimeout(() => api.classic(), 350); } },
    { k: ['221b', '이이일비', '이백이십일비', '베이커가', '첫화면', '처음화면', '처음으로', '시작화면', '홈화면', '전체보기', '원래대로', '리셋', '작전실', '다닫아', '모두닫아', '전부닫아', '다치워', '화면정리'], run: () => { reset(); reply('221B로 돌아왔습니다.'); } },
    { k: ['잠금풀', '잠금해제', '풀어줘', '비밀번호'], run: () => { if (!api.hasLock()) reply('잠긴 문구가 없습니다.'); else { api.openUnlock(); reply('비밀번호를 넣어 주세요. 입력은 주인님께서 직접 해 주셔야 합니다.'); } } },
    { k: ['다시잠가', '잠가줘', '잠그'], run: () => { if (api.unlocked()) { api.relock(); reply('다시 잠갔습니다.'); } else reply('이미 잠겨 있습니다.'); } },
    { k: ['새로고침', '다시불러와', '최신으로'], run: () => { reply('새로 불러옵니다.'); setTimeout(() => location.reload(), 500); } },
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
  const STOP = new Set(['전체', '대시보드', '홈', '221b', '오늘한눈에']);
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
      if (r.panel) { const p = panels.get(r.panel); focusPanel(p); reply(`${eul(p.def.ko)} 띄웁니다.`); return; }
      if (r.view) { if (openDoc(r.view)) reply(`${eul(r.name)} 띄웁니다.`); return; }
    }
    reply(`“${list[0] || ''}”은(는) 아직 모르는 말입니다. “도움말”이라고 해 보세요.`, byVoice);
  }
  function openHelp() {
    const ex = (t) => h('button', { class: 'ops-ex-chip', type: 'button', onclick: (e) => { e.stopPropagation(); caption(t, ''); runCommand([t], false); } }, t);
    const content = h('div', { class: 'ops-help' },
      h('h3', null, '서류 띄우기'), h('p', null, ex('오늘 일정'), ex('할 일'), ex('생산 현황'), ex('설비'), ex('숏폼 채널'), ex('공부'), ex('생각 지도'), ex('브리핑')),
      h('h3', null, '목록 화면의 메뉴도 이름으로'), h('p', null, ex('회사 일정'), ex('주소록'), ex('회의 요약'), ex('돈 기록'), ex('지운 것 기록'), ex('연결 현황')),
      h('h3', null, '화면 다루기'), h('p', null, ex('221B'), ex('다 닫아'), ex('잠금 풀어'), ex('목록 화면'), ex('새로고침'), ex('소리 꺼')),
      h('h3', null, '손가락·마우스'),
      h('ul', null,
        h('li', null, '가운데 왓슨 누르기: 듣기 시작 · 한 번 더 누르면 멈춤'),
        h('li', null, '서류에 마우스 올리기: 또렷하게 · 서류 누르기: 앞으로 가져와 크게 보기 · 바깥 누르기: 제자리로'),
        h('li', null, '위 왼쪽 “221B”: 처음 모습으로 (열린 서류·문서를 모두 닫음)'),
        h('li', null, '키보드: 스페이스 = 듣기, Esc = 닫기, Home = 221B')),
      h('p', { class: 'ops-note' }, '음성 인식은 브라우저 기능입니다. 크롬에서는 소리가 구글 서버에서 글자로 바뀝니다.'));
    showDoc('HANDBOOK', '쓸 수 있는 말', '', content, 'help');
  }
  function setVoice(on) { voiceOn = on; store.set('watson.voice', on ? '1' : '0'); voiceBtn.setAttribute('aria-pressed', on ? 'true' : 'false'); voiceBtn.textContent = on ? '소리 켬' : '소리 끔'; if (!on) try { speechSynthesis.cancel(); } catch { /* 없음 */ } }

  // ---------- 틀 만들기 ----------
  function build() {
    if (built) return; built = true;
    injectStyle();
    root = h('div', { id: 'ops', class: 'ops', hidden: true, role: 'region', 'aria-label': '작전실 — 221B' });
    staff = buildStaff();
    desk = h('div', { class: 'ops-desk' });
    smoke = h('canvas', { class: 'ops-smoke', 'aria-hidden': 'true' }); sctx = smoke.getContext('2d');
    const vignette = h('div', { class: 'ops-vignette', 'aria-hidden': 'true' });
    veil = h('div', { class: 'ops-veil', 'aria-hidden': 'true' });
    veil.addEventListener('click', () => { closeDoc(true); unfocus(); });
    root.append(staff, desk, smoke, vignette, buildCore(), veil);
    for (const d of DEFS) makePanel(d);

    updEl = h('span', { class: 'ops-upd' }, '최근 업데이트 —');
    exEl = h('span', { class: 'ops-tag ex', hidden: true }, '시험판 · 예시 데이터');
    lockBtn = h('button', { class: 'ops-btn', type: 'button', hidden: true, onclick: () => { if (api.unlocked()) { api.relock(); reply('다시 잠갔습니다.', false); } else api.toggleUnlock(); } }, '잠금 풀기');
    voiceBtn = h('button', { class: 'ops-btn', type: 'button', 'aria-pressed': voiceOn ? 'true' : 'false', title: '왓슨이 대답을 소리로 읽을지', onclick: () => setVoice(!voiceOn) }, voiceOn ? '소리 켬' : '소리 끔');
    outBtn = h('button', { class: 'ops-btn', type: 'button', hidden: true, onclick: () => api.logout() }, '나가기');
    homeBtn = h('button', { class: 'ops-btn b221', type: 'button', title: '221B — 처음 모습으로 (Home 키)', onclick: () => reset() }, '221B');
    topHud = h('header', { class: 'ops-top' },
      h('div', { class: 'ops-side l' }, homeBtn, lockBtn, exEl),
      buildClock(),
      h('div', { class: 'ops-side r' }, updEl, voiceBtn,
        h('a', { class: 'ops-btn', href: '#today', title: '메뉴가 있는 기존 화면 (마이크를 쓸 수 없을 때)' }, '목록 화면'), outBtn));
    capHeard = h('span', { class: 'heard' }); capSaid = h('span', { class: 'said' });
    capEl = h('p', { class: 'ops-cap', 'aria-live': 'polite' }, capHeard, capSaid);
    root.append(topHud, capEl, buildDoc());
    document.body.append(root);
    initSmoke();

    document.addEventListener('keydown', onKey);
    let rt = 0;
    window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (visible) layout(); }, 120); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { stopSmoke(); stopMic(); } else if (visible) startSmoke(); });
    if (RM.addEventListener) RM.addEventListener('change', () => { if (!visible) return; stopSmoke(); startSmoke(); });
    if (window.speechSynthesis) {
      try { pickVoice(); speechSynthesis.addEventListener ? speechSynthesis.addEventListener('voiceschanged', pickVoice) : (speechSynthesis.onvoiceschanged = pickVoice); } catch { /* 없음 */ }
    }
    setInterval(() => { if (visible) paintClock(new Date()); }, 5000);
  }

  // ---------- 바깥 창구 ----------
  function refresh() {
    if (!built || !api) return;
    const d = api.data();
    for (const p of panels.values()) fill(p);
    if (docView && docView !== 'help' && !docEl.hidden) { const v = api.renderView(docView); if (v) docBody.replaceChildren(h('div', { class: 'ops-doc' }, v.el)); }
    exEl.hidden = !(d && d.meta && d.meta.example);
    lockBtn.hidden = !api.hasLock(); lockBtn.textContent = api.unlocked() ? '다시 잠그기' : '잠금 풀기';
    outBtn.hidden = !api.canLogout();
    const t = api.loadedAt && api.loadedAt();
    if (t) updEl.textContent = `최근 업데이트 ${p2(t.getHours())}:${p2(t.getMinutes())}`;
    if (visible) layout();
  }
  function show(a) {
    if (a) api = a;
    build();
    visible = true; root.hidden = false;
    paintClock(new Date());
    refresh();
    layout();
    startSmoke();
  }
  function hide() {
    if (!built) return;
    visible = false; root.hidden = true; stopMic(); stopSmoke();
    try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch { /* 없음 */ }
  }
  function update(a) { api = a; if (built) refresh(); }
  window.WatsonMap = { show, hide, update, _interpret: (t) => (api ? interpret(t) : null), _listen: () => micToggle(), _state: () => ({ listening, focusId, docView, tall, core: coreBox }) };

  // ---------- 모양 ----------
  function injectStyle() {
    const css = `
#ops{--ink:#0E1116;--brass:#C9A227;--brass2:#E0BE57;--brass-d:rgba(201,162,39,.36);--parch:#E8DCC0;--parch2:#BDB297;--parch3:#8C836F;--ox:#7A1F2B;--ox2:#D06470;--verd:#6E8B74;--verd2:#98BBA0;
position:fixed;inset:0;z-index:50;overflow:hidden;color:var(--parch);font-family:Arial,"Helvetica Neue",Helvetica,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;font-size:14px;line-height:1.5;letter-spacing:-.01em;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent;color-scheme:dark;
background:radial-gradient(ellipse 50% 65% at 16% 72%,rgba(96,64,32,.42),rgba(96,64,32,0) 70%),radial-gradient(ellipse 45% 60% at 86% 62%,rgba(201,162,39,.09),rgba(201,162,39,0) 70%),radial-gradient(ellipse 90% 70% at 50% 40%,#171D26 0%,#0E1116 55%,#06080B 100%) #0B0E13}
#ops[hidden]{display:none}
#ops .num{font-variant-numeric:lining-nums tabular-nums}
#ops :focus-visible{outline:2px solid var(--brass2);outline-offset:3px}
@keyframes opsSpin{to{transform:rotate(360deg)}}
@keyframes opsPulse{0%{opacity:.7;transform:scale(.6)}100%{opacity:0;transform:scale(1.5)}}
@keyframes opsBreath{0%,100%{opacity:.5}50%{opacity:1}}
/* 오른쪽 배경: 일하는 직원들 (흐림) */
.ops-staff{position:absolute;z-index:1;pointer-events:none;filter:blur(3px) brightness(.85) saturate(.85)}
.ops-staff{-webkit-mask-image:radial-gradient(ellipse 78% 92% at 62% 62%,#000 55%,transparent 100%);mask-image:radial-gradient(ellipse 78% 92% at 62% 62%,#000 55%,transparent 100%)}
#ops.tall .ops-staff{-webkit-mask-image:linear-gradient(180deg,transparent 0,#000 30%);mask-image:linear-gradient(180deg,transparent 0,#000 30%)}
.ops-staff svg{display:block;width:100%;height:100%}
#ops.tall .ops-staff{filter:blur(2.5px) brightness(.6) saturate(.7);opacity:.8}
.ops-staff .st-hl,.ops-staff .st-hr,.ops-staff .st-write,.ops-staff .st-fig,.ops-staff .st-steam,.ops-staff .st-sheet,.ops-staff .st-leg,.ops-staff .st-txt{transform-box:fill-box}
.st-hl,.st-hr{animation:stTap .34s linear infinite}
.st-write{animation:stWrite 1.2s ease-in-out infinite}
.st-fig.nod{transform-origin:50% 100%;animation:stNod 6s ease-in-out infinite}
.st-scr{animation:stScr 2.8s linear infinite}
.st-txt{transform-origin:0 50%;animation:stTxt 1.8s steps(4,end) infinite}
.st-steam{opacity:0;animation:stSteam 3.4s linear infinite}
.st-sheet{animation:stSheet 7s steps(7,end) infinite}
.st-glow,.st-bulb{animation:stGlow 5s ease-in-out infinite}
.st-gas{animation:stGlow 3.7s ease-in-out infinite}
.st-courier{animation:stWalk 28s linear infinite}
.st-leg{transform-origin:50% 0;animation:stLeg .7s ease-in-out infinite alternate}
.st-leg.b{animation-direction:alternate-reverse}
.st-lab{fill:#C9A227;font-family:inherit;font-size:15px;font-weight:700;letter-spacing:.12em;opacity:.85}
@keyframes stTap{0%,49%{transform:translateY(0)}50%,100%{transform:translateY(-3px)}}
@keyframes stWrite{0%,100%{transform:translateX(-3px)}50%{transform:translateX(3px)}}
@keyframes stNod{0%,100%{transform:rotate(0)}50%{transform:rotate(2.5deg)}}
@keyframes stScr{0%,44%,56%,100%{opacity:.5}48%{opacity:.95}52%{opacity:.62}}
@keyframes stTxt{0%{transform:scaleX(.2)}100%{transform:scaleX(1)}}
@keyframes stSteam{0%{opacity:0;transform:translateY(0)}25%{opacity:.7}100%{opacity:0;transform:translateY(-16px)}}
@keyframes stSheet{0%{transform:translateY(0)}100%{transform:translateY(-7px)}}
@keyframes stGlow{0%,100%{opacity:.8}50%{opacity:1}}
@keyframes stWalk{0%{transform:translateX(-120px)}100%{transform:translateX(1120px)}}
@keyframes stLeg{0%{transform:rotate(-14deg)}100%{transform:rotate(14deg)}}
/* 왼쪽 배경: 책상 위 서류 (흐림 → 올리거나 누르면 또렷하게) */
.ops-desk{position:absolute;inset:0;pointer-events:none}
.ops-panel{box-sizing:border-box;color:var(--parch)}
.ops-panel.paper,.ops-panel.doc{--parch:#2b2217;--parch2:#4a3e2e;--parch3:#6f6250;--brass:#8a6512;--brass2:#9c7414;--brass-d:rgba(138,101,18,.4);--ox2:#9b2c3a;--verd2:#3f6e4b;
padding:18px 20px 14px;border:1px solid rgba(90,70,40,.35);border-radius:2px;color:var(--parch);text-shadow:none;
background:radial-gradient(circle at 18% 12%,rgba(255,255,255,.38),rgba(255,255,255,0) 42%),radial-gradient(circle at 86% 92%,rgba(120,88,40,.2),rgba(120,88,40,0) 46%),linear-gradient(176deg,#f0e7d0 0%,#e6d9bb 60%,#dccdab 100%);
box-shadow:0 2px 3px rgba(0,0,0,.35),0 16px 34px rgba(0,0,0,.55)}
.ops-panel.paper{position:absolute;left:0;top:0;pointer-events:auto;cursor:pointer;transform:translate(var(--x,0),var(--y,0)) translate(-50%,-50%) rotate(var(--r,0deg)) scale(var(--s,.6));filter:blur(var(--blur,4.5px)) brightness(var(--dim,.62)) saturate(.75);transition:transform .55s cubic-bezier(.2,.75,.2,1),filter .35s,box-shadow .35s}
#ops.tall .ops-panel.paper{--blur:3.5px;--dim:.48}
.ops-panel.paper:nth-child(3n){background:radial-gradient(circle at 78% 20%,rgba(120,88,40,0) 19px,rgba(120,88,40,.22) 20px,rgba(120,88,40,.1) 23px,rgba(120,88,40,0) 24px),radial-gradient(circle at 18% 12%,rgba(255,255,255,.38),rgba(255,255,255,0) 42%),linear-gradient(176deg,#efe4c8 0%,#e3d4b1 60%,#d8c7a2 100%)}
@media (hover:hover){
.ops-panel.paper:not(.focus):hover{filter:none;transform:translate(var(--hx,var(--x,0)),var(--hy,var(--y,0))) translate(-50%,-50%) rotate(0deg) scale(calc(var(--s,.6) * 1.3));z-index:45!important;box-shadow:0 4px 6px rgba(0,0,0,.4),0 28px 60px rgba(0,0,0,.7)}
}
.ops-panel.paper:not(.focus):focus-visible{filter:none;transform:translate(var(--hx,var(--x,0)),var(--hy,var(--y,0))) translate(-50%,-50%) rotate(0deg) scale(calc(var(--s,.6) * 1.3));z-index:45!important}
.ops-panel.paper.focus{filter:none;cursor:default;transform:translate(var(--fx,50vw),var(--fy,50vh)) translate(-50%,-50%) rotate(0deg) scale(var(--fs,1));z-index:60!important;box-shadow:0 4px 8px rgba(0,0,0,.45),0 40px 90px rgba(0,0,0,.8);-webkit-user-select:text;user-select:text}
.ops-panel.paper .ops-x{display:none}
.ops-panel.paper.focus .ops-x{display:block}
/* 핀 · 클립 · 테이프 */
.ops-panel.paper::after{content:none;position:absolute;pointer-events:none}
.ops-panel.paper.pin::after{content:"";top:-9px;left:50%;width:18px;height:18px;margin-left:-9px;border-radius:50%;background:radial-gradient(circle at 35% 32%,#f08a90 0,#a3232f 45%,#4b0f16 100%);box-shadow:0 4px 5px rgba(0,0,0,.5)}
.ops-panel.paper.clip::after{content:"";top:-16px;left:30px;width:14px;height:46px;border:3px solid #b9b3a3;border-radius:9px;box-shadow:inset 0 0 0 3px transparent,1px 2px 2px rgba(0,0,0,.35)}
.ops-panel.paper.tape::after{content:"";top:-13px;left:50%;width:120px;height:28px;margin-left:-60px;transform:rotate(-4deg);background:rgba(236,226,192,.62);border-left:1px dashed rgba(120,100,60,.35);border-right:1px dashed rgba(120,100,60,.35);box-shadow:0 1px 2px rgba(0,0,0,.2)}
/* 연기 · 가장자리 어둡게 · 가리개 */
.ops-smoke{position:absolute;inset:0;width:100%;height:100%;display:block;z-index:20;pointer-events:none}
.ops-vignette{position:absolute;inset:0;z-index:21;pointer-events:none;background:radial-gradient(ellipse 75% 80% at 50% 55%,rgba(5,6,9,0) 40%,rgba(5,6,9,.6) 100%)}
.ops-veil{position:absolute;inset:0;z-index:55;background:rgba(5,6,9,.55);opacity:0;pointer-events:none;transition:opacity .35s}
.ops-veil.on{opacity:1;pointer-events:auto}
/* 가운데 왓슨 (또렷함) */
.ops-core{position:absolute;left:0;top:0;width:300px;height:300px;z-index:30;transform-origin:50% 50%;border-radius:50%;display:grid;place-items:center;cursor:pointer;background:radial-gradient(circle,rgba(201,162,39,.14) 0,rgba(14,17,23,.94) 50%,rgba(12,14,19,.72) 62%,rgba(12,14,19,0) 71%)}
.ops-core::before{content:"";position:absolute;inset:-14%;border-radius:50%;background:radial-gradient(circle,rgba(201,162,39,.05) 28%,rgba(201,162,39,.13) 46%,rgba(201,162,39,.05) 58%,rgba(201,162,39,0) 70%);pointer-events:none;animation:opsBreath 7s ease-in-out infinite}
#ops.listening .ops-core::before{background:radial-gradient(circle,rgba(208,100,112,.08) 28%,rgba(208,100,112,.22) 46%,rgba(208,100,112,.08) 58%,rgba(208,100,112,0) 70%)}
.ops-core>svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.ops-core .r1{animation:opsSpin 120s linear infinite}
.ops-core .r2{animation:opsSpin 70s linear infinite reverse}
.ops-core .r3{animation:opsSpin 18s linear infinite}
.c-line{fill:none;stroke:var(--brass);stroke-opacity:.55;stroke-width:1.2}
.c-line.faint{stroke-opacity:.22}
.c-ring-text{fill:var(--brass);font-family:inherit;font-size:12.5px;font-weight:700;letter-spacing:3.2px;opacity:.85}
.c-tick{stroke:var(--brass);stroke-opacity:.35;stroke-width:1}
.c-tick.big{stroke-opacity:.8;stroke-width:1.6}
.c-arc{fill:none;stroke:var(--brass2);stroke-width:2.2;stroke-opacity:.7}
.c-pulse{fill:none;stroke:var(--ox2);stroke-width:2;opacity:0;transform-box:view-box;transform-origin:0 0}
#ops.listening .c-pulse{animation:opsPulse 1.4s ease-out infinite}
#ops.listening .c-arc{stroke:var(--ox2);stroke-opacity:1}
#ops.listening .ops-core .r3{animation-duration:3s}
.core-in{position:relative;text-align:center;pointer-events:none}
.core-word{font-family:inherit;font-size:60px;font-weight:600;line-height:1;letter-spacing:.12em;padding-left:.12em;color:var(--parch);text-shadow:0 0 26px rgba(224,190,87,.45),0 0 2px rgba(0,0,0,.9)}
.core-state{margin-top:12px;font-size:11.5px;font-weight:600;color:var(--brass);letter-spacing:.08em;opacity:.85}
#ops.listening .core-state{color:var(--ox2)}
.ops-ph{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 10px;margin:0 0 14px}
.ops-en{font-family:inherit;font-weight:700;font-size:12.5px;letter-spacing:.24em;color:var(--brass)}
.ops-ph h2{margin:0;font-family:inherit;font-size:21px;font-weight:700;color:var(--parch);transition:color .4s,text-shadow .4s}
.ops-x{margin-left:auto;align-self:center;width:30px;height:30px;border:0;border-radius:50%;background:none;color:var(--parch3);font-size:19px;line-height:1;cursor:pointer}
.ops-x:hover{color:var(--parch);text-shadow:0 0 12px rgba(224,190,87,.6)}
.ops-pf{display:flex;align-items:center;gap:8px;margin-top:14px}
.ops-path{font-size:11px;color:var(--parch3);margin-right:auto}
.ops-more{margin-left:auto;min-height:30px;padding:0 4px;border:0;background:none;color:var(--brass);font:600 12px/1 Arial,"Helvetica Neue",Helvetica,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;cursor:pointer}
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
.d-lab{fill:var(--parch3);font-family:inherit;font-size:12px;font-weight:700}
.d-ev{fill:none;stroke-width:9;stroke-linecap:butt;cursor:help}
.d-ev.co{stroke:var(--brass)}
.d-ev.me{stroke:var(--verd2)}
.d-ev.past{stroke-opacity:.35}
.d-allday{fill:none;stroke:var(--verd2);stroke-width:2;stroke-dasharray:3 3}
.d-hand{stroke:var(--ox2);stroke-width:2;stroke-linecap:round}
.d-pin{fill:var(--ox2)}
.d-num{fill:var(--parch);font-family:inherit;font-size:38px;font-weight:600}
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
.ops-brief li::marker{color:var(--brass);font-family:inherit;font-weight:700}
.ops-sub{display:flex;align-items:baseline;gap:8px;margin:12px 0 0;font-size:13px}
.ops-sub b{font-family:inherit;font-weight:700}
.ops-count{margin-left:auto;font-size:16px;font-weight:700;color:var(--brass)}
.ops-tag{display:inline-flex;align-items:center;padding:0;min-height:19px;border:0;font-size:10.5px;font-weight:700;letter-spacing:.06em;color:var(--brass2);white-space:nowrap;flex:none}
.ops-tag::before{content:"◆";margin-right:4px;font-size:7px;opacity:.8}
.ops-tag.ex{color:var(--ox2)}
.ops-lock{display:inline-flex;align-items:center;min-height:22px;padding:0;border:0;background:none;color:var(--brass);font:600 11.5px/1 Arial,"Helvetica Neue",Helvetica,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;text-decoration:underline dotted;text-underline-offset:3px;text-shadow:inherit;cursor:pointer}
.ops-row{display:flex;align-items:center;gap:14px}
.ops-grow{flex:1;min-width:0}
.ops-big{font-size:52px;font-weight:600;line-height:1;color:var(--parch)}
.ops-big small{margin-left:4px;font-family:inherit;font-size:13px;font-weight:500;color:var(--parch2)}
.ops-cap2{margin-top:4px;font-size:11.5px;color:var(--parch3)}
.ops-gauge{flex:none;overflow:visible}
.g-bg{fill:none;stroke:var(--brass);stroke-opacity:.14;stroke-width:7}
.g-fg{fill:none;stroke:var(--brass);stroke-width:7;stroke-linecap:butt}
.ops-gauge.under .g-fg{stroke:var(--ox2)}
.g-tick{stroke:var(--brass);stroke-opacity:.35;stroke-width:.8}
.g-tgt{stroke:var(--parch);stroke-width:1.6}
.g-num{fill:var(--parch);font-family:inherit;font-size:19px;font-weight:700}
.g-sub{fill:var(--parch3);font-size:9px}
.ops-cols,.ops-spark{display:block;width:100%;height:auto;margin-top:10px;overflow:visible}
.c-bar{fill:var(--brass);fill-opacity:.32;cursor:help}
.c-now{fill:var(--brass);cursor:help}
.c-tgt{stroke:var(--parch);stroke-opacity:.5;stroke-dasharray:3 3}
.c-lab{fill:var(--parch3);font-family:inherit;font-size:11px;font-weight:700}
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
.k-node.c text{fill:var(--parch);font-family:inherit;font-size:11.5px;font-weight:700}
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
.ops-doc .card h3{font-family:inherit}
.ops-help h3{margin:12px 0 6px;font-family:inherit;font-size:14px;color:var(--brass)}
.ops-help h3:first-child{margin-top:0}
.ops-help p{margin:0;display:flex;flex-wrap:wrap;gap:6px}
.ops-help ul{margin:0;padding-left:18px;font-size:13px;color:var(--parch2);display:grid;gap:4px}
.ops-ex-chip{min-height:30px;padding:0 12px;border:0;border-radius:999px;background:rgba(201,162,39,.1);color:var(--parch);font:500 12.5px/1 Arial,"Helvetica Neue",Helvetica,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;cursor:pointer}
.ops-panel[hidden],.ops-panel.doc[hidden]{display:none}
.ops-panel.doc{position:absolute;left:50%;top:50%;z-index:62;width:min(640px,94vw);max-height:calc(100% - 40px);transform:translate(-50%,-50%);display:flex;flex-direction:column;cursor:default;-webkit-user-select:text;user-select:text;box-shadow:0 4px 8px rgba(0,0,0,.45),0 40px 90px rgba(0,0,0,.8)}
.ops-panel.doc:focus{outline:none}
.ops-panel.doc .ops-ph{flex:none}
.ops-scroll{max-height:calc(100vh - 190px);overflow:auto;overscroll-behavior:contain;-webkit-user-select:text;user-select:text;touch-action:pan-y;scrollbar-width:thin;scrollbar-color:var(--brass-d) transparent}
.ops-doc{--bg:transparent;--surface:transparent;--card:transparent;--line:rgba(90,70,40,.18);--line-strong:rgba(90,70,40,.3);--text:#2b2217;--muted:#4a3e2e;--faint:#6f6250;--accent:#8a6512;--accent-soft:rgba(138,101,18,.12);--accent-line:transparent;--on-accent:#f3ead6;--navy:#2b2217;--on-navy:#f3ead6;--warn:#9b2c3a;--warn-soft:rgba(155,44,58,.12);--ok:#3f6e4b;--ok-soft:rgba(63,110,75,.14);--item:transparent;--shadow:none;--viz-1:#8a6512;--viz-mute:#c9b27a;--viz-track:rgba(138,101,18,.16);--viz-grid:rgba(43,34,23,.12);--viz-axis:rgba(43,34,23,.3);color:var(--text);font-size:14px}
.ops-panel.paper .ops-stats b{text-shadow:none}
.ops-panel.paper .ops-x:hover,.ops-panel.doc .ops-x:hover{color:var(--parch);text-shadow:none}
.ops-panel .ops-ex-chip{background:rgba(138,101,18,.12)}
.ops-panel .ops-ex-chip:hover{background:rgba(138,101,18,.24);color:var(--parch)}
.ops-lock{display:inline-flex;align-items:center;min-height:22px;padding:0;border:0;background:none;color:var(--brass);font:600 11.5px/1 Arial,"Helvetica Neue",Helvetica,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;text-decoration:underline dotted;text-underline-offset:3px;cursor:pointer}
/* 위: 가운데 시계, 왼쪽·오른쪽 버튼 */
.ops-top{position:absolute;left:0;right:0;top:0;z-index:58;display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:start;gap:10px;padding:14px 18px 0;padding-top:calc(14px + env(safe-area-inset-top));pointer-events:none}
.ops-side{display:flex;flex-wrap:wrap;align-items:center;align-content:flex-start;gap:6px;min-width:0;pointer-events:auto}
.ops-side.r{justify-content:flex-end}
.ops-clock{grid-column:2;text-align:center;line-height:1;pointer-events:none}
.ops-time{font-size:clamp(56px,7vw,96px);font-weight:700;line-height:.92;letter-spacing:.02em;color:var(--parch);text-shadow:0 0 30px rgba(224,190,87,.38),0 0 2px rgba(0,0,0,.9)}
.ops-date{margin-top:8px;font-size:clamp(13px,1.3vw,17px);color:var(--parch2);letter-spacing:.08em;text-shadow:0 1px 3px rgba(0,0,0,.9)}
.ops-upd{font-size:11px;color:var(--parch3);font-variant-numeric:tabular-nums;margin-right:4px}
.ops-btn{display:inline-flex;align-items:center;gap:6px;min-height:34px;padding:0 13px;border:0;border-radius:999px;background:rgba(232,220,192,.08);color:var(--parch);font:700 12px/1 Arial,"Helvetica Neue",Helvetica,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;text-decoration:none;cursor:pointer;white-space:nowrap;text-shadow:0 1px 2px rgba(0,0,0,.8)}
.ops-btn:hover{background:rgba(201,162,39,.18);color:#fff}
.ops-btn.b221{border:1px solid rgba(201,162,39,.55);color:var(--brass2);letter-spacing:.14em}
.ops-btn[aria-pressed="false"]{color:var(--parch3)}
.ops-btn[hidden]{display:none}
.ops-top .ops-tag.ex{color:var(--ox2)}
/* 아래: 들은 말 · 대답 (있을 때만) */
.ops-cap{position:absolute;left:50%;bottom:calc(18px + env(safe-area-inset-bottom));z-index:58;transform:translateX(-50%);max-width:min(760px,92vw);margin:0;padding:8px 18px;border-radius:999px;background:rgba(8,10,14,.72);text-align:center;font-size:14px;line-height:1.5;color:var(--parch2);opacity:0;pointer-events:none;transition:opacity .3s}
.ops-cap.on{opacity:1;pointer-events:auto}
.ops-cap .heard{margin-right:8px;font-style:italic;color:var(--parch)}
.ops-inline{color:var(--brass)}
body.mode-map #unlockPanel.open{border:0;background:rgba(10,12,16,.94);box-shadow:0 0 70px 30px rgba(0,0,0,.6)}
@media (max-width:720px){
.ops-top{padding:10px 10px 0;padding-top:calc(10px + env(safe-area-inset-top));gap:6px}
.ops-upd{display:none}
.ops-time{font-size:52px}
.ops-btn{min-height:30px;padding:0 10px;font-size:11px}
.ops-top .ops-tag.ex{display:none}
}
#ops.tall .st-txt,#ops.tall .st-leg,#ops.tall .st-sheet,#ops.tall .st-glow,#ops.tall .st-bulb{animation:none}
@media (prefers-reduced-motion: reduce){
.ops-core>svg,.ops-core::before,.r-sweep,.r-pulse,.c-pulse,.ops-staff *{animation:none!important}
.ops-panel,.ops-veil,.ops-cap{transition:none!important}
}
`;
    document.head.append(h('style', { id: 'ops-style' }, css));
  }
})();

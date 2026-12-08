// 왓슨 작전실 — 주인 화면의 기본 모양 (2026-12-03 9차: 221B 그림 배경)
// - 배경은 그림 한 장(221b.jpg, 화면을 덮도록 확대)뿐입니다.
// - 가운데 'Watson' 원(바탕 투명, 화면 높이 53%)만 보입니다.
// - 서류(생산 현황·일정·할 일 …, 진짜 데이터)는 평소 숨겨 두고, 말로 부르면("생산 현황 보여 줘") 그 서류 하나가 뜹니다.
// - v2.9.3 HUD 서류(2026-12-07, Codex 시안 결재): 상자 없이 글자·선만 그림 위에 뜨고, 손가락·마우스로 자유롭게 끌어 옮깁니다(자리 기억).
//   "상황판 열어 줘"라고 하면 서류 8개가 원 둘레에 한꺼번에 뜨고, 원에서 각 서류로 지시선이 이어집니다.
// - 기본 화면 새 디자인(2026-12-07, Codex 콜라보 v2 결재): 왓슨 코어 = 점선 원 여러 겹·반대로 도는 호·불규칙한 사선 고리 6개·홀로그램 격자·스캔. 위 버튼은 상자 없이 글자+선.
// - '눌러서 들어가기' 첫 화면은 없앴습니다. 잠금(비밀번호)을 지나면 바로 이 화면입니다.
// - 아래 명령 칸(글 입력·?·말하기 버튼)은 없앴습니다. 가운데 왓슨을 누르면 듣기 시작합니다. 도움말은 "도움말"이라고 말하면 뜹니다.
// - 데이터는 index.html 이 넘겨 주는 창구(api)에서만 읽습니다. 이 파일은 바깥으로 아무것도 보내지 않습니다.
//   (음성 인식은 브라우저 기능입니다. 크롬은 소리를 구글 서버에서 글자로 바꿉니다.)
// - 외부 라이브러리 없음. 그림은 같은 곳의 221b.jpg 한 장(img-src 'self'). CSP: 이 파일은 script-src 'self' 로 읽히고, 스타일은 <style> 로 넣습니다(style-src 'unsafe-inline').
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
  const store = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* 저장 못 해도 됨 */ } } };

  // ---------- 상태 ----------
  let api = null, built = false, visible = false;
  let root, desk, veil, coreEl, topHud, clockEl, capEl, capHeard, capSaid, voiceBtn, wakeBtn, lockBtn, outBtn, updEl, exEl, homeBtn, docEl, docBody, docTitle, docEn, docPath, docMore;
  let vw = 0, vh = 0, tall = false;
  const panels = new Map();
  let zTop = 31, docView = null, board = false, linksEl = null, ringEl = null;

  // ---------- 서류(판) 목록 ----------
  // deco: 핀(pin) · 클립(clip) · 테이프(tape) 모양
  const DEFS = [
    { id: 'production', en: 'THE WORKS', ko: '생산 현황', view: 'production', w: 410, build: pProduction, example: (d) => !realProd(d), deco: '' },
    { id: 'schedule', en: 'TIMEPIECE', ko: '일정', view: 'schedule', w: 450, build: pSchedule, deco: 'pin' },
    { id: 'ideas', en: 'MIND PALACE', ko: '생각 지도', view: 'ideas', w: 430, build: pIdeas, deco: 'clip' },
    { id: 'tasks', en: 'OPEN CASES', ko: '할 일', view: 'tasks', w: 450, build: pTasks, deco: '' },
    { id: 'brief', en: 'DAILY BRIEF', ko: '오늘 브리핑', view: 'today', w: 450, build: pBrief, deco: 'tape' },
    { id: 'channel', en: 'THE GAZETTE', ko: '숏폼 채널', view: 'sf-stats', w: 410, build: pChannel, example: true, deco: 'pin' },
    { id: 'equipment', en: 'MACHINERY', ko: '설비', view: 'equipment', w: 400, build: pEquipment, example: (d) => !realIssues(d), deco: 'clip' },
    { id: 'study', en: 'STUDIES', ko: '학습', view: 'study', w: 400, build: pStudy, deco: '' },
  ];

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

  // ---------- 회사 숫자 (BOS·CMS, metrics.js): 실제 숫자가 있으면 실제, 없으면 예시 ----------
  const WM = () => window.WatsonMetrics;
  const metricsOf = (d) => (WM() && d && d.metrics && d.metrics.latest ? d.metrics : null);
  const realProd = (d) => { const m = metricsOf(d); const P = m && WM().production(m); return P && P.hasPlanActual ? { m, P } : null; };
  const realIssues = (d) => { const m = metricsOf(d); const I = m && WM().issues(m); return I ? { m, I } : null; };
  function liveNote(m) {
    const f = WM().freshness(m, new Date());
    if (!f) return null;
    return h('p', { class: 'ops-note' }, `최근 업데이트 ${f.at} (수집기)`,
      f.login.map((x) => [' · ', h('b', null, `${x} 다시 로그인 필요`)]),
      f.stale ? [' · ', h('b', null, '수집기 멈춤(PC 꺼짐?)')] : null);
  }
  function pProductionReal({ m, P }) {
    const t = P.total, days = P.days;
    const rate = t.rate;
    return [
      h('div', { class: 'ops-row' },
        h('div', { class: 'ops-grow' }, h('div', { class: 'ops-big num' }, fmt(t.actual), h('small', null, '개')), h('div', { class: 'ops-cap2' }, t.plan != null ? `오늘 실적 · 계획 ${fmt(t.plan)}개` : '오늘 실적 · 계획을 아직 읽지 못함')),
        rate != null ? gauge(rate, 78, `${Math.round(rate)}%`, '달성', { label: `계획 달성률 ${Math.round(rate)}%`, target: 100 }) : null),
      days.length ? columns(days.map((x) => x.value), days.map((x) => x.label), null, '개') : null,
      h('ul', { class: 'ops-plants' }, P.factories.map((f) => {
        const r = f.rate;
        return h('li', { 'data-tip': f.plan != null ? `${f.name} ${fmt(f.actual)} / 계획 ${fmt(f.plan)}개` : `${f.name} ${fmt(f.actual)}개 (계획 없음)` },
          h('span', { class: 'hb-n' }, f.name),
          h('span', { class: 'hb-b' }, h('i', { class: r != null && r >= 100 ? 'ok' : '', style: `width:${clamp((r == null ? 0 : r) / 1.15, 2, 100)}%` }), h('em', { style: `left:${100 / 1.15}%` })),
          h('span', { class: 'hb-v num' + (r != null && r >= 100 ? ' ok' : '') }, r == null ? '-' : `${Math.round(r)}%`));
      })),
      liveNote(m),
    ];
  }
  function pEquipmentReal({ m, I }) {
    return [
      h('div', { class: 'ops-row' },
        h('div', { class: 'ops-grow' }, h('div', { class: 'ops-big num' }, fmt(I.total), h('small', null, '건')), h('div', { class: 'ops-cap2' }, `오늘 생산 이슈 · 미해결 ${fmt(I.open)} · 긴급 ${fmt(I.urgent)}`))),
      h('div', { class: 'ops-sub' }, h('span', { class: 'ops-en' }, 'ISSUES'), h('b', null, '유형별 이슈')),
      I.byType.length ? hbars(I.byType.slice(0, 5), '건') : note('오늘 올라온 이슈가 없습니다.'),
      liveNote(m),
    ];
  }

  function pProduction(d) {
    const real = realProd(d);
    if (real) return pProductionReal(real);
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

  function pEquipment(d) {
    const real = realIssues(d);
    if (real) return pEquipmentReal(real);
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
    const el = h('section', { class: 'ops-panel hud', 'data-id': def.id, tabindex: 0, hidden: true, 'aria-labelledby': `opsh-${def.id}`, title: '끌어서 옮길 수 있습니다' });
    const head = h('header', { class: 'ops-ph' },
      h('span', { class: 'ops-en' }, def.en),
      h('h2', { id: `opsh-${def.id}` }, def.ko),
      def.example ? exTag() : null, // 실제 숫자가 들어오면 fill() 이 숨김
      h('button', { class: 'ops-x', type: 'button', title: '닫기', 'aria-label': `${def.ko} 닫기`, onclick: (e) => { e.stopPropagation(); closePanel(p); } }, '×'));
    const body = h('div', { class: 'ops-pb' });
    const foot = h('footer', { class: 'ops-pf' }, h('button', { class: 'ops-more', type: 'button', onclick: (e) => { e.stopPropagation(); openDoc(def.view); } }, '자세히 보기 ›'));
    el.append(head, body, foot);
    const p = { id: def.id, def, el, body, x: 0, y: 0, s: 1, open: false };
    el.style.zIndex = '31';
    enableDrag(p);
    enableObjDrag(p);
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
    markObjects(p);
    const tag = p.el.querySelector('.ops-ph .ops-tag.ex');
    if (tag) tag.style.display = (typeof p.def.example === 'function' ? p.def.example(d) : p.def.example) ? '' : 'none';
  }

  // ---------- 배치: 가운데 원 (서류는 숨김, 부를 때만 가운데에 뜸) ----------
  let coreBox = { cx: 0, cy: 0, D: 0 };
  function layout() {
    vw = window.innerWidth; vh = window.innerHeight;
    tall = vw < 560 || (vw < 900 && vh > vw * 1.1);
    root.classList.toggle('tall', tall);
    const cb = Math.max(60, clockEl.getBoundingClientRect().bottom || 120);
    let D = tall ? Math.min(vw * 0.85, vh * 0.53) : Math.min(vh * 0.53, vw * 0.5);
    let cy = vh / 2;
    // 시계와 겹치면 아래로 비킴(낮은 창에서만)
    if (cy - D / 2 < cb + 6) { cy = cb + 6 + D / 2; if (cy + D / 2 > vh - 8) { D = Math.max(150, vh - 14 - cb); cy = cb + 6 + D / 2; } }
    const cx = vw / 2;
    coreBox = { cx, cy, D };
    // 원 그림은 300px 상자(바깥 고리 지름 286px)를 키워서 씀 → 글자·고리 비율 그대로
    coreEl.style.transform = `translate(${(cx - 150).toFixed(1)}px, ${(cy - 150).toFixed(1)}px) scale(${(D / 286).toFixed(4)})`;
    root.classList.toggle('boardcol', board && tall);
    root.style.setProperty('--deskTop', `${Math.round(clockBottom() + 10)}px`);
    linksEl.setAttribute('width', vw); linksEl.setAttribute('height', vh);
    if (board) { if (!tall) arrangeBoard(); } else for (const p of openList()) placeOne(p);
    drawLinks();
    if (REV()) REV().layout();
  }

  // ---------- 서류 띄우기 · 끌어 옮기기 (v2.9.3 HUD) ----------
  // 자리 기억: 한 서류씩 따로 · 상황판 따로. 화면 크기가 바뀌어도 맞도록 비율(0~1)로 저장.
  const POS_KEY = { one: 'watson.hud.pos', board: 'watson.hud.board' };
  const loadPos = (mode) => { try { return JSON.parse(store.get(POS_KEY[mode], '{}')) || {}; } catch { return {}; } };
  const savePos = (mode, id, x, y) => { const all = loadPos(mode); all[id] = [+(x / vw).toFixed(4), +(y / vh).toFixed(4)]; store.set(POS_KEY[mode], JSON.stringify(all)); };
  const SIDE = { production: 'L', schedule: 'L', equipment: 'L', tasks: 'R', brief: 'R', study: 'R', ideas: 'B', channel: 'B' };
  const openList = () => [...panels.values()].filter((p) => p.open);
  const boardCol = () => board && tall; // 휴대폰 상황판: 아래로 줄 세움(끌기 없음)
  function front(p) {
    zTop += 1;
    if (zTop > 54) { const list = openList().sort((a, b) => (+a.el.style.zIndex) - (+b.el.style.zIndex)); zTop = 31; for (const q of list) q.el.style.zIndex = String(++zTop); }
    p.el.style.zIndex = String(zTop);
  }
  function setXY(p, x, y, s) {
    if (s != null) p.s = s;
    const w = p.el.offsetWidth * p.s, hh = p.el.offsetHeight * p.s;
    p.x = clamp(x, 4 - w * 0.6, vw - w * 0.4 - 4);
    p.y = clamp(y, 4, vh - Math.min(hh, 60));
    p.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) scale(${p.s.toFixed(3)})`;
  }
  // 한 서류: 원 옆(왼쪽/오른쪽) 가운데 높이. 휴대폰: 시계 아래 가운데.
  function placeOne(p) {
    const saved = loadPos('one')[p.id];
    const w = p.el.offsetWidth, hh = p.el.offsetHeight;
    const s = tall ? Math.min(1, (vw - 20) / w) : 1;
    if (saved) { setXY(p, saved[0] * vw, saved[1] * vh, s); return; }
    if (tall) { setXY(p, (vw - w * s) / 2, Math.max(clockBottom() + 10, coreBox.cy - (hh * s) / 2), s); return; }
    const { cx, cy, D } = coreBox, gap = 28, side = SIDE[p.id] === 'R' ? 'R' : SIDE[p.id] === 'L' ? 'L' : (p.id === 'ideas' ? 'L' : 'R');
    const xs = { L: Math.max(16, cx - D / 2 - gap - w), R: Math.min(vw - w - 16, cx + D / 2 + gap) };
    const top = clockBottom() + 8, bot = vh - hh - 16, ys = [clamp(cy - hh / 2, top, bot), top, bot];
    const others = openList().filter((q) => q !== p).map((q) => [q.x, q.y, q.x + q.el.offsetWidth * q.s, q.y + q.el.offsetHeight * q.s]);
    const free = (x, y) => others.every(([a, b, c, d]) => x + w <= a || x >= c || y + hh <= b || y >= d);
    const order = side === 'L' ? ['L', 'R'] : ['R', 'L'];
    for (const sd of order) for (const y of ys) if (free(xs[sd], y)) { setXY(p, xs[sd], y, 1); return; }
    // 빈자리 찾기: 원과 다른 서류를 피해 화면을 훑음
    const offCore = (x, y) => { const nx = clamp(cx, x, x + w), ny = clamp(cy, y, y + hh); return Math.hypot(nx - cx, ny - cy) > D / 2 + 8; };
    for (let y = top; y <= bot; y += 20) for (let x = 16; x <= vw - w - 16; x += 20) if (free(x, y) && offCore(x, y)) { setXY(p, x, y, 1); return; }
    const n = others.length;
    setXY(p, side === 'L' ? Math.max(8, xs.L - 30 * n) : Math.min(vw - w - 8, xs.R + 30 * n), Math.min(bot, ys[0] + 30 * n), 1); // 겹쳐 쌓기(끌어서 옮기면 됨)
  }
  const clockBottom = () => Math.max(60, clockEl.getBoundingClientRect().bottom || 120);
  // 상황판: 왼쪽 3 · 오른쪽 3 · 원 아래 2. 화면에 맞게 줄여 넣음.
  function arrangeBoard() {
    const saved = loadPos('board');
    const { cx, cy, D } = coreBox, top = clockBottom() + 10, M = 18, gap = 12;
    const col = (ids, side) => {
      const ps = ids.map((id) => panels.get(id));
      const H = ps.reduce((a, p) => a + p.el.offsetHeight, 0) + gap * (ps.length - 1);
      const W = Math.max(...ps.map((p) => p.el.offsetWidth));
      const room = side === 'L' ? cx - D / 2 - M * 2 : vw - (cx + D / 2) - M * 2;
      const s = clamp(Math.min((vh - top - M) / H, room / W, 1), 0.5, 1);
      let y = top;
      for (const p of ps) {
        const w = p.el.offsetWidth * s, x = side === 'L' ? M : vw - M - w;
        const sv = saved[p.id];
        if (sv) setXY(p, sv[0] * vw, sv[1] * vh, s); else setXY(p, x, y, s);
        y += p.el.offsetHeight * s + gap * s;
      }
      return s;
    };
    const sL = col(['production', 'schedule', 'equipment'], 'L');
    const sR = col(['tasks', 'brief', 'study'], 'R');
    const bot = ['ideas', 'channel'].map((id) => panels.get(id));
    const y0 = cy + D / 2 + 2, roomH = vh - y0 - 6;
    const s = clamp(Math.min(roomH / Math.max(...bot.map((p) => p.el.offsetHeight)), 1), 0.45, 1);
    const [pl, pr] = bot;
    for (const [p, x] of [[pl, cx - 24 - pl.el.offsetWidth * s], [pr, cx + 24]]) { const sv = saved[p.id]; if (sv) setXY(p, sv[0] * vw, sv[1] * vh, s); else setXY(p, x, y0, s); }
  }
  function openPanel(p, quiet) {
    if (!p) return;
    closeDoc(true);
    if (board && !quiet) { board = false; root.classList.remove('board', 'boardcol'); for (const q of openList()) if (q !== p) shut(q); }
    if (!quiet) revClose();
    p.open = true; p.el.hidden = false; p.el.classList.remove('arrive'); void p.el.offsetWidth; p.el.classList.add('arrive');
    front(p);
    if (!quiet) { placeOne(p); drawLinks(); }
    setVeil();
  }
  function shut(p) { p.open = false; p.el.hidden = true; p.el.style.transform = ''; }
  function closePanel(p) {
    if (!p || !p.open) return;
    shut(p);
    if (!openList().length && board) { board = false; root.classList.remove('board', 'boardcol'); }
    drawLinks(); setVeil();
  }
  function closeAll() { for (const p of panels.values()) shut(p); board = false; root.classList.remove('board', 'boardcol'); drawLinks(); }
  function topOpen() { return openList().sort((a, b) => (+b.el.style.zIndex) - (+a.el.style.zIndex))[0]; }
  function openBoard() {
    closeDoc(true);
    revClose();
    board = true; root.classList.add('board'); root.classList.toggle('boardcol', tall);
    for (const p of panels.values()) openPanel(p, true);
    if (!tall) arrangeBoard(); else for (const p of panels.values()) { p.s = 1; p.el.style.transform = ''; }
    drawLinks(); setVeil();
    if (tall) desk.scrollTop = 0;
  }
  function resetPlaces() {
    store.set(POS_KEY.one, '{}'); store.set(POS_KEY.board, '{}'); store.set(OBJ_KEY, '{}');
    if (REV()) REV().resetPlaces();
    for (const p of panels.values()) markObjects(p);
    if (board) { if (!tall) arrangeBoard(); } else for (const p of openList()) placeOne(p);
    drawLinks();
  }
  // 끌기: 단추·링크가 아닌 곳을 누르고 움직이면 옮김. 6px 넘게 움직여야 끌기로 봄(그냥 누르면 앞으로만).
  function enableDrag(p) {
    let st = null;
    p.el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || interactive(e.target) || boardCol()) { if (!boardCol()) front(p); return; }
      front(p);
      st = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x: p.x, y: p.y, moved: false };
    });
    p.el.addEventListener('pointermove', (e) => {
      if (!st || e.pointerId !== st.id) return;
      const dx = e.clientX - st.sx, dy = e.clientY - st.sy;
      if (!st.moved) { if (Math.hypot(dx, dy) < 6) return; st.moved = true; try { p.el.setPointerCapture(e.pointerId); } catch { /* 없음 */ } p.el.classList.add('dragging'); }
      e.preventDefault();
      setXY(p, st.x + dx, st.y + dy);
      drawLinks();
    });
    const end = (e) => {
      if (!st || e.pointerId !== st.id) return;
      if (st.moved) { p.el.classList.remove('dragging'); savePos(board ? 'board' : 'one', p.id, p.x, p.y); }
      st = null;
    };
    p.el.addEventListener('pointerup', end);
    p.el.addEventListener('pointercancel', end);
    p.el.addEventListener('keydown', (e) => {
      if (e.target !== p.el || boardCol()) return;
      const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!k) return;
      e.preventDefault();
      const step = e.shiftKey ? 40 : 12;
      setXY(p, p.x + k[0] * step, p.y + k[1] * step); drawLinks();
      savePos(board ? 'board' : 'one', p.id, p.x, p.y);
    });
  }
  // 객체 끌기: 서류 안의 덩어리(큰 숫자·그림·목록 …)를 하나씩 옮김. 제목 줄을 끌면 서류 전체가 옮겨짐.
  const OBJ_KEY = 'watson.hud.obj';
  const loadObj = () => { try { return JSON.parse(store.get(OBJ_KEY, '{}')) || {}; } catch { return {}; } };
  function objects(p) { return [...p.body.querySelectorAll(':scope > :not(.ops-split), :scope > .ops-split > .ops-center, :scope > .ops-split > .ops-grow > *')]; }
  function markObjects(p) {
    const saved = (loadObj()[p.id]) || {};
    objects(p).forEach((el, i) => {
      el.classList.add('hud-obj'); el.dataset.obj = String(i);
      const o = saved[i]; el.style.transform = o ? `translate(${o[0]}px, ${o[1]}px)` : '';
      if (o) { el._dx = o[0]; el._dy = o[1]; } else { el._dx = 0; el._dy = 0; }
    });
  }
  function enableObjDrag(p) {
    let st = null;
    p.body.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || interactive(e.target) || boardCol()) return;
      const el = e.target.closest('.hud-obj'); if (!el || !p.body.contains(el)) return;
      e.stopPropagation(); front(p);
      st = { id: e.pointerId, el, sx: e.clientX, sy: e.clientY, dx: el._dx || 0, dy: el._dy || 0, moved: false };
    });
    p.body.addEventListener('pointermove', (e) => {
      if (!st || e.pointerId !== st.id) return;
      const mx = (e.clientX - st.sx) / p.s, my = (e.clientY - st.sy) / p.s;
      if (!st.moved) { if (Math.hypot(mx, my) < 6) return; st.moved = true; try { p.body.setPointerCapture(e.pointerId); } catch { /* 없음 */ } st.el.classList.add('dragging'); }
      e.preventDefault(); e.stopPropagation();
      st.el._dx = Math.round(st.dx + mx); st.el._dy = Math.round(st.dy + my);
      st.el.style.transform = `translate(${st.el._dx}px, ${st.el._dy}px)`;
    });
    const end = (e) => {
      if (!st || e.pointerId !== st.id) return;
      if (st.moved) {
        st.el.classList.remove('dragging');
        const all = loadObj(); all[p.id] = all[p.id] || {}; all[p.id][st.el.dataset.obj] = [st.el._dx, st.el._dy];
        store.set(OBJ_KEY, JSON.stringify(all));
      }
      st = null;
    };
    p.body.addEventListener('pointerup', end);
    p.body.addEventListener('pointercancel', end);
  }
  // 원 → 서류 지시선 (빛이 흐름) + 일정이 떠 있으면 원 바깥 24시간 고리
  function drawLinks() {
    if (!linksEl) return;
    root.classList.toggle('hasopen', openList().length > 0);
    linksEl.replaceChildren();
    linksEl.setAttribute('viewBox', `0 0 ${vw} ${vh}`);
    const { cx, cy, D } = coreBox, R = D / 2 * 0.99;
    if (!tall) for (const p of openList()) {
      const w = p.el.offsetWidth * p.s, hh = p.el.offsetHeight * p.s;
      const ax = clamp(cx, p.x, p.x + w), ay = clamp(cy, p.y, p.y + hh);
      const dx = ax - cx, dy = ay - cy, dist = Math.hypot(dx, dy);
      if (dist < R + 16) continue;
      const sx = cx + (dx / dist) * R, sy = cy + (dy / dist) * R, L = Math.round(dist - R);
      linksEl.append(
        S('line', { x1: sx.toFixed(1), y1: sy.toFixed(1), x2: ax.toFixed(1), y2: ay.toFixed(1), class: 'l-line' }),
        S('line', { x1: sx.toFixed(1), y1: sy.toFixed(1), x2: ax.toFixed(1), y2: ay.toFixed(1), class: 'l-flow', style: `--L:${L}` }),
        S('circle', { cx: ax.toFixed(1), cy: ay.toFixed(1), r: 2.6, class: 'l-dot' }));
    }
    const sp = panels.get('schedule');
    if (sp && sp.open && !board && !tall) linksEl.append(scheduleRing(cx, cy, D / 2 * 1.07));
  }
  function scheduleRing(cx, cy, R) {
    const d = api && api.data(), g = S('g', { class: 'l-ring' });
    const now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes();
    const ang = (m) => (m / 1440) * Math.PI * 2 - Math.PI / 2, pt = (r, a) => [(cx + Math.cos(a) * r).toFixed(1), (cy + Math.sin(a) * r).toFixed(1)];
    g.append(S('circle', { cx, cy, r: R.toFixed(1), class: 'lr-base' }));
    for (let i = 0; i < 96; i++) { const a = ang(i * 15), big = i % 24 === 0, [x1, y1] = pt(R, a), [x2, y2] = pt(R + (big ? 9 : i % 4 === 0 ? 5 : 2.5), a); g.append(S('line', { x1, y1, x2, y2, class: big ? 'lr-t b' : 'lr-t' })); }
    [['0', 0], ['6', 360], ['12', 720], ['18', 1080]].forEach(([t, m]) => { const [x, y] = pt(R + 22, ang(m)); g.append(S('text', { x, y: (+y + 5).toFixed(1), 'text-anchor': 'middle', class: 'lr-l' }, t)); });
    for (const e of ((d && d.schedule) || []).filter((x) => x.day === 'today')) {
      const s0 = hm(e.start); if (s0 == null) continue;
      let s1 = hm(e.end); if (s1 == null || s1 <= s0) s1 = s0 + 30; s1 = Math.max(s1, s0 + 20);
      const a0 = ang(s0), a1 = ang(Math.min(s1, 1439)), r = R - 6, [x0, y0] = pt(r, a0), [x1, y1] = pt(r, a1);
      g.append(S('path', { d: `M${x0} ${y0} A${r.toFixed(1)} ${r.toFixed(1)} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1} ${y1}`, class: `lr-ev${e.scope === 'company' ? '' : ' me'}${s1 < nowMin ? ' past' : ''}${e.changed ? ' chg' : ''}` }));
    }
    const [hx0, hy0] = pt(R - 16, ang(nowMin)), [hx1, hy1] = pt(R + 12, ang(nowMin));
    g.append(S('line', { x1: hx0, y1: hy0, x2: hx1, y2: hy1, class: 'lr-now' }), S('circle', { cx: hx1, cy: hy1, r: 3.5, class: 'lr-nowd' }));
    return g;
  }
  function setVeil() {
    const on = !!(docEl && !docEl.hidden);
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
  // 221B: 처음 모습(서류·문서 모두 닫힘)
  function reset() { closeDoc(true); closeAll(); revClose(); setVeil(); }
  // 상업 자동화 수익 궤도 (revenue.js): 평소 숨김, 말로 부름. 서류·상황판을 띄우면 닫힘.
  const REV = () => window.WatsonRevenue || null;
  function revClose() { const R = REV(); return R ? R.close() : false; }
  function openRevenue() {
    const R = REV(); if (!R) { reply('수익 궤도는 아직 띄울 수 없습니다.'); return; }
    closeDoc(true); closeAll(); R.open(); setVeil();
    reply('수익 궤도를 띄웁니다. 숫자는 아직 예시입니다.');
  }

  // ---------- 가운데 (왓슨) ----------
  function buildCore() {
    // 2026-12-07 결재(콜라보 v2): 점선 원 여러 겹 · 반대로 도는 호 · 불규칙한 사선 고리 6개 · 둥근 홀로그램 격자 · 스캔
    const d = (cls, ...kids) => h('div', { class: cls }, ...kids);
    const dot = () => h('i');
    coreEl = h('div', { class: 'ops-core', role: 'button', tabindex: 0, 'aria-label': '왓슨. 누르면 듣기 시작', 'aria-pressed': 'false' },
      h('div', { class: 'cx-holo', 'aria-hidden': 'true' }, d('cx-grid'), d('cx-scanline')),
      d('cx-ring inner'), d('cx-ring mid'), d('cx-ring outer'), d('cx-tickring'),
      ...[1, 2, 3, 4, 5, 6].map((n) => d('cx-tilt t' + n, dot())),
      d('cx-orbit', dot()), d('cx-orbit two', dot()), d('cx-flow', dot()), d('cx-scan'),
      h('div', { class: 'cx-data left', 'aria-hidden': 'true' }, h('span', { class: 'lab' }, 'SYS ONLINE'), h('span', { class: 'rule' }), h('span', { class: 'ticks' })),
      h('div', { class: 'cx-data right', 'aria-hidden': 'true' }, h('span', { class: 'lab' }, '51° 31′ N'), h('span', { class: 'rule' }), h('span', { class: 'ticks' })),
      h('div', { class: 'cx-ring coreline' }, h('div', { class: 'core-word', 'aria-hidden': 'true' }, 'Watson')),
      h('div', { class: 'core-state', id: 'opsState' }, IDLE_STATE));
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
  const IDLE_STATE = '눌러서 말하기';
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
      else if (!closeDoc()) { const t = topOpen(); if (t) closePanel(t); else revClose(); }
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
    coreState(on ? '듣고 있습니다…' : IDLE_STATE);
  }
  function micToggle() { if (listening) stopMic(); else startMic(); }
  // 호출어 "왓슨" (2026-12-07, 자비스 쇼츠 참고): 켜 두면 누르지 않아도 "왓슨"이라고 부르면 듣기 시작. 기본 끔.
  // 크롬 음성 인식을 계속 켜 두는 방식이라 켜 있는 동안 마이크 표시가 뜹니다. 화면을 떠나면 멈춥니다.
  let wakeOn = store.get('watson.wake', '0') === '1', wakeRec = null, wakeTimer = 0, wakeFails = 0;
  const WAKE_RE = /(왓슨|와트슨|왔슨|왓선|워슨|watson)/i;
  function wakeStop() { clearTimeout(wakeTimer); const r = wakeRec; wakeRec = null; if (r) { r.onend = null; try { r.abort(); } catch { /* 없음 */ } } }
  function wakeLater(ms) { clearTimeout(wakeTimer); wakeTimer = setTimeout(wakeStart, ms); }
  function wakeStart() {
    if (!wakeOn || !SR || !visible || document.hidden || listening || wakeRec) return;
    let r;
    try { r = new SR(); r.lang = 'ko-KR'; r.continuous = true; r.interimResults = false; r.maxAlternatives = 3; } catch { return; }
    wakeRec = r;
    r.onresult = (e) => {
      if (isSpeaking()) return; // 왓슨 자기 목소리는 무시
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (!e.results[i].isFinal) continue;
        const alts = Array.from(e.results[i]).map((a) => (a.transcript || '').trim()).filter(Boolean);
        const hit = alts.find((a) => WAKE_RE.test(a)); if (!hit) continue;
        wakeFails = 0; wakeStop();
        const rest = hit.slice(hit.search(WAKE_RE)).replace(WAKE_RE, '').trim();
        if (norm(rest)) { caption(hit, ''); runCommand([hit], true); wakeLater(1500); } // "왓슨, 브리핑해 줘" 한 번에
        else { reply('네, 주인님.', false); startMic(); }
        return;
      }
    };
    r.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { setWake(false); micDenied('마이크를 쓸 수 없어 호출어를 껐습니다. '); }
      else if (e.error !== 'no-speech' && e.error !== 'aborted') wakeFails++;
    };
    r.onend = () => { if (wakeRec === r) { wakeRec = null; wakeLater(Math.min(30000, 400 * Math.pow(2, wakeFails))); } };
    try { r.start(); } catch { wakeRec = null; wakeFails++; wakeLater(3000); }
  }
  function setWake(on) {
    wakeOn = on; store.set('watson.wake', on ? '1' : '0');
    if (wakeBtn) { wakeBtn.setAttribute('aria-pressed', on ? 'true' : 'false'); wakeBtn.textContent = on ? '호출어 켬' : '호출어 끔'; }
    if (on) { wakeFails = 0; wakeStart(); } else wakeStop();
  }
  function stopMic() { try { if (rec) rec.stop(); } catch { /* 없음 */ } }
  function startMic() {
    if (!SR) { micDenied('이 브라우저는 음성 인식을 지원하지 않습니다. '); return; }
    stopSpeech();
    wakeStop();
    try {
      rec = new SR(); rec.lang = 'ko-KR'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 3;
      rec.onstart = () => { setListening(true); caption('', '말씀하세요…'); };
      let lastHeard = '', handled = false;
      rec.onresult = (e) => {
        let interim = '', fin = null;
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) fin = Array.from(r).map((a) => (a.transcript || '').trim()).filter(Boolean); else interim += r[0].transcript;
        }
        if (interim.trim()) { lastHeard = interim.trim(); caption(lastHeard, ''); }
        if (fin) {
          // 일부 브라우저(엣지 등)는 마지막 결과를 빈 글자로 줌 → 듣는 중에 받은 글자로 대신함
          if (!fin.length && lastHeard) fin = [lastHeard];
          handled = true;
          if (!fin.length) { caption('', '말소리를 글자로 받지 못했습니다. 크롬에서 마이크를 확인하고 다시 말씀해 주세요.'); return; }
          caption(fin[0], ''); runCommand(fin, true);
        }
      };
      rec.onerror = (e) => {
        setListening(false);
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') micDenied('마이크를 쓸 수 없습니다. ');
        else if (e.error === 'no-speech') caption('', '아무 말도 듣지 못했습니다. 왓슨을 다시 눌러 말씀해 주세요.');
        else if (e.error === 'network') caption('', '음성 인식 연결이 끊겼습니다. 잠시 뒤 다시 눌러 주세요.');
        else if (e.error !== 'aborted') caption('', `음성 인식을 하지 못했습니다 (${e.error}).`);
      };
      rec.onend = () => { setListening(false); if (!handled && lastHeard) { handled = true; caption(lastHeard, ''); runCommand([lastHeard], true); } wakeLater(1500); };
      rec.start();
    } catch (err) { setListening(false); caption('', '음성 인식을 시작하지 못했습니다. 잠시 뒤 다시 눌러 주세요.'); wakeLater(3000); }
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
  // 새 목소리(Supertonic 3, 무료·기기 안에서 만듦, 2026-12-07): "새 목소리 켜"로 켬. 기본은 브라우저 목소리.
  // 모델을 다 받기 전이나 오류가 나면 브라우저 목소리로 읽습니다.
  let ttsOn = store.get('watson.tts', '') === 'supertonic', ttsVoice = store.get('watson.tts.voice', 'M2'), TTS = null, ttsLoading = null;
  function ttsLoad(say) {
    if (TTS && TTS.ready()) return Promise.resolve(TTS);
    if (!ttsLoading) {
      let last = -1;
      ttsLoading = import('./tts/tts.mjs?v=3').then((m) => { TTS = m; return m.load((got, all, what) => {
        const pct = Math.min(100, Math.floor((got / all) * 100));
        if (say && pct !== last && (pct % 5 === 0 || pct === 100)) { last = pct; capSaid.textContent = `새 목소리 ${what} ${pct}% (${Math.round(got)}/${all}MB)`; capSync(); }
      }).then(() => m); });
      ttsLoading.catch(() => { ttsLoading = null; });
    }
    return ttsLoading;
  }
  function setTts(on) {
    ttsOn = on; store.set('watson.tts', on ? 'supertonic' : '');
    if (!on) { try { if (TTS) TTS.stop(); } catch { /* 없음 */ } return; }
    ttsLoad(true).then(() => reply(`새 목소리가 준비됐습니다. 지금부터 이 목소리로 말씀드리겠습니다.`))
      .catch((e) => { reply(`새 목소리를 준비하지 못했습니다. 지금 목소리로 계속합니다. (${(e && e.message) || '알 수 없는 오류'})`); });
  }
  function stopSpeech() { try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch { /* 없음 */ } try { if (TTS) TTS.stop(); } catch { /* 없음 */ } }
  const isSpeaking = () => (window.speechSynthesis && speechSynthesis.speaking) || !!(TTS && TTS.speaking());
  function speak(t) {
    if (!voiceOn || !t) return;
    if (ttsOn && TTS && TTS.ready()) { stopSpeech(); TTS.speak(t, { voice: ttsVoice }).catch(() => browserSpeak(t)); return; }
    if (ttsOn && !ttsLoading) ttsLoad(false).catch(() => {}); // 다음 말부터 새 목소리
    browserSpeak(t);
  }
  function browserSpeak(t) {
    if (!window.speechSynthesis || !t) return;
    try {
      stopSpeech();
      if (!koVoice) pickVoice();
      // 크롬 온라인 목소리는 한 번에 15초쯤 넘으면 끊김 → 문장 단위로 나눠 차례로 읽음 (2026-12-07)
      const parts = String(t).split(/(?<=[^\d\s][.!?。])\s+/); // '1.'·'0.5' 같은 숫자 뒤 점에서는 안 나눔
      for (const part of parts.map((x) => x.trim()).filter(Boolean)) {
        const u = new SpeechSynthesisUtterance(part); u.lang = 'ko-KR';
        if (koVoice) u.voice = koVoice;
        u.pitch = koMale ? 0.65 : 0.55; // 남자 목소리가 없으면 더 낮춤
        u.rate = 0.9;
        speechSynthesis.speak(u);
      }
    } catch { /* 소리 없이 진행 */ }
  }
  const capSync = () => { if (capEl) capEl.classList.toggle('on', !!(capHeard.textContent || capSaid.textContent)); };
  function caption(heard, said) { capHeard.textContent = heard ? `“${heard}”` : ''; capSaid.textContent = said || ''; capSync(); }
  let hush = false; // AI가 명령을 함께 고르면 명령 쪽 안내는 글자로만, 소리는 AI 답 하나만
  function reply(t, talk = true) { capSaid.textContent = t; capSync(); if (talk && !hush) speak(t); }

  // ---------- 명령 알아듣기 ----------
  const norm = (t) => String(t || '').toLowerCase().replace(/[\s.,!?~·'"“”‘’()\-]/g, '').replace(/^(왓슨|watson|헤이|야)+/, '');
  const CMDS = [
    { k: ['도움말', '뭐할수', '무엇을할수', '명령어', '사용법', '어떻게써'], run: () => { openHelp(); reply('쓸 수 있는 말을 띄웁니다.'); } },
    { k: ['목록화면', '기본화면', '예전화면', '메뉴화면', '목록으로', '목록보기'], run: () => { reply('목록 화면으로 갑니다.'); setTimeout(() => api.classic(), 350); } },
    { k: ['상황판', '대시보드', '전체서류', '서류전부', '서류다', '모두띄워', '다띄워', '다보여'], run: () => { openBoard(); reply('상황판을 띄웁니다.'); } },
    { k: ['수익', '수입', '수의', '상업자동화', '자동화성과', '매출', '벌이', '번돈', '입금'], run: () => openRevenue() },
    { k: ['자리정리', '자리초기화', '제자리', '원래자리', '위치초기화'], run: () => { resetPlaces(); reply('서류를 처음 자리로 돌렸습니다.'); } },
    { k: ['221b', '이이일비', '이백이십일비', '베이커가', '첫화면', '처음화면', '처음으로', '시작화면', '홈화면', '전체보기', '원래대로', '리셋', '작전실', '다닫아', '모두닫아', '전부닫아', '다치워', '화면정리'], run: () => { reset(); reply('221B로 돌아왔습니다.'); } },
    { k: ['잠금풀', '잠금해제', '풀어줘', '비밀번호'], run: () => { if (!api.hasLock()) reply('잠긴 문구가 없습니다.'); else { api.openUnlock(); reply('비밀번호를 넣어 주세요. 입력은 주인님께서 직접 해 주셔야 합니다.'); } } },
    { k: ['다시잠가', '잠가줘', '잠그'], run: () => { if (api.unlocked()) { api.relock(); reply('다시 잠갔습니다.'); } else reply('이미 잠겨 있습니다.'); } },
    { k: ['새로고침', '다시불러와', '최신으로'], run: () => { reply('새로 불러옵니다.'); setTimeout(() => location.reload(), 500); } },
    { k: ['몇시', '지금시간'], run: () => { const n = new Date(); reply(`지금은 ${n.getHours()}시 ${n.getMinutes()}분입니다.`); } },
    { k: ['새목소리꺼', '기본목소리', '원래목소리', '예전목소리'], run: () => { setTts(false); reply('원래 목소리로 돌아왔습니다.'); } },
    { k: ['새목소리', '고급목소리', '슈퍼토닉'], run: () => { if (ttsOn && TTS && TTS.ready()) { reply('이미 새 목소리입니다.'); return; } reply('새 목소리를 준비합니다. 처음 한 번은 약 400MB를 내려받으니 와이파이에서 해 주세요. 받는 동안은 지금 목소리로 말씀드립니다.'); setTts(true); } },
    { k: ['목소리바꿔', '다른목소리', '목소리변경'], run: () => { if (!ttsOn) { reply('목소리 고르기는 새 목소리에서 됩니다. “새 목소리 켜”라고 해 보세요.'); return; } const V = ['M1', 'M2', 'M3', 'M4', 'M5', 'F1', 'F2', 'F3', 'F4', 'F5']; ttsVoice = V[(V.indexOf(ttsVoice) + 1) % V.length]; store.set('watson.tts.voice', ttsVoice); reply(`${ttsVoice[0] === 'M' ? '남자' : '여자'} 목소리 ${ttsVoice.slice(1)}번입니다.`); } },
    { k: ['소리꺼', '조용히', '음소거'], run: () => { setVoice(false); reply('소리를 껐습니다.', false); } },
    { k: ['소리켜', '말해줘'], run: () => { setVoice(true); reply('소리를 켰습니다.'); } },
    { k: ['호출어꺼', '호출어끄', '부르기꺼'], run: () => { setWake(false); reply('호출어를 껐습니다. 이제 왓슨을 눌러 말씀해 주세요.'); } },
    { k: ['호출어켜', '부르기켜'], run: () => { if (!SR) { reply('이 브라우저는 음성 인식을 지원하지 않습니다.'); return; } setWake(true); reply('호출어를 켰습니다. 왓슨이라고 부르시면 듣겠습니다.'); } },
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
  // 슬랙·노션 (2026-12-03): 최근 10건만 문서로 띄움 (feeds.js). 앞에 있는 것부터 봄 → 자세한 말이 먼저
  const FEED_KEYS = [
    { which: 'slack', part: 'mention', view: 'slack-mention', k: ['멘션', '맨션', '나를부른', '부른글', '나를찾은'] },
    { which: 'slack', part: 'dm', view: 'slack-dm', k: ['dm', '디엠', '개인메시지', '다이렉트메시지'] },
    { which: 'slack', part: 'request', view: 'slack-request', k: ['업무요청'] },
    { which: 'slack', part: '', view: 'slack', k: ['슬랙', 'slack', '메신저'] },
    { which: 'notion', part: '', view: 'notion', k: ['노션', 'notion'] },
  ];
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
    for (const f of FEED_KEYS) if (f.k.some((k) => t.includes(k))) return { feed: f };
    let best = null; for (const e of viewIndex()) if (t.includes(e.k) && (!best || e.k.length > best.len)) best = { id: e.id, name: e.name, len: e.k.length };
    let bp = null; for (const [id, ks] of Object.entries(PANEL_KEYS)) for (const k of ks) if (t.includes(k) && (!bp || k.length > bp.len)) bp = { id, len: k.length };
    if (best && VIEW_TO_PANEL[best.id]) return { panel: VIEW_TO_PANEL[best.id] };
    if (best && (!bp || best.len > bp.len)) return { view: best.id, name: best.name };
    if (bp) return { panel: bp.id };
    return null;
  }
  function runCommand(alts, byVoice, noAI = false) {
    if (!api || !api.data()) { reply('아직 데이터를 불러오는 중입니다.'); return; }
    const list = [].concat(alts).filter(Boolean);
    // 묻는 말("내일 회의 있어?", "생산 어땠어?")은 낱말 하나로 서류를 띄우지 않고 대화 AI에게 (화면 조작 명령 CMDS 는 그대로 먼저)
    if (!noAI && list.length && isQuestion(list[0]) && !CMDS.some((c) => c.k.some((k) => norm(list[0]).includes(k)))) { askAI(list[0], byVoice); return; }
    for (const a of list) {
      const r = interpret(a); if (!r) continue;
      if (r.cmd) { r.cmd.run(); return; }
      if (r.panel) { const p = panels.get(r.panel); openPanel(p); if (r.panel === 'brief') reply(briefSpeech()); else reply(`${eul(p.def.ko)} 띄웁니다.`); return; }
      if (r.view) { if (openDoc(r.view)) reply(`${eul(r.name)} 띄웁니다.`); return; }
      if (r.feed) { openFeed(r.feed); return; }
    }
    if (noAI) { reply(`“${list[0] || ''}”은(는) 아직 모르는 말입니다. “도움말”이라고 해 보세요.`, byVoice); return; }
    askAI(list[0] || '', byVoice);
  }
  // 대화 AI (2026-12-07, 1단계): 정해 둔 말이 아니면 서버(chat)의 AI가 실제 자료(일정·할 일·회사 숫자·슬랙·노션)를 보고 답함.
  //   AI는 화면 명령을 '정해 둔 말'(AI_ABILITIES·메뉴 이름) 중에서만 고를 수 있음. 보내기·바꾸기는 하지 않음.
  const AI_ABILITIES = ['상황판 열어 줘', '자리 정리', '수익 보여 줘', '오늘 일정', '할 일', '생산 현황', '설비', '숏폼 채널', '공부', '생각 지도', '브리핑해 줘', '슬랙 보여 줘', '멘션', 'DM', '업무요청', '노션 보여 줘', '도움말'];
  // AI가 고른 명령은 '띄우기'만 실행 (목록 화면·새로고침·221B·다 닫아·소리·잠금처럼 화면을 바꾸는 명령은 AI가 못 함 — 12-07 '튕김' 수정)
  const AI_SAFE_CMD = /상황판|자리정리|수익|브리핑|도움말/;
  function aiCommandOk(cmd) { const r = interpret(cmd); if (!r) return false; return r.cmd ? AI_SAFE_CMD.test(norm(cmd)) : true; }
  const QUESTION = /[?？]\s*$|(뭐|뭔|무슨|언제|어디|어때|어땠|왜|어떻게|몇|누구|얼마|있어|없어|했어|됐어|맞아|알려|말해|설명|요약해|어떤가|인가요|나요|까요|니|냐)\s*[.!？?]*\s*$|^(뭐|언제|어디|왜|어떻게|몇|누구|얼마)/;
  const isQuestion = (t) => !!window.WatsonSupabase && !!window.WatsonSupabase.chat && QUESTION.test(String(t || '').trim());
  const chatLog = []; let asking = false;
  async function askAI(text, byVoice) {
    const W = window.WatsonSupabase;
    if (!W || !W.chat || !text) { reply(`“${text}”은(는) 아직 모르는 말입니다. “도움말”이라고 해 보세요.`, byVoice); return; }
    if (asking) { reply('앞의 말씀에 답하는 중입니다. 잠시만 기다려 주세요.', false); return; }
    asking = true; reply('생각 중입니다…', false);
    const abilities = [...new Set([...AI_ABILITIES, ...((api && api.views ? api.views() : []).map((v) => v.name))])].filter(aiCommandOk).slice(0, 80);
    let r;
    try { r = await W.chat({ text, history: chatLog.slice(-10), abilities }); }
    catch { r = { ok: false, say: '지금 대화 AI에 닿지 못했습니다. 잠시 뒤 다시 말씀해 주세요.', command: '' }; }
    finally { asking = false; }
    if (r.ok) { chatLog.push({ role: 'user', content: text }, { role: 'assistant', content: r.say }); if (chatLog.length > 20) chatLog.splice(0, chatLog.length - 20); }
    const cmd = r.command && aiCommandOk(r.command) ? r.command : '';
    if (cmd && /브리핑/.test(cmd)) { runCommand([cmd], false, true); return; } // 브리핑은 그 자체를 읽어 드림
    if (cmd) { hush = true; try { runCommand([cmd], false, true); } finally { hush = false; } }
    reply(r.say || '잘 못 알아들었습니다. 다시 한번 말씀해 주시겠습니까?');
  }
  // 브리핑 읽어 주기 (2026-12-07, 자비스 쇼츠 참고): 날짜 · 아침 요약 · 바로 알림을 소리로
  function briefSpeech() {
    const d = api.data() || {}; const t = d.today || {};
    const dt = toDate(t.date || todayIso());
    const out = [`${dt.getMonth() + 1}월 ${dt.getDate()}일 ${WD[dt.getDay()]}요일 브리핑입니다.`];
    const lines = ((t.morning && t.morning.lines) || []).slice(0, 5).map((l) => plain(l, '')).filter(Boolean);
    if (lines.length) out.push(...lines.map((l, i) => `${i + 1}. ${l}`));
    else out.push(`아침 요약은 ${(t.morning && t.morning.at) || '07:30'}에 채워집니다.`);
    const alerts = (t.alerts || []).slice(0, t.alertLimit || 3);
    if (alerts.length) { out.push(`바로 알림 ${alerts.length}건.`); for (const a of alerts) { const x = plain(a.text, ''); if (x) out.push(`${a.at || ''} ${x.replace(/[.。]$/, '')}.`.trim()); } }
    else out.push('바로 알림은 없습니다.');
    if (out.some((x) => x.includes('잠긴 문구'))) out.push('잠긴 문구는 잠금을 풀면 읽어 드립니다.');
    return out.join(' ');
  }
  function openFeed(f) {
    const F = window.WatsonFeeds;
    if (!F) { reply('그 화면은 아직 띄울 수 없습니다.'); return; }
    const title = F.title(f.which, f.part);
    showDoc(f.which === 'slack' ? 'DISPATCHES' : 'CASEBOOK', title, f.which === 'slack' ? '커뮤니케이션 › 메신저 · 최근 10건' : '업무관리 › 회사 · 최근 10건',
      h('div', { class: 'ops-doc' }, F.latest(f.which, f.part || '', api.data(), 10)), f.view);
    reply(`${eul(title.replace(' · ', ' '))} 띄웁니다.`);
  }
  function openHelp() {
    const ex = (t) => h('button', { class: 'ops-ex-chip', type: 'button', onclick: (e) => { e.stopPropagation(); caption(t, ''); runCommand([t], false); } }, t);
    const content = h('div', { class: 'ops-help' },
      h('h3', null, '상황판 (서류 8개 한꺼번에)'), h('p', null, ex('상황판 열어 줘'), ex('자리 정리')),
      h('h3', null, '상업 자동화 수익 (예시 숫자)'), h('p', null, ex('수익 보여 줘')),
      h('h3', null, '서류 하나씩 띄우기'), h('p', null, ex('오늘 일정'), ex('할 일'), ex('생산 현황'), ex('설비'), ex('숏폼 채널'), ex('공부'), ex('생각 지도'), ex('브리핑')),
      h('h3', null, '슬랙·노션 (최근 10건)'), h('p', null, ex('슬랙 보여 줘'), ex('멘션'), ex('DM'), ex('업무요청'), ex('노션 보여 줘')),
      h('h3', null, '목록 화면의 메뉴도 이름으로'), h('p', null, ex('회사 일정'), ex('주소록'), ex('회의 요약'), ex('돈 기록'), ex('지운 것 기록'), ex('연결 현황')),
      h('h3', null, '화면 다루기'), h('p', null, ex('221B'), ex('다 닫아'), ex('잠금 풀어'), ex('목록 화면'), ex('새로고침'), ex('소리 꺼')),
      h('h3', null, '손가락·마우스'),
      h('ul', null,
        h('li', null, '가운데 왓슨 누르기: 듣기 시작 · 한 번 더 누르면 멈춤'),
        h('li', null, '“호출어 켜”: 누르지 않아도 “왓슨”이라고 부르면 듣기 시작 (“왓슨, 브리핑해 줘”처럼 한 번에도 됨) · “호출어 꺼”로 끔'),
        h('li', null, '“브리핑해 줘”: 오늘 날짜·아침 요약·바로 알림을 소리로 읽어 드림'),
        h('li', null, '궁금한 것은 그냥 물어보세요(“내일 회의 있어?”, “어제 생산 어땠어?”): 대화 AI가 실제 자료를 보고 답함 · 로그인 필요 · 보내기·바꾸기는 하지 않음'),
        h('li', null, '“새 목소리 켜”: 무료 고급 목소리(기기 안에서 만듦, 처음 한 번 약 400MB 받기) · “목소리 바꿔”: 남자 1~5·여자 1~5 차례로 · “원래 목소리”: 되돌리기'),
        h('li', null, '서류는 평소 숨김 · 말로 부르면 뜹니다 · ×: 닫기 · Esc: 맨 위 서류 닫기'),
        h('li', null, '서류 제목을 끌면 서류 전체, 안의 숫자·그림·목록을 끌면 그것만 옮겨집니다(자리 기억) · “자리 정리”: 처음 자리로'),
        h('li', null, '위 왼쪽 “221B”: 처음 모습으로 (열린 서류·문서를 모두 닫음)'),
        h('li', null, '키보드: 스페이스 = 듣기, Esc = 닫기, Home = 221B')),
      h('p', { class: 'ops-note' }, '음성 인식은 브라우저 기능입니다. 크롬에서는 소리가 구글 서버에서 글자로 바뀝니다.'));
    showDoc('HANDBOOK', '쓸 수 있는 말', '', content, 'help');
  }
  function setVoice(on) { voiceOn = on; store.set('watson.voice', on ? '1' : '0'); voiceBtn.setAttribute('aria-pressed', on ? 'true' : 'false'); voiceBtn.textContent = on ? '소리 켬' : '소리 끔'; if (!on) stopSpeech(); }

  // ---------- 틀 만들기 ----------
  function build() {
    if (built) return; built = true;
    injectStyle();
    root = h('div', { id: 'ops', class: 'ops', hidden: true, role: 'region', 'aria-label': '작전실 — 221B' });
    const bg = h('img', { class: 'ops-bg', src: '221b.jpg', alt: '', 'aria-hidden': 'true', draggable: 'false', decoding: 'async' });
    desk = h('div', { class: 'ops-desk' });
    veil = h('div', { class: 'ops-veil', 'aria-hidden': 'true' });
    veil.addEventListener('click', () => { closeDoc(); });
    linksEl = S('svg', { class: 'ops-links', 'aria-hidden': 'true' });
    root.append(bg, linksEl, buildCore(), h('div', { class: 'ops-hint', 'aria-hidden': 'true' }, 'PERSONAL ASSISTANT · READY'), desk, veil);
    for (const d of DEFS) makePanel(d);

    updEl = h('span', { class: 'ops-upd' }, '최근 업데이트 —');
    exEl = h('span', { class: 'ops-tag ex', hidden: true }, '시험판 · 예시 데이터');
    lockBtn = h('button', { class: 'ops-btn', type: 'button', hidden: true, onclick: () => { if (api.unlocked()) { api.relock(); reply('다시 잠갔습니다.', false); } else api.toggleUnlock(); } }, '잠금 풀기');
    voiceBtn = h('button', { class: 'ops-btn', type: 'button', 'aria-pressed': voiceOn ? 'true' : 'false', title: '왓슨이 대답을 소리로 읽을지', onclick: () => setVoice(!voiceOn) }, voiceOn ? '소리 켬' : '소리 끔');
    wakeBtn = h('button', { class: 'ops-btn', type: 'button', hidden: !SR, 'aria-pressed': wakeOn ? 'true' : 'false', title: '켜 두면 "왓슨"이라고 부를 때 듣기 시작 (마이크가 계속 켜짐)', onclick: () => setWake(!wakeOn) }, wakeOn ? '호출어 켬' : '호출어 끔');
    outBtn = h('button', { class: 'ops-btn', type: 'button', hidden: true, onclick: () => api.logout() }, '나가기');
    homeBtn = h('button', { class: 'ops-btn b221', type: 'button', title: '221B — 처음 모습으로 (Home 키)', onclick: () => reset() }, '221B');
    topHud = h('header', { class: 'ops-top' },
      h('div', { class: 'ops-side l' }, homeBtn, lockBtn, exEl),
      buildClock(),
      h('div', { class: 'ops-side r' }, updEl, voiceBtn, wakeBtn,
        h('a', { class: 'ops-btn', href: '#today', title: '메뉴가 있는 기존 화면 (마이크를 쓸 수 없을 때)' }, '목록 화면'), outBtn));
    capHeard = h('span', { class: 'heard' }); capSaid = h('span', { class: 'said' });
    capEl = h('p', { class: 'ops-cap', 'aria-live': 'polite' }, capHeard, capSaid);
    root.append(topHud, capEl, buildDoc());
    document.body.append(root);
    if (window.WatsonRevenue) window.WatsonRevenue.mount(root, { core: () => coreBox, top: () => clockBottom(), onClose: () => setVeil() });

    document.addEventListener('keydown', onKey);
    let rt = 0;
    window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (visible) layout(); }, 120); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { stopMic(); wakeStop(); } else wakeLater(800); });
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
    wakeLater(800);
    if (ttsOn) ttsLoad(false).catch(() => {}); // 새 목소리를 켜 두셨으면 미리 준비(저장소에 있으면 금방)
  }
  function hide() {
    if (!built) return;
    visible = false; root.hidden = true; stopMic(); wakeStop();
    stopSpeech();
  }
  function update(a) { api = a; if (built) refresh(); }
  window.WatsonMap = { show, hide, update, _interpret: (t) => (api ? interpret(t) : null), _listen: () => micToggle(), _run: (t) => runCommand([t], false), _state: () => ({ revenue: !!(REV() && REV().isOpen()), listening, open: openList().map((p) => p.id), board, docView, tall, core: coreBox, pos: Object.fromEntries(openList().map((p) => [p.id, [Math.round(p.x), Math.round(p.y), +p.s.toFixed(3)]])) }) };

  // ---------- 모양 ----------
  function injectStyle() {
    const css = `
#ops{--ink:#0E1116;--brass:#C9A227;--brass2:#E0BE57;--brass-d:rgba(201,162,39,.36);--parch:#E8DCC0;--parch2:#BDB297;--parch3:#8C836F;--ox:#7A1F2B;--ox2:#D06470;--verd:#6E8B74;--verd2:#98BBA0;
position:fixed;inset:0;z-index:50;overflow:hidden;color:var(--parch);font-family:Arial,"Helvetica Neue",Helvetica,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;font-size:14px;line-height:1.5;letter-spacing:-.01em;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent;color-scheme:dark;
background:#0b0c0e}
#ops[hidden]{display:none}
#ops .num{font-variant-numeric:lining-nums tabular-nums}
#ops :focus-visible{outline:2px solid var(--brass2);outline-offset:3px}
@keyframes opsSpin{to{transform:rotate(360deg)}}
@keyframes opsPulse{0%{opacity:.7;transform:scale(.6)}100%{opacity:0;transform:scale(1.5)}}
@keyframes opsBreath{0%,100%{opacity:.5}50%{opacity:1}}
/* 배경: 221B 그림 한 장, 화면을 덮도록 확대 */
.ops-bg{position:absolute;inset:0;z-index:0;width:100%;height:100%;object-fit:cover;object-position:50% 50%;display:block;pointer-events:none;-webkit-user-drag:none}
/* 서류: 평소 숨김 → 말로 부르면(.focus) 가운데에 뜸 */
.ops-desk{position:absolute;inset:0;pointer-events:none}
.ops-panel{box-sizing:border-box;color:var(--parch)}
.ops-panel.doc{--parch:#2b2217;--parch2:#4a3e2e;--parch3:#6f6250;--brass:#8a6512;--brass2:#9c7414;--brass-d:rgba(138,101,18,.4);--ox2:#9b2c3a;--verd2:#3f6e4b;
padding:18px 20px 14px;border:1px solid rgba(90,70,40,.35);border-radius:2px;color:var(--parch);text-shadow:none;
background:radial-gradient(circle at 18% 12%,rgba(255,255,255,.38),rgba(255,255,255,0) 42%),radial-gradient(circle at 86% 92%,rgba(120,88,40,.2),rgba(120,88,40,0) 46%),linear-gradient(176deg,#f0e7d0 0%,#e6d9bb 60%,#dccdab 100%);
box-shadow:0 2px 3px rgba(0,0,0,.35),0 16px 34px rgba(0,0,0,.55)}
/* v2.9.3 HUD 서류: 상자 없음 · 글자와 선만 빛남 · 끌어 옮기기 */
.ops-panel.hud{position:absolute;left:0;top:0;width:340px;padding:4px 8px 6px;transform-origin:0 0;pointer-events:auto;cursor:grab;touch-action:none;background:none;border:0;box-shadow:none;
text-shadow:0 0 1px rgba(0,0,0,.95),0 1px 3px rgba(0,0,0,.95),0 0 14px rgba(0,0,0,.75),0 0 10px rgba(201,162,39,.25)}
.ops-panel.hud[hidden]{display:none}
.ops-panel.hud.dragging{cursor:grabbing}
.ops-panel.hud.dragging .ops-ph h2{color:#fff3cf}
.ops-panel.hud:focus{outline:none}
.ops-panel.hud:focus-visible{outline:1px dashed var(--brass-d);outline-offset:6px}
.ops-panel.hud.arrive{animation:opsFlick .7s ease-out both}
@keyframes opsFlick{0%{opacity:0}20%{opacity:.8}30%{opacity:.1}50%{opacity:1}60%{opacity:.5}100%{opacity:1}}
.ops-panel.hud .ops-ph{margin-bottom:10px}
.ops-panel.hud .ops-ph h2{font-size:24px;font-weight:600}
.ops-panel.hud .ops-ph .ops-en{white-space:nowrap}
.ops-panel.hud .g-sub{display:none}
.ops-panel.hud .k-node text,.ops-panel.hud .k-node.c text{font-size:15px}
#ops.board:not(.boardcol) .ops-panel.hud .k-node text,#ops.board:not(.boardcol) .ops-panel.hud .k-node.c text{font-size:17px}
.ops-panel.hud .ops-en{color:var(--brass2);text-shadow:0 0 10px rgba(201,162,39,.7),0 1px 3px #000}
.ops-panel.hud .ops-x{color:var(--parch2);font-size:22px}
.ops-panel.hud .ops-split{flex-direction:column;align-items:stretch;gap:6px}
.ops-panel.hud .ops-tag,.ops-panel.hud .ops-note,.ops-panel.hud .ops-cap2,.ops-panel.hud .ops-stats span,.ops-panel.hud .ops-goal,.ops-panel.hud .ops-lock,.ops-panel.hud .hb-n{font-size:12px}
.ops-panel.hud .ops-note,.ops-panel.hud .ops-cap2,.ops-panel.hud .ops-stats span{color:var(--parch2)}
.ops-panel.hud .hb-b{height:4px;background:none;border-bottom:1px solid rgba(201,162,39,.3)}
.ops-panel.hud .hb-b i{background:linear-gradient(90deg,rgba(201,162,39,.15),var(--brass2));box-shadow:0 0 8px rgba(201,162,39,.8)}
.ops-panel.hud .g-bg{stroke-width:5;stroke-opacity:.16}
.ops-panel.hud .g-fg{stroke-width:5;filter:drop-shadow(0 0 4px rgba(201,162,39,.95))}
.ops-panel.hud .r-lab,.ops-panel.hud .d-cap,.ops-panel.hud .d-lab{font-size:12px}
.ops-panel.hud .ops-dial,.ops-panel.hud .ops-radar{width:224px;height:224px}
.ops-panel.hud .ops-big{color:#fff3cf;text-shadow:0 0 18px rgba(201,162,39,.6),0 2px 4px #000}
.ops-panel.hud .ops-stats b{text-shadow:0 0 16px rgba(201,162,39,.5),0 2px 4px #000}
.ops-panel.hud .c-lab{font-size:12.5px}
.ops-panel.hud .c-bar{fill-opacity:.12;stroke:var(--brass);stroke-width:1}
.ops-panel.hud .s-line{filter:drop-shadow(0 0 4px rgba(201,162,39,.95))}
/* 상황판: 원 → 서류 지시선 */
.ops-links{position:absolute;left:0;top:0;width:100%;height:100%;z-index:1;pointer-events:none;overflow:visible}
.l-line{stroke:var(--brass);stroke-opacity:.45;stroke-width:1}
.l-flow{stroke:var(--brass2);stroke-width:3;stroke-linecap:round;stroke-dasharray:.1 calc(var(--L) * 1px);filter:drop-shadow(0 0 3px var(--brass));animation:opsFlow 3.6s linear infinite;opacity:.85}
@keyframes opsFlow{from{stroke-dashoffset:0}to{stroke-dashoffset:calc(var(--L) * -1px)}}
.l-dot{fill:var(--brass2);filter:drop-shadow(0 0 3px var(--brass))}
.lr-base{fill:none;stroke:var(--brass);stroke-opacity:.25;stroke-width:.8}
.lr-t{stroke:var(--brass);stroke-opacity:.45;stroke-width:1}
.lr-t.b{stroke-opacity:1;stroke-width:2}
.lr-l{fill:var(--parch2);font-size:15px;font-weight:600}
.lr-ev{fill:none;stroke-width:7;stroke:var(--brass);filter:drop-shadow(0 0 4px rgba(201,162,39,.9))}
.lr-ev.me{stroke:#FFF1C9}
.lr-ev.chg{stroke:var(--ox2)}
.lr-ev.past{stroke-opacity:.3;filter:none}
.lr-now{stroke:var(--ox2);stroke-width:2.2;stroke-linecap:round}
.lr-nowd{fill:var(--ox2)}
/* 상황판(PC): 8개가 한 화면에 들어가도록 서류마다 핵심만 (자세한 것은 하나씩 띄우거나 '자세히 보기') */
#ops.board:not(.boardcol) .ops-panel.hud{width:300px}
#ops.board:not(.boardcol) .ops-panel.hud :is(.ops-dial,.ops-radar,.ops-note,.ops-cols,.ops-sub:not(.first),.ops-pf){display:none}
#ops.board:not(.boardcol) .ops-panel.hud :is(.ops-list,.ops-hbars,.ops-plants,.ops-brief) li:nth-child(n+4){display:none}
#ops.board:not(.boardcol) .ops-panel.hud[data-id="ideas"] .ops-list,#ops.board:not(.boardcol) .ops-panel.hud[data-id="channel"] .ops-hbars{display:none}
#ops.board:not(.boardcol) .ops-panel.hud .ops-ph{flex-wrap:nowrap;margin-bottom:6px}
#ops.board:not(.boardcol) .ops-panel.hud .ops-ph h2{font-size:20px;white-space:nowrap}
/* 휴대폰 상황판: 서류를 아래로 줄 세움 (끌기 없음) */
#ops.boardcol .ops-desk{pointer-events:auto;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:calc(var(--deskTop,150px)) 12px 90px;display:flex;flex-direction:column;gap:22px;z-index:31}
#ops.boardcol .ops-panel.hud{position:relative;transform:none!important;width:auto;max-width:420px;margin:0 auto;cursor:default;touch-action:pan-y}
#ops.boardcol .ops-core{opacity:.25;pointer-events:none}
#ops.tall.hasopen .ops-core{opacity:.22}
/* 일정 하나만 띄우면 24시간 시계는 원 바깥 고리로 (서류 안 작은 시계는 숨김) */
#ops:not(.tall):not(.board) .ops-panel.hud[data-id="schedule"] .ops-center{display:none}
.ops-core{transition:opacity .3s}
/* 서류 안 객체(숫자·그림·목록)도 하나씩 끌어 옮김 */
.ops-panel.hud .hud-obj{cursor:grab;touch-action:none}
.ops-panel.hud .hud-obj.dragging{cursor:grabbing;outline:1px dashed rgba(224,190,87,.45);outline-offset:4px}
.ops-panel.hud .ops-ph{cursor:move}
#ops.boardcol .ops-panel.hud .hud-obj{transform:none!important;cursor:default;touch-action:pan-y}
/* 가리개 (서류·문서가 떠 있을 때만) */
.ops-veil{position:absolute;inset:0;z-index:55;background:rgba(5,6,9,.55);opacity:0;pointer-events:none;transition:opacity .35s}
.ops-veil.on{opacity:1;pointer-events:auto}
/* 가운데 왓슨 (바탕 투명, 빛 테만 옅게) */
.ops-core{position:absolute;left:0;top:0;width:300px;height:300px;z-index:30;transform-origin:50% 50%;border-radius:50%;display:grid;place-items:center;cursor:pointer;background:transparent}
/* 왓슨 코어 (2026-12-07 콜라보 v2 결재) — 300px 상자 기준 %, 크기는 transform scale */
.ops-core{--tint:var(--brass);isolation:isolate}
.ops-core>div{position:absolute;pointer-events:none}
.cx-holo{inset:4%;border-radius:50%;overflow:hidden;z-index:-2;-webkit-mask-image:radial-gradient(circle,rgba(0,0,0,.72) 0%,rgba(0,0,0,.45) 52%,transparent 74%);mask-image:radial-gradient(circle,rgba(0,0,0,.72) 0%,rgba(0,0,0,.45) 52%,transparent 74%)}
.cx-grid{position:absolute;inset:-8%;background-image:linear-gradient(rgba(224,190,87,.12) 1px,transparent 1px),linear-gradient(90deg,rgba(224,190,87,.12) 1px,transparent 1px);background-size:14px 14px;-webkit-mask-image:radial-gradient(circle,#000 0%,rgba(0,0,0,.65) 48%,transparent 74%);mask-image:radial-gradient(circle,#000 0%,rgba(0,0,0,.65) 48%,transparent 74%)}
.cx-scanline{position:absolute;left:0;right:0;height:2px;top:-4%;background:linear-gradient(90deg,transparent,rgba(232,220,192,.48),rgba(224,190,87,.72),rgba(232,220,192,.48),transparent);box-shadow:0 0 12px rgba(224,190,87,.35);animation:cxScan 9s linear infinite}
.cx-ring{border-radius:50%;aspect-ratio:1}
.cx-ring.coreline{width:37%;border:1.8px dashed rgba(255,224,133,.72);filter:drop-shadow(0 0 5px rgba(224,190,87,.34));animation:cxBreathe 3.6s ease-in-out infinite;display:grid;place-items:center;z-index:2}
.cx-ring.inner{width:49%;border:1px dotted rgba(224,190,87,.34);opacity:.62;animation:opsSpin 42s linear infinite}
.cx-ring.mid{width:65%;border:1.5px solid rgba(255,224,133,.38);border-left-color:transparent;border-right-color:transparent;filter:drop-shadow(0 0 4px rgba(224,190,87,.22));animation:opsSpin 19s linear infinite}
.cx-ring.outer{width:84%;border:1px dashed rgba(224,190,87,.3);border-top-color:rgba(224,190,87,.16);animation:opsSpin 31s linear infinite reverse}
.cx-tickring{width:94%;aspect-ratio:1;border-radius:50%;background:repeating-conic-gradient(from 0deg,rgba(224,190,87,.39) 0deg .18deg,transparent .18deg 6deg);-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 1px),#000 calc(100% - 1px),transparent 100%);mask:radial-gradient(farthest-side,transparent calc(100% - 1px),#000 calc(100% - 1px),transparent 100%);opacity:.72}
.cx-orbit{width:76%;aspect-ratio:1;border:1px solid transparent;border-top-color:rgba(224,190,87,.52);border-radius:50%;animation:opsSpin 11s linear infinite}
.cx-orbit.two{width:58%;border-top-color:transparent;border-bottom-color:rgba(224,190,87,.38);animation-duration:16s;animation-direction:reverse}
.cx-orbit i{position:absolute;top:-3px;left:50%;width:5px;height:5px;border-radius:50%;background:var(--brass);box-shadow:0 0 7px rgba(224,190,87,.85),0 0 15px rgba(224,190,87,.34)}
.cx-orbit.two i{top:auto;bottom:-3px}
.cx-orbit::after{content:"";position:absolute;top:-1px;left:50%;height:1px;width:28px;transform-origin:left center;background:linear-gradient(90deg,rgba(224,190,87,.48),transparent)}
.cx-orbit.two::after{top:auto;bottom:-1px;transform:rotate(180deg)}
.cx-flow{width:89%;aspect-ratio:1;border-radius:50%;animation:opsSpin 30s linear infinite}
.cx-flow i{position:absolute;width:3px;height:3px;border-radius:50%;background:var(--parch);box-shadow:0 0 7px var(--brass);top:0;left:50%}
.cx-scan{width:96%;aspect-ratio:1;border-radius:50%;background:conic-gradient(from 0deg,transparent 0 78%,rgba(224,190,87,.015) 83%,rgba(224,190,87,.26) 99%,transparent);-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 1.5px),#000 calc(100% - 1.5px));mask:radial-gradient(farthest-side,transparent calc(100% - 1.5px),#000 calc(100% - 1.5px));animation:opsSpin 7s linear infinite}
.cx-tilt{width:var(--w);height:var(--h);border:1px solid transparent;border-top-color:rgba(232,220,192,var(--a));border-bottom-color:rgba(224,190,87,calc(var(--a) * .45));border-radius:50%;transform:translate(var(--x,0),var(--y,0)) rotate(var(--r));z-index:-1}
.cx-tilt i{position:absolute;left:0;top:0;width:4px;height:4px;border-radius:50%;background:var(--parch);box-shadow:0 0 7px rgba(224,190,87,.9),0 0 14px rgba(224,190,87,.35);offset-path:ellipse(50% 50% at 50% 50%);offset-rotate:0deg;offset-anchor:center;animation:cxRide var(--d) linear infinite;animation-delay:var(--s,0s)}
.cx-tilt.t1{--w:88%;--h:40%;--r:-24deg;--d:29s;--a:.46}
.cx-tilt.t2{--w:97%;--h:29%;--r:37deg;--x:3%;--y:-2%;--d:31s;--a:.34;--s:-9s;border-width:1.5px;z-index:3}
.cx-tilt.t3{--w:74%;--h:21%;--r:-71deg;--x:-4%;--y:3%;--d:23s;--a:.3;--s:-15s;border-style:dashed}
.cx-tilt.t4{--w:103%;--h:17%;--r:53deg;--x:-2%;--y:4%;--d:31s;--a:.22;--s:-4s;z-index:3}
.cx-tilt.t5{--w:66%;--h:36%;--r:9deg;--x:5%;--y:2%;--d:21s;--a:.26;--s:-18s;border-style:dotted;border-width:1.5px}
.cx-tilt.t6{--w:91%;--h:13%;--r:-41deg;--x:2%;--y:-5%;--d:27s;--a:.2;--s:-11s}
.cx-tilt.t2 i,.cx-tilt.t3 i,.cx-tilt.t6 i{animation-direction:reverse}
.cx-tilt.t2 i{width:5px;height:5px}
.cx-data{top:50%;width:80px;transform:translateY(-50%);display:flex;flex-direction:column;gap:5px;color:rgba(232,220,192,.8);font-size:10.5px;letter-spacing:.12em;white-space:nowrap;text-shadow:0 1px 3px #000,0 0 8px #000}
.cx-data.left{right:calc(50% + 158px);align-items:flex-end}.cx-data.right{left:calc(50% + 158px);align-items:flex-start}
.cx-data .lab{color:var(--brass)}
.cx-data .rule{height:1px;width:40px;background:linear-gradient(90deg,transparent,rgba(224,190,87,.58))}.cx-data.right .rule{background:linear-gradient(90deg,rgba(224,190,87,.58),transparent)}
.cx-data .ticks{height:6px;width:38px;background:repeating-linear-gradient(90deg,rgba(224,190,87,.48) 0 1px,transparent 1px 6px);opacity:.65}
.core-word{position:relative;font-family:inherit;font-size:20px;font-weight:300;line-height:1;letter-spacing:.2em;padding-left:.2em;color:var(--parch);text-shadow:0 1px 3px #000,0 0 8px #000}
.core-word::after{content:"";position:absolute;left:5%;right:5%;height:1px;bottom:-8px;background:linear-gradient(90deg,transparent,var(--tint),transparent);animation:cxGauge 3.6s ease-in-out infinite}
.core-state{top:calc(100% + 10px);left:50%;transform:translateX(-50%);white-space:nowrap;font-size:11px;letter-spacing:.18em;color:var(--parch);text-shadow:0 1px 3px #000,0 0 8px #000;z-index:3}
.core-state::before{content:"";display:inline-block;width:4px;height:4px;border-radius:50%;background:var(--brass);box-shadow:0 0 8px var(--brass);margin:0 8px 2px 0}
#ops.listening .ops-core{--tint:var(--ox2)}
#ops.listening .cx-ring.coreline{border-color:rgba(208,100,112,.72);filter:drop-shadow(0 0 16px rgba(208,100,112,.45));animation-duration:.85s}
#ops.listening .cx-ring.inner,#ops.listening .cx-ring.mid,#ops.listening .cx-ring.outer{border-color:rgba(208,100,112,.38)}
#ops.listening .cx-ring.mid{border-left-color:transparent;border-right-color:transparent}
#ops.listening .cx-orbit{border-top-color:rgba(208,100,112,.72);animation-duration:3s}
#ops.listening .cx-orbit.two{border-top-color:transparent;border-bottom-color:rgba(208,100,112,.52)}
#ops.listening .cx-orbit i,#ops.listening .cx-flow i,#ops.listening .core-state::before{background:var(--ox2);box-shadow:0 0 10px var(--ox2)}
#ops.listening .cx-scan{background:conic-gradient(from 0deg,transparent 0 75%,rgba(208,100,112,.03) 82%,rgba(208,100,112,.52) 99%,transparent)}
#ops.listening .cx-scanline{background:linear-gradient(90deg,transparent,rgba(208,100,112,.42),transparent)}
#ops.listening .cx-tilt{border-top-color:rgba(208,100,112,var(--a));border-bottom-color:rgba(208,100,112,calc(var(--a) * .45))}
#ops.listening .cx-tilt i{background:var(--ox2);box-shadow:0 0 9px var(--ox2);animation-duration:calc(var(--d) / 3)}
@keyframes cxBreathe{0%,100%{opacity:.72;filter:brightness(.8)}50%{opacity:1;filter:brightness(1.25)}}
@keyframes cxGauge{0%,100%{transform:scaleX(.24);opacity:.55}50%{transform:scaleX(1);opacity:1}}
@keyframes cxScan{0%{top:-4%;opacity:0}8%{opacity:.7}92%{opacity:.7}100%{top:104%;opacity:0}}
@keyframes cxRide{from{offset-distance:0%}to{offset-distance:100%}}
/* 아래 한 줄 */
.ops-hint{position:absolute;left:50%;bottom:calc(30px + env(safe-area-inset-bottom));z-index:31;transform:translateX(-50%);font-size:12px;letter-spacing:.18em;color:rgba(232,220,192,.68);white-space:nowrap;pointer-events:none;text-shadow:0 1px 3px #000,0 0 8px #000;transition:opacity .3s}
#ops.hasopen .cx-data,#ops.board .cx-data,#ops.hasopen:not(.listening) .core-state,#ops.board:not(.listening) .core-state{display:none}
#ops.hasopen .ops-hint,#ops.board .ops-hint,#ops:has(.ops-cap.on) .ops-hint{opacity:0}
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
.ops-panel.doc .ops-x:hover{color:var(--parch);text-shadow:none}
.ops-panel .ops-ex-chip{background:rgba(138,101,18,.12)}
.ops-panel .ops-ex-chip:hover{background:rgba(138,101,18,.24);color:var(--parch)}
.ops-lock{display:inline-flex;align-items:center;min-height:22px;padding:0;border:0;background:none;color:var(--brass);font:600 11.5px/1 Arial,"Helvetica Neue",Helvetica,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;text-decoration:underline dotted;text-underline-offset:3px;cursor:pointer}
/* 위: 가운데 시계, 왼쪽·오른쪽 버튼 */
.ops-top{position:absolute;left:0;right:0;top:0;z-index:58;display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:start;gap:10px;padding:14px 18px 0;padding-top:calc(14px + env(safe-area-inset-top));pointer-events:none}
.ops-side{display:flex;flex-wrap:wrap;align-items:center;align-content:flex-start;gap:6px;min-width:0;pointer-events:auto}
.ops-side.r{justify-content:flex-end}
.ops-clock{grid-column:2;text-align:center;line-height:1;pointer-events:none}
.ops-time{font-size:clamp(44px,5vw,64px);font-weight:300;line-height:1;letter-spacing:.17em;padding-left:.17em;color:var(--parch);text-shadow:0 1px 3px #000,0 0 8px #000,0 0 30px rgba(224,190,87,.25)}
.ops-date{margin-top:10px;font-size:14px;color:var(--brass);letter-spacing:.19em;text-shadow:0 1px 3px #000,0 0 8px #000}
.ops-upd{font-size:11px;color:var(--parch3);font-variant-numeric:tabular-nums;margin-right:4px}
.ops-btn{position:relative;display:inline-flex;align-items:center;gap:6px;min-height:34px;padding:0 8px;border:0;border-radius:0;background:none;color:var(--parch);letter-spacing:.08em;font:600 12px/1 Arial,"Helvetica Neue",Helvetica,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;text-decoration:none;cursor:pointer;white-space:nowrap;text-shadow:0 1px 2px rgba(0,0,0,.8)}
.ops-btn::after{content:"";position:absolute;left:8px;right:8px;bottom:5px;height:1px;background:rgba(224,190,87,.4);transform:scaleX(.35);transition:transform .25s,background .25s}
.ops-btn:hover{color:#fff}.ops-btn:hover::after{transform:scaleX(1);background:var(--brass)}
.ops-btn.b221{color:var(--brass2);letter-spacing:.14em}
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
.ops-time{font-size:40px}
.cx-data,.cx-tilt.t4,.cx-tilt.t6{display:none}
.ops-btn{min-height:30px;padding:0 6px;font-size:12px}
.ops-top .ops-tag.ex{display:none}
}
@media (prefers-reduced-motion: reduce){
.ops-core *,.ops-core *::before,.ops-core *::after,.r-sweep,.r-pulse{animation:none!important}
.ops-panel,.ops-veil,.ops-cap{transition:none!important}
.ops-panel.hud.arrive,.l-flow{animation:none!important}
.l-flow{display:none}
}
`;
    document.head.append(h('style', { id: 'ops-style' }, css));
  }
})();

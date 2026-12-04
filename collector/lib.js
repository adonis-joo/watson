// 왓슨 수집기 — 순수 함수 모음 (브라우저 확장과 node 시험이 함께 씀)
// 회사 화면에서 받은 숫자를 '요약 숫자'로만 줄입니다. 사람 이름·이슈 글 내용은 담지 않습니다.

export const VERSION = '1.0.3';

// 이 날짜(BOS 생산일)부터만 모음. 그 전 날짜는 보내지 않음(주인님 결정 2026-12-04)
export const FIRST_DATE = '2026-12-04';

// 한국 날짜 'YYYY-MM-DD'
export function kstDate(now = new Date(), addDays = 0) {
  const t = new Date(now.getTime() + 9 * 3600 * 1000 + addDays * 86400 * 1000);
  return t.toISOString().slice(0, 10);
}

// BOS 생산일: BOS 는 아침(약 07시, live-count 의 reset_at)에 하루가 바뀜.
// reset_at 이 있으면 그 시각의 한국 날짜, 없으면 '한국 시각 − 7시간'의 날짜.
export function prodDate(liveJson, now = new Date()) {
  const r = liveJson && Date.parse(liveJson.reset_at);
  if (r && r <= now.getTime() && now.getTime() - r < 30 * 3600 * 1000) return kstDate(new Date(r + 60 * 1000));
  return kstDate(new Date(now.getTime() - 7 * 3600 * 1000));
}
export function addDay(date, d) {
  const t = new Date(date + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() + d);
  return t.toISOString().slice(0, 10);
}

// 저장해 둔 계획(현재 plan·직전 planPrev) 중 그 날짜 것을 고름. 없으면 null.
export function planFor(date, plan, planPrev) {
  for (const p of [plan, planPrev]) if (p && p.date === date && Array.isArray(p.factories)) return p;
  return null;
}

// 계획 화면을 새로 읽었을 때 저장할 값: 날짜가 바뀌었으면 옛 계획을 planPrev 로 넘김
export function rollPlan(oldPlan, oldPrev, newPlan) {
  const prev = oldPlan && oldPlan.date !== newPlan.date ? oldPlan : oldPrev || null;
  return { plan: newPlan, planPrev: prev && prev.date !== newPlan.date ? prev : null };
}

const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const s = (v, max = 60) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);

// 계획(BOS 생산 목표 화면에서 읽은 것) + 실적(/api/production-status) → 공장별 계획·실적
export function planActual(planFactories, statusJson) {
  const act = new Map(); // factory -> Map(item -> qty)
  for (const r of (statusJson && Array.isArray(statusJson.items) ? statusJson.items : [])) {
    const f = s(r.factory), i = s(r.item);
    if (!f || !i) continue;
    if (!act.has(f)) act.set(f, new Map());
    act.get(f).set(i, (act.get(f).get(i) || 0) + n(r.qty));
  }
  const out = [];
  const seen = new Set();
  for (const pf of Array.isArray(planFactories) ? planFactories : []) {
    const f = s(pf.factory);
    if (!f || seen.has(f)) continue;
    seen.add(f);
    const am = act.get(f) || new Map();
    const items = [];
    const used = new Set();
    for (const it of pf.items || []) {
      const name = s(it.item);
      if (!name) continue;
      used.add(name);
      items.push({ line: s(it.line), item: name, plan: n(it.plan), actual: am.get(name) || 0 });
    }
    for (const [name, q] of am) if (!used.has(name)) items.push({ line: '', item: name, plan: 0, actual: q });
    out.push({ factory: f, plan: n(pf.plan) || items.reduce((a, b) => a + b.plan, 0), actual: items.reduce((a, b) => a + b.actual, 0), items });
  }
  // 계획 화면에 없는 공장(계획을 못 읽은 때 포함)도 실적은 보이게
  for (const [f, am] of act) {
    if (seen.has(f)) continue;
    const items = [...am].map(([item, actual]) => ({ line: '', item, plan: null, actual }));
    out.push({ factory: f, plan: null, actual: items.reduce((a, b) => a + b.actual, 0), items });
  }
  const totals = {
    plan: out.some((f) => f.plan != null) ? out.reduce((a, f) => a + (f.plan || 0), 0) : null,
    actual: out.reduce((a, f) => a + f.actual, 0),
  };
  return { factories: out, totals };
}

// 쿼터별 생산량 (/api/production-quarters) → 그날만, 공장·쿼터·주야 합계
export function quarters(json, date) {
  const m = new Map();
  for (const r of (json && Array.isArray(json.items) ? json.items : [])) {
    if (r.d !== date) continue;
    const k = `${s(r.factory)}|${s(r.q)}|${s(r.shift)}`;
    m.set(k, (m.get(k) || 0) + n(r.qty));
  }
  return { rows: [...m].map(([k, qty]) => { const [factory, q, shift] = k.split('|'); return { factory, q, shift, qty }; }) };
}

// 생산 이슈 (/api/production-issue) → 개수만 (글 내용·사람 이름 없음)
export function issues(json) {
  const rows = json && Array.isArray(json.rows) ? json.rows : [];
  const byType = {};
  const byLine = new Map();
  let open = 0, urgent = 0;
  for (const r of rows) {
    const type = s(r.issue_type, 20) || '기타';
    const isOpen = !s(r.resolved_at);
    // '이슈 없음'만 적힌 칸은 이슈로 세지 않음
    const none = /^[•\s]*이슈\s*없음\.?\s*$/.test(String(r.issue_note || ''));
    if (none) continue;
    byType[type] = (byType[type] || 0) + 1;
    if (isOpen) open++;
    if (r.is_urgent === true) urgent++;
    const k = `${s(r.factory)}|${s(r.line)}`;
    const cur = byLine.get(k) || { factory: s(r.factory), line: s(r.line), count: 0, open: 0, types: [] };
    cur.count++;
    if (isOpen) cur.open++;
    if (!cur.types.includes(type)) cur.types.push(type);
    byLine.set(k, cur);
  }
  const total = Object.values(byType).reduce((a, b) => a + b, 0);
  return { total, open, urgent, by_type: byType, by_line: [...byLine.values()] };
}

// 실시간 카운트 (/api/live-count)
export function live(json) {
  const lines = json && Array.isArray(json.lines) ? json.lines : [];
  return { lines: lines.slice(0, 40).map((l) => ({ line_id: s(l.line_id, 40), today: n(l.today), captured_at: s(l.captured_at, 40), estimate: l.estimate === true })) };
}

// CMS 인원 (/api/staff/board?days=14) → 날짜별, 취소 제외, 명단 이름 없음
const STAGE = { request: '요청', roster: '명단', confirm: '명단 확정', attendance: '출결' };
export function staff(board, dates) {
  const want = new Set(dates);
  const days = [];
  for (const r of Array.isArray(board) ? board : []) {
    if (!want.has(r.workDate) || r.cancel) continue;
    const g = r.rosterGender;
    const st = r.stage || {};
    const cell = st.activeCell && st.cells && st.cells[st.activeCell];
    let stage = '완료';
    if (st.turn === 'ours') stage = '뽀득 차례';
    else if (st.turn === 'theirs') stage = '협력사 차례';
    else if (st.turn === 'wait') stage = s(st.cells && st.cells.attendance && st.cells.attendance.label, 20) || '근무 전';
    days.push({
      date: r.workDate,
      factory: s(r.factory, 30),
      shift: s(r.shift, 10),
      contractor: s(r.contractorName, 40),
      required: n(r.requiredCount),
      roster: g ? n(g.m) + n(g.f) : null,
      stage,
      step: cell ? STAGE[st.activeCell] || '' : '',
      overtime: r.overtimeOnly === true,
    });
  }
  days.sort((a, b) => (a.date + a.factory + a.shift).localeCompare(b.date + b.factory + b.shift));
  return { days };
}

// BOS '생산 목표'(#floor) 화면에서 공장별·아이템별 오늘 생산 목표를 읽음.
// chrome.scripting 으로 페이지 안에서 실행되므로 바깥 변수를 쓰지 않습니다.
export function scrapeFloorPlan() {
  const num = (v) => { const t = String(v || '').replace(/[,\s개]/g, ''); return /^-?\d+$/.test(t) ? Number(t) : null; };
  const out = [];
  for (const panel of document.querySelectorAll('div.panel')) {
    const h = panel.querySelector(':scope > .fac-h');
    if (!h) continue;
    const m = h.textContent.replace(/\s+/g, ' ').trim().match(/^(\S+) 팩토리\s*([\d,]+)\s*개/);
    if (!m) continue;
    const f = { factory: m[1], plan: num(m[2]), items: [] };
    for (const t of panel.querySelectorAll('table.ftbl')) {
      let line = '';
      const rows = t.tBodies.length ? [...t.tBodies].flatMap((b) => [...b.rows]) : [...t.rows];
      for (const r of rows) {
        const c = [...r.cells].map((x) => x.textContent.replace(/\s+/g, ' ').trim());
        if (c.length >= 11 && c[0] !== '합계') {
          const plan = num(c[9]);
          if (plan == null) continue;
          f.items.push({ item: c[0].replace(/^▸\s*/, '').replace(/\s*블루존$/, '').trim(), line, plan });
        } else if (c.length < 11 && c[0] && c[0] !== '합계' && !/^아이템|배송량/.test(c[0])) {
          line = c[0].replace(/\s+[\d,]+(\s*주의)?$/, '').trim();
        }
      }
    }
    out.push(f);
  }
  const busy = /화면을 불러오고 있어요/.test(document.body ? document.body.innerText.slice(0, 300) : '');
  return { ready: out.length > 0 && !busy, factories: out };
}

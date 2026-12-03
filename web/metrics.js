// 왓슨 회사 숫자 (BOS 생산·CMS 인원) 가공 (2026-12-03) — 목록 화면(index.html)과 작전실(map.js)이 같이 씀
// - 데이터: supabase-data.js 가 web_owner.work_metrics 를 읽어 data.metrics 에 넣습니다.
//   undefined = 아직 연결 전(예시 숫자) · null = 읽기 실패 · { latest, planActual7, ... } = 읽음
//   (latest 가 비어 있으면 '수집기가 아직 보낸 적 없음' → 예시 숫자)
// - 이 파일은 숫자만 정리합니다(그리기 없음, 바깥으로 보내는 것 없음). node 시험에서 그대로 부를 수 있습니다.
(function () {
  'use strict';
  const KST = 9 * 3600000;
  const p2 = (n) => String(n).padStart(2, '0');
  const kstDate = (ms) => new Date(ms + KST).toISOString().slice(0, 10);
  const kstTime = (ms) => { const d = new Date(ms + KST); return `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`; };
  const addDays = (key, n) => { const d = new Date(`${key}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const n0 = (v) => num(v) || 0;
  const str = (v, max = 60) => (v == null ? '' : String(v)).replace(/\s+/g, ' ').trim().slice(0, max);
  const ms = (iso) => { const t = Date.parse(iso); return Number.isFinite(t) ? t : 0; };
  const rate = (actual, plan) => (num(plan) && plan > 0 ? Math.round((actual / plan) * 1000) / 10 : null);
  const md = (key) => { const [, m, d] = String(key).split('-'); return `${Number(m)}/${Number(d)}`; };
  const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const arr = (v) => (Array.isArray(v) ? v : []);

  // 보기에서 읽은 줄 → kind 별 최신 하나(오늘 이전 것 먼저) + bos_plan_actual 최근 7일 (순수 함수)
  function fromRows(rows, now = new Date()) {
    if (!Array.isArray(rows)) return rows === null ? null : undefined;
    const today = kstDate(now.getTime());
    const byKind = {};
    for (const r of rows) {
      if (!r || typeof r.kind !== 'string' || typeof r.metric_date !== 'string') continue;
      (byKind[r.kind] = byKind[r.kind] || []).push({ kind: r.kind, metric_date: r.metric_date, data: obj(r.data), as_of: r.as_of, updated_at: r.updated_at });
    }
    const latest = {};
    for (const [k, list] of Object.entries(byKind)) {
      list.sort((a, b) => (a.metric_date < b.metric_date ? 1 : a.metric_date > b.metric_date ? -1 : ms(b.as_of) - ms(a.as_of)));
      latest[k] = list.find((x) => x.metric_date <= today) || list[list.length - 1];
    }
    const from7 = addDays(today, -6);
    const planActual7 = (byKind.bos_plan_actual || []).filter((x) => x.metric_date >= from7 && x.metric_date <= today)
      .sort((a, b) => (a.metric_date < b.metric_date ? -1 : 1));
    const staffDays = (byKind.cms_staff || []).filter((x) => x.metric_date >= today && x.metric_date <= addDays(today, 1));
    return { today, latest, planActual7, staffRows: staffDays };
  }

  // 마지막 수신·로그인 상태
  const STALE_MIN = 60;
  function freshness(m, now = new Date()) {
    if (!m || !m.latest) return null;
    const st = m.latest.collector_status;
    let last = st ? Math.max(ms(st.as_of), ms(st.data && st.data.at)) : 0;
    if (!last) for (const r of Object.values(m.latest)) last = Math.max(last, ms(r.as_of));
    if (!last) return null;
    const sd = obj(st && st.data);
    const login = ['bos', 'cms'].filter((k) => sd[k] === 'login').map((k) => k.toUpperCase());
    const error = ['bos', 'cms'].filter((k) => sd[k] === 'error').map((k) => k.toUpperCase());
    const ageMin = Math.max(0, Math.round((now.getTime() - last) / 60000));
    const sameDay = kstDate(last) === kstDate(now.getTime());
    return {
      at: sameDay ? kstTime(last) : `${md(kstDate(last))} ${kstTime(last)}`,
      ageMin, stale: ageMin > STALE_MIN, login, error, version: str(sd.version, 20) || null,
    };
  }
  const has = (m, kind) => !!(m && m.latest && m.latest[kind]);

  // 생산 현황: 공장별 계획·실적·달성률, 아이템별, 최근 7일 실적, 쿼터별
  function production(m) {
    if (!has(m, 'bos_plan_actual') && !has(m, 'bos_quarters')) return null;
    const pa = m.latest.bos_plan_actual;
    const d = obj(pa && pa.data);
    const facs = arr(d.factories).map(obj);
    const factories = facs.map((f) => {
      const actual = n0(f.actual); const plan = num(f.plan);
      return { name: str(f.factory, 30) || '공장', plan, actual, rate: rate(actual, plan) };
    });
    const items = facs.flatMap((f) => arr(f.items).map(obj).map((it) => {
      const actual = n0(it.actual); const plan = num(it.plan);
      return { factory: str(f.factory, 30), line: str(it.line), item: str(it.item) || '(이름 없음)', plan, actual, rate: rate(actual, plan) };
    }));
    const t = obj(d.totals);
    const totalActual = num(t.actual) ?? factories.reduce((a, f) => a + f.actual, 0);
    const totalPlan = num(t.plan) ?? (factories.some((f) => f.plan != null) ? factories.reduce((a, f) => a + (f.plan || 0), 0) : null);
    const days = arr(m.planActual7).map((r) => {
      const dt = obj(r.data); const tt = obj(dt.totals);
      return { date: r.metric_date, label: md(r.metric_date), value: num(tt.actual) ?? arr(dt.factories).map(obj).reduce((a, f) => a + n0(f.actual), 0), plan: num(tt.plan) };
    });
    // 쿼터: 쿼터 이름(1쿼터, 2쿼터 …) 순서로 합계, 표에는 공장·주야간까지
    const qrows = arr(obj(m.latest.bos_quarters && m.latest.bos_quarters.data).rows).map(obj)
      .map((r) => ({ factory: str(r.factory, 30), q: str(r.q, 20) || '-', shift: str(r.shift, 10), qty: n0(r.qty) }));
    const qsum = new Map();
    for (const r of qrows) qsum.set(r.q, (qsum.get(r.q) || 0) + r.qty);
    const qn = (q) => { const x = String(q).match(/\d+/); return x ? Number(x[0]) : 999; };
    const quarters = [...qsum].map(([label, value]) => ({ label, value })).sort((a, b) => qn(a.label) - qn(b.label) || a.label.localeCompare(b.label));
    return {
      date: pa ? pa.metric_date : m.latest.bos_quarters.metric_date,
      hasPlanActual: !!pa,
      planMissing: !!pa && totalPlan == null,
      total: { plan: totalPlan, actual: totalActual, rate: rate(totalActual, totalPlan) },
      factories, items, days, quarters, quarterRows: qrows,
    };
  }

  // 설비·이슈: 오늘 이슈 수(유형별), 라인별
  function issues(m) {
    if (!has(m, 'bos_issues')) return null;
    const r = m.latest.bos_issues; const d = obj(r.data);
    const byType = Object.entries(obj(d.by_type)).map(([label, v]) => ({ label: str(label, 20) || '기타', value: n0(v) })).filter((x) => x.value > 0)
      .sort((a, b) => b.value - a.value);
    const byLine = arr(d.by_line).map(obj).map((x) => ({
      factory: str(x.factory, 30), line: str(x.line) || '(라인 없음)', count: n0(x.count), open: n0(x.open),
      types: arr(x.types).map((t) => str(t, 20)).filter(Boolean).slice(0, 8),
    })).sort((a, b) => b.open - a.open || b.count - a.count);
    const total = num(d.total) ?? byType.reduce((a, b) => a + b.value, 0);
    return { date: r.metric_date, total, open: n0(d.open), urgent: n0(d.urgent), byType, byLine };
  }

  // 인원: 오늘·내일, 공장/주야간별 요청·명단·단계
  function staff(m, now = new Date()) {
    if (!m || !m.latest) return null;
    const today = kstDate(now.getTime()); const tomorrow = addDays(today, 1);
    const rows = arr(m.staffRows).length ? m.staffRows : (m.latest.cms_staff ? [m.latest.cms_staff] : []);
    if (!rows.length) return null;
    // 같은 날짜가 여러 묶음에 있으면 가장 새 묶음(as_of 늦은 것)만 씀
    const owner = new Map(); const all = [];
    for (const r of [...rows].sort((a, b) => ms(b.as_of) - ms(a.as_of))) {
      for (const x of arr(obj(r.data).days).map(obj)) {
        const date = str(x.date, 10) || r.metric_date;
        if (date !== today && date !== tomorrow) continue;
        if (owner.has(date) && owner.get(date) !== r) continue;
        owner.set(date, r);
        const required = num(x.required); const roster = num(x.roster);
        all.push({ date, factory: str(x.factory, 30) || '공장', shift: str(x.shift, 10), time: str(x.time, 20), contractor: str(x.contractor, 40),
          required, roster, stage: str(x.stage, 20) || '-', step: str(x.step, 20), overtime: x.overtime === true,
          short: required != null && roster != null && roster < required });
      }
    }
    const order = (s) => (s === '주간' ? 0 : s === '야간' ? 1 : 2);
    const day = (date, label) => {
      const list = all.filter((x) => x.date === date).sort((a, b) => a.factory.localeCompare(b.factory) || order(a.shift) - order(b.shift) || a.contractor.localeCompare(b.contractor));
      const sum = (k) => list.reduce((a, x) => a + (x[k] || 0), 0);
      return { date, label, rows: list, required: sum('required'), roster: list.some((x) => x.roster != null) ? sum('roster') : null, short: list.filter((x) => x.short).length };
    };
    return { days: [day(today, '오늘'), day(tomorrow, '내일')] };
  }

  // 연결 현황 한 줄
  function connection(m, now = new Date()) {
    if (m === null) return { state: '읽기 실패', note: '숫자를 읽지 못했습니다' };
    const f = freshness(m, now);
    if (!f) return { state: '준비 중', note: '열쇠(COLLECT_PUSH_TOKEN)를 넣고 회사 PC 크롬에 수집기를 켜면 연결됩니다' };
    if (f.login.length) return { state: '다시 로그인 필요', note: `${f.login.join('·')} 다시 로그인 필요 · 마지막 수신 ${f.at}` };
    if (f.stale) return { state: '멈춤', note: `수집기 멈춤(PC 꺼짐?) · 마지막 수신 ${f.at}` };
    if (f.error.length) return { state: '일부 오류', note: `${f.error.join('·')} 읽기 오류 · 마지막 수신 ${f.at}` };
    return { state: '연결됨', note: `마지막 수신 ${f.at}` };
  }

  globalThis.WatsonMetrics = { fromRows, freshness, production, issues, staff, connection, STALE_MIN };
})();

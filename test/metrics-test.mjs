// 회사 숫자(BOS·CMS) 가공 시험 — web/metrics.js 와 web/supabase-data.js 의 읽기. 실행: node test/metrics-test.mjs
import assert from 'node:assert/strict';
import '../web/metrics.js';
import '../web/supabase-data.js';

const M = globalThis.WatsonMetrics;
let pass = 0; const ok = async (name, fn) => { await fn(); pass++; console.log('  통과', name); };
const NOW = new Date('2026-12-03T03:00:00.000Z'); // 한국 12/3 12:00
const at = (min) => new Date(NOW.getTime() - min * 60000).toISOString();
const pa = (date, actual, plan) => ({ kind: 'bos_plan_actual', metric_date: date, as_of: at(5), updated_at: at(5), data: {
  factories: [{ factory: '클린허브', plan, actual: actual - 100, items: [{ line: '스텐 식판 라인', item: '스텐 식판', plan: plan == null ? null : 600, actual: 300 }] },
    { factory: '광명', plan: null, actual: 100, items: [{ line: '', item: '컵', plan: null, actual: 100 }] }],
  totals: { plan, actual } } });
const ROWS = [
  { kind: 'collector_status', metric_date: '2026-12-03', as_of: at(5), data: { version: '1.0.0', at: at(5), bos: 'ok', cms: 'ok' } },
  pa('2026-12-03', 1000, 1200), pa('2026-12-02', 900, 1000), pa('2026-11-30', 800, null), pa('2026-11-20', 1, 1),
  { kind: 'bos_quarters', metric_date: '2026-12-03', as_of: at(5), data: { rows: [
    { factory: '클린허브', q: '2쿼터', shift: '주간', qty: 50 }, { factory: '클린허브', q: '1쿼터', shift: '주간', qty: 70 }, { factory: '광명', q: '1쿼터', shift: '야간', qty: 30 }] } },
  { kind: 'bos_issues', metric_date: '2026-12-03', as_of: at(5), data: { total: 5, open: 2, urgent: 1, by_type: { 설비: 3, 원자재: 2, 인원: 0 },
    by_line: [{ factory: '광명', line: 'A', count: 1, open: 0, types: ['설비'] }, { factory: '광명', line: 'B', count: 4, open: 2, types: ['설비', '원자재'] }] } },
  { kind: 'cms_staff', metric_date: '2026-12-03', as_of: at(5), data: { days: [
    { date: '2026-12-03', factory: '광명', shift: '야간', contractor: 'B사', required: 10, roster: 8, stage: '협력사 차례' },
    { date: '2026-12-03', factory: '광명', shift: '주간', contractor: 'A사', required: 12, roster: 12, stage: '완료' }] } },
  { kind: 'cms_staff', metric_date: '2026-12-04', as_of: at(5), data: { days: [{ date: '2026-12-04', factory: '화성', shift: '주간', contractor: 'A사', required: 5, roster: null, stage: '뽀득 차례' }] } },
  { kind: 'cms_staff', metric_date: '2026-12-02', as_of: at(1500), data: { days: [{ date: '2026-12-02', factory: '옛날', shift: '주간', required: 1, roster: 1 }] } },
];

await ok('fromRows: 종류별 최신(오늘 이전 먼저) + 생산 7일, 없음/실패 구분', () => {
  const m = M.fromRows(ROWS, NOW);
  assert.equal(m.today, '2026-12-03');
  assert.equal(m.latest.bos_plan_actual.metric_date, '2026-12-03');
  assert.equal(m.latest.cms_staff.metric_date, '2026-12-03', '내일 것보다 오늘 것');
  assert.deepEqual(m.planActual7.map((r) => r.metric_date), ['2026-11-30', '2026-12-02', '2026-12-03'], '7일 밖(11/20)은 뺌, 날짜순');
  assert.equal(m.staffRows.length, 2);
  assert.equal(M.fromRows(null, NOW), null);
  assert.equal(M.fromRows(undefined, NOW), undefined);
  assert.deepEqual(M.fromRows([], NOW).latest, {});
});

await ok('production: 합계·공장·아이템·7일·쿼터(쿼터 순서)', () => {
  const P = M.production(M.fromRows(ROWS, NOW));
  assert.deepEqual(P.total, { plan: 1200, actual: 1000, rate: 83.3 });
  assert.equal(P.factories.length, 2); assert.equal(P.factories[1].rate, null, '계획 없으면 달성률 없음');
  assert.equal(P.items[0].rate, 50);
  assert.deepEqual(P.days.map((x) => [x.label, x.value]), [['11/30', 800], ['12/2', 900], ['12/3', 1000]]);
  assert.deepEqual(P.quarters, [{ label: '1쿼터', value: 100 }, { label: '2쿼터', value: 50 }]);
  assert.equal(P.quarterRows.length, 3);
  assert.equal(M.production(M.fromRows([], NOW)), null);
});

await ok('issues: 유형별(0건 뺌, 많은 순), 라인별(미해결 많은 순)', () => {
  const I = M.issues(M.fromRows(ROWS, NOW));
  assert.equal(I.total, 5); assert.equal(I.open, 2); assert.equal(I.urgent, 1);
  assert.deepEqual(I.byType, [{ label: '설비', value: 3 }, { label: '원자재', value: 2 }]);
  assert.equal(I.byLine[0].line, 'B');
});

await ok('staff: 오늘·내일만, 주간 먼저, 모자람 표시, 명단 없음은 null', () => {
  const S = M.staff(M.fromRows(ROWS, NOW), NOW);
  assert.deepEqual(S.days.map((g) => [g.label, g.rows.length, g.required, g.roster, g.short]), [['오늘', 2, 22, 20, 1], ['내일', 1, 5, null, 0]]);
  assert.equal(S.days[0].rows[0].shift, '주간');
  assert.equal(S.days[0].rows[1].short, true);
  assert.ok(!JSON.stringify(S).includes('옛날'));
});

await ok('freshness·connection: 시각, 60분 넘으면 멈춤, 로그인 필요, 읽기 실패', () => {
  const m = M.fromRows(ROWS, NOW);
  const f = M.freshness(m, NOW);
  assert.equal(f.at, '11:55'); assert.equal(f.stale, false); assert.deepEqual(f.login, []);
  assert.equal(M.connection(m, NOW).state, '연결됨');
  const later = new Date(NOW.getTime() + 61 * 60000);
  assert.equal(M.freshness(m, later).stale, true);
  assert.equal(M.connection(m, later).state, '멈춤');
  assert.match(M.connection(m, later).note, /수집기 멈춤\(PC 꺼짐\?\)/);
  const rows2 = ROWS.map((r) => (r.kind === 'collector_status' ? { ...r, data: { ...r.data, bos: 'login' } } : r));
  const c2 = M.connection(M.fromRows(rows2, NOW), NOW);
  assert.equal(c2.state, '다시 로그인 필요'); assert.match(c2.note, /BOS 다시 로그인 필요/);
  assert.equal(M.connection(null, NOW).state, '읽기 실패');
  assert.equal(M.connection(undefined, NOW).state, '준비 중');
  assert.equal(M.connection(M.fromRows([], NOW), NOW).state, '준비 중');
});

await ok('이상한 데이터에도 죽지 않음', () => {
  const bad = [{ kind: 'bos_plan_actual', metric_date: '2026-12-03', as_of: 'x', data: { factories: [null, { items: [null] }], totals: 3 } },
    { kind: 'bos_quarters', metric_date: '2026-12-03', data: { rows: [null] } },
    { kind: 'bos_issues', metric_date: '2026-12-02', data: { by_line: [null] } },
    { kind: 'bos_issues', metric_date: '2026-12-03', data: null }, { kind: 'cms_staff', metric_date: '2026-12-03', data: { days: [null, 3] } }, null, { kind: 1 }];
  const m = M.fromRows(bad, NOW);
  const P = M.production(m); assert.equal(P.total.actual, 0); assert.equal(P.total.plan, null);
  assert.equal(M.issues(m).total, 0);
  assert.ok(M.staff(m, NOW));
  assert.equal(M.freshness(m, NOW), null);
});

await ok('supabase-data: work_metrics 를 주인 보기에서 읽어 data.metrics 로 (실패하면 null)', async () => {
  const cfg = { supabaseUrl: 'https://p.supabase.co', publishableKey: 'sb_publishable_x' };
  const calls = [];
  const mk = (fail) => async (url, init) => {
    calls.push({ url, init });
    const name = new URL(url).pathname.split('/').pop();
    if (name === 'open_state') return new Response(JSON.stringify([{ is_open: true }]), { status: 200 });
    if (name === 'public') return new Response('{}', { status: 200 });
    if (name === 'work_metrics') return fail ? new Response('no', { status: 500 }) : new Response(JSON.stringify(ROWS), { status: 200 });
    return new Response('[]', { status: 200 });
  };
  globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  const d = await globalThis.WatsonSupabase.loadOwner(cfg, mk(false));
  const c = calls.find((x) => x.url.includes('/work_metrics?'));
  assert.ok(c, 'work_metrics 읽음'); assert.equal(c.init.headers['Accept-Profile'], 'web_owner');
  assert.match(c.url, /metric_date=gte\.\d{4}-\d{2}-\d{2}/);
  assert.ok(d.metrics && d.metrics.latest.bos_plan_actual);
  const d2 = await globalThis.WatsonSupabase.loadOwner(cfg, mk(true));
  assert.equal(d2.metrics, null);
});

console.log(`회사 숫자 화면 시험 ${pass}개 통과`);

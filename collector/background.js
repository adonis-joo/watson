// 왓슨 수집기 — 15분마다 로그인된 BOS·CMS에서 요약 숫자를 읽어 왓슨(collect-in)으로 보냅니다.
// 읽기만 합니다. 회사 사이트에 아무것도 쓰거나 바꾸지 않습니다.
import { VERSION, kstDate, prodDate, addDay, planActual, quarters, issues, live, staff, scrapeFloorPlan, planFor, rollPlan, FIRST_DATE } from './lib.js';

const BOS = 'https://bos.bbodek.com';
const CMS = 'https://cms.bbodek.com';
const COLLECT_URL = 'https://zyoznyebczkdhycdqsgr.supabase.co/functions/v1/collect-in';
const EVERY_MIN = 15;      // 숫자 보내기
const PLAN_EVERY_MIN = 60; // BOS 계획 화면 읽기(작은 창을 잠깐 열었다 닫음)

chrome.runtime.onInstalled.addListener(setup);
chrome.runtime.onStartup.addListener(setup);
function setup() {
  chrome.alarms.create('collect', { periodInMinutes: EVERY_MIN, delayInMinutes: 1 });
  chrome.alarms.create('plan', { periodInMinutes: PLAN_EVERY_MIN, delayInMinutes: 0.5 });
}
chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === 'collect') runCollect('예약').catch(() => {});
  if (a.name === 'plan') runPlan().then(() => runCollect('계획 갱신')).catch(() => {});
});
chrome.runtime.onMessage.addListener((msg, _s, reply) => {
  if (msg && msg.type === 'collect-now') {
    runPlan().catch(() => {}).then(() => runCollect('지금 보내기')).then(reply, (e) => reply({ ok: false, error: String(e && e.message || e) }));
    return true;
  }
  return false;
});

// 로그인 풀림이면 'login' (회사 로그인 화면으로 돌려보냄)
async function getJson(url) {
  const r = await fetch(url, { credentials: 'include', redirect: 'manual', cache: 'no-store' });
  if (r.type === 'opaqueredirect' || r.status === 401 || r.status === 403) throw Object.assign(new Error('login'), { login: true });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const ct = r.headers.get('content-type') || '';
  if (!ct.includes('json')) throw Object.assign(new Error('login'), { login: true }); // 로그인 화면(html)이 온 경우
  return r.json();
}
const stateOf = (e) => (e && e.login ? 'login' : 'error');

async function runCollect(why) {
  const { token } = await chrome.storage.local.get('token');
  const now = new Date();
  const asOf = now.toISOString();
  const lc = await getJson(`${BOS}/api/live-count`).catch(() => null);
  const today = prodDate(lc, now), tomorrow = addDay(today, 1); // BOS 생산일 기준
  const yesterday = addDay(today, -1); // 전날 마감 숫자를 다시 받아 덮음(날짜가 바뀐 뒤 늦게 들어온 실적 반영)
  const items = [];
  const status = { version: VERSION, at: asOf, bos: 'ok', cms: 'ok', note: why };

  // --- BOS ---
  try {
    const [st, qt, is] = await Promise.all([
      getJson(`${BOS}/api/production-status?date=${today}`),
      getJson(`${BOS}/api/production-quarters?date=${today}`),
      getJson(`${BOS}/api/production-issue?date=${today}`),
    ]);
    const { plan, planPrev } = await chrome.storage.local.get(['plan', 'planPrev']);
    const pToday = planFor(today, plan, planPrev);
    items.push({ kind: 'bos_plan_actual', metric_date: today, as_of: asOf, data: { ...planActual(pToday ? pToday.factories : [], st), plan_read_at: pToday ? pToday.at : null } });
    items.push({ kind: 'bos_quarters', metric_date: today, as_of: asOf, data: quarters(qt, today) });
    items.push({ kind: 'bos_issues', metric_date: today, as_of: asOf, data: issues(is) });
    if (lc) items.push({ kind: 'bos_live', metric_date: today, as_of: asOf, data: live(lc) });

    // 전날: 실적·쿼터·이슈를 다시 받음. 계획은 저장해 둔 전날 계획이 있을 때만(없으면 계획을 비워 덮지 않도록 보내지 않음)
    if (yesterday >= FIRST_DATE) try {
      const [yst, yqt, yis] = await Promise.all([
        getJson(`${BOS}/api/production-status?date=${yesterday}`),
        getJson(`${BOS}/api/production-quarters?date=${yesterday}`),
        getJson(`${BOS}/api/production-issue?date=${yesterday}`),
      ]);
      const pY = planFor(yesterday, plan, planPrev);
      if (pY) items.push({ kind: 'bos_plan_actual', metric_date: yesterday, as_of: asOf, data: { ...planActual(pY.factories, yst), plan_read_at: pY.at } });
      items.push({ kind: 'bos_quarters', metric_date: yesterday, as_of: asOf, data: quarters(yqt, yesterday) });
      items.push({ kind: 'bos_issues', metric_date: yesterday, as_of: asOf, data: issues(yis) });
    } catch { status.note = `${why} (전날 다시 받기 실패)`; }
  } catch (e) { status.bos = stateOf(e); }

  // --- CMS ---
  try {
    const board = await getJson(`${CMS}/api/staff/board?days=14`);
    const all = staff(board, [today, tomorrow]);
    items.push({ kind: 'cms_staff', metric_date: today, as_of: asOf, data: { days: all.days.filter((d) => d.date === today) } });
    items.push({ kind: 'cms_staff', metric_date: tomorrow, as_of: asOf, data: { days: all.days.filter((d) => d.date === tomorrow) } });
  } catch (e) { status.cms = stateOf(e); }

  items.push({ kind: 'collector_status', metric_date: today, as_of: asOf, data: status });

  let sent = { ok: false, error: '열쇠가 없습니다(수집기 창에서 넣어 주세요)' };
  if (token) {
    try {
      const r = await fetch(COLLECT_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-watson-collect': token },
        body: JSON.stringify({ version: VERSION, items }),
      });
      const body = await r.json().catch(() => ({}));
      sent = r.ok ? { ok: true, saved: body.saved, skipped: body.skipped } : { ok: false, error: `왓슨 응답 ${r.status} ${body.error || ''}`.trim() };
    } catch (e) { sent = { ok: false, error: `왓슨에 못 보냄: ${String(e.message || e).slice(0, 80)}` }; }
  }
  const last = { at: asOf, bos: status.bos, cms: status.cms, items: items.length, ...sent };
  await chrome.storage.local.set({ last });
  badge(last);
  return last;
}

function badge(last) {
  const bad = !last.ok || last.bos !== 'ok' || last.cms !== 'ok';
  chrome.action.setBadgeText({ text: bad ? '!' : '' });
  chrome.action.setBadgeBackgroundColor({ color: '#B3261E' });
}

// BOS '생산 목표' 화면을 작은 최소화 창으로 열어 계획 숫자를 읽고 바로 닫음
let planBusy = false;
async function runPlan() {
  if (planBusy) return;
  planBusy = true;
  let win;
  try {
    win = await chrome.windows.create({ url: `${BOS}/#floor`, state: 'minimized', focused: false });
    const tabId = win.tabs[0].id;
    const until = Date.now() + 60_000;
    let got = null;
    while (Date.now() < until) {
      await new Promise((r) => setTimeout(r, 3000));
      const tab = await chrome.tabs.get(tabId).catch(() => null);
      if (!tab) break;
      if (tab.url && !tab.url.startsWith(BOS)) { got = { login: true }; break; } // 로그인 화면으로 감
      try {
        const [res] = await chrome.scripting.executeScript({ target: { tabId }, func: scrapeFloorPlan });
        if (res && res.result && res.result.ready) { got = res.result; break; }
      } catch { /* 아직 읽는 중 */ }
    }
    const lc = await getJson(`${BOS}/api/live-count`).catch(() => null);
    if (got && got.factories) {
      const { plan, planPrev } = await chrome.storage.local.get(['plan', 'planPrev']);
      await chrome.storage.local.set(rollPlan(plan, planPrev, { date: prodDate(lc), at: new Date().toISOString(), factories: got.factories }));
    }
  } finally {
    if (win) chrome.windows.remove(win.id).catch(() => {});
    planBusy = false;
  }
}

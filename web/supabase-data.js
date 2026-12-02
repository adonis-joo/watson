// 왓슨 개인 페이지 ↔ Supabase 연결 파일 (작은 연결 파일, 외부 라이브러리 없음)
// - data.json 대신 Supabase 공개 보기(web_public)를 공개 키(publishable/anon)로 읽어 data.json 과 같은 모양으로 돌려줍니다.
// - 공개 보기에는 public 항목만 있습니다. 잠금·비공개·회의·돈·지운 것 메모는 여기로 오지 않습니다.
// - 설정은 web/config.js 의 window.WATSON_CONFIG = { supabaseUrl, publishableKey } (공개돼도 되는 값만)
// - 웹 푸시 켜기(enablePush)와 버튼 응답(ack)도 여기 있습니다. 주인 열쇠는 저장하지 않고 한 번만 씁니다.
(function () {
  'use strict';
  const KST = 9 * 3600000;
  const pad = (n) => String(n).padStart(2, '0');
  const kst = (iso) => {
    const d = new Date(new Date(iso).getTime() + KST);
    return { date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` };
  };
  const dayStart = (dateKey, plus = 0) => {
    const d = new Date(`${dateKey}T00:00:00+09:00`);
    d.setUTCDate(d.getUTCDate() + plus);
    return d.toISOString();
  };
  const AREA = { work: '업무', life: '생활', school: '공부' };
  const scopeOf = (area) => (area === 'work' ? 'company' : 'personal');

  function headers(key) {
    const h = { apikey: key, 'Accept-Profile': 'web_public' };
    if (!String(key).startsWith('sb_')) h.Authorization = `Bearer ${key}`; // 옛 형식 anon 키(JWT)
    return h;
  }

  async function view(cfg, fetchImpl, name, query) {
    const url = `${cfg.supabaseUrl.replace(/\/$/, '')}/rest/v1/${name}?${query}`;
    const r = await fetchImpl(url, { headers: headers(cfg.publishableKey), cache: 'no-store' });
    if (!r.ok) throw new Error(`${name} 읽기 실패 ${r.status}`);
    return r.json();
  }

  // data.json 모양으로 바꾸기 (순수 함수 — 시험하기 쉽게)
  function toPageData(v, status, now) {
    const today = kst(now.toISOString()).date;
    const tomorrow = kst(dayStart(today, 1)).date;
    const people = v.people.map((p) => ({ name: p.display_name, group: '', scope: 'personal' }));
    const ideaIds = new Set(v.ideas.map((i) => i.id));
    const label = new Map(v.items.map((i) => [i.id, i.label]));
    const linkEnds = new Set(v.links.flatMap((l) => [l.from_id, l.to_id]));
    const nodes = [
      ...v.ideas.map((i) => ({ id: i.id, label: i.title, scope: scopeOf(i.area) })),
      ...[...linkEnds].filter((id) => !ideaIds.has(id) && label.has(id)).map((id) => ({ id, label: label.get(id), scope: 'personal' })),
    ];
    return {
      meta: { version: 'supabase', example: false, source: 'Supabase 공개 보기(web_public)', builtAt: now.toISOString() },
      today: {
        date: today,
        // 요약 문장은 비공개(알림 기록)라 공개 페이지에는 없습니다. 시각만 보여 줌.
        morning: { at: '07:30', lines: [] },
        noon: { at: '12:00', lines: [] },
        evening: { at: '22:00', lines: [] },
        alerts: [],
        alertLimit: status?.instantToday?.limit || 3,
        alertSent: status?.instantToday?.sent ?? null,
      },
      tasks: v.tasks.filter((t) => t.status !== 'done' && t.status !== 'dropped').map((t) => ({
        id: t.id, title: t.title, source: '왓슨', due: t.due_at ? kst(t.due_at).date : null, scope: scopeOf(t.area),
      })),
      schedule: v.events.map((e) => ({
        day: kst(e.starts_at).date === today ? 'today' : kst(e.starts_at).date === tomorrow ? 'tomorrow' : 'later',
        start: e.all_day ? '종일' : kst(e.starts_at).time, end: e.ends_at && !e.all_day ? kst(e.ends_at).time : '',
        title: e.title, scope: scopeOf(e.area),
      })).filter((e) => e.day !== 'later'),
      memos: v.memos.map((m) => ({ category: AREA[m.area] || '기타', date: kst(m.created_at).date, text: m.body ? `${m.title} — ${m.body}` : m.title, source: m.memo_kind, scope: scopeOf(m.area) })),
      meetings: [], // 회의 요약은 공개 불가(저장소 규칙)
      study: {
        goals: v.study.filter((s) => s.kind !== 'book').map((s) => ({ title: s.title, kind: s.kind, target: s.due_at ? kst(s.due_at).date : '-', progress: s.progress_pct ?? 0, note: s.status })),
        log: [],
        books: v.study.filter((s) => s.kind === 'book').map((s) => ({ title: s.title, status: s.status === 'done' ? '다 읽음' : '읽는 중', note: s.finished_at ? kst(s.finished_at).date : '' })),
      },
      people,
      money: [], // 돈은 공개 불가
      ideas: { nodes, edges: v.links.map((l) => [l.from_id, l.to_id]) },
      deleted: [], // 지운 것 메모는 비공개
      lock: null, // 잠긴 문구는 공개 보기에 없음 (주인 화면은 다음 판)
    };
  }

  async function load(cfg = globalThis.WATSON_CONFIG, fetchImpl = globalThis.fetch.bind(globalThis), now = new Date()) {
    if (!cfg || !cfg.supabaseUrl || !cfg.publishableKey) throw new Error('WATSON_CONFIG 가 없습니다 (web/config.js)');
    const today = kst(now.toISOString()).date;
    const [tasks, events, memos, people, study, ideas, items, links] = await Promise.all([
      view(cfg, fetchImpl, 'tasks', 'select=id,area,title,status,due_at&order=due_at.asc.nullslast&limit=200'),
      view(cfg, fetchImpl, 'events', `select=id,area,title,starts_at,ends_at,all_day,status&starts_at=gte.${encodeURIComponent(dayStart(today))}&starts_at=lt.${encodeURIComponent(dayStart(today, 2))}&order=starts_at.asc`),
      view(cfg, fetchImpl, 'memos', 'select=id,area,title,body,memo_kind,created_at&order=created_at.desc&limit=50'),
      view(cfg, fetchImpl, 'people', 'select=id,display_name&order=display_name.asc&limit=100'),
      view(cfg, fetchImpl, 'study', 'select=id,area,kind,title,status,progress_pct,due_at,finished_at&limit=100'),
      view(cfg, fetchImpl, 'ideas', 'select=id,area,title&limit=100'),
      view(cfg, fetchImpl, 'items', 'select=item_table,id,label&limit=500'),
      view(cfg, fetchImpl, 'links', 'select=from_id,to_id,relation&limit=300'),
    ]);
    let status = null;
    try {
      const r = await fetchImpl(`${cfg.supabaseUrl.replace(/\/$/, '')}/functions/v1/public`, { cache: 'no-store' });
      if (r.ok) status = await r.json();
    } catch { /* 상태는 없어도 그림 */ }
    return toPageData({ tasks, events, memos, people, study, ideas, items, links }, status, now);
  }

  // ---------- 웹 푸시 켜기 (아이폰: 홈 화면에 추가한 뒤에만 됨) ----------
  const SW_CACHE = 'watson-sw';
  const SW_KEY = './__watson_device';
  const fnBase = (cfg) => `${cfg.supabaseUrl.replace(/\/$/, '')}/functions/v1`;
  const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

  async function enablePush(ownerToken, cfg = globalThis.WATSON_CONFIG) {
    const reg = await navigator.serviceWorker.register('./sw.js');
    if ((await Notification.requestPermission()) !== 'granted') throw new Error('알림 허용이 필요합니다');
    const st = await (await fetch(`${fnBase(cfg)}/public`, { cache: 'no-store' })).json();
    if (!st.push || !st.push.vapidPublicKey) throw new Error('서버에 웹 푸시 열쇠가 아직 없습니다');
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(st.push.vapidPublicKey) });
    const r = await fetch(`${fnBase(cfg)}/subscribe`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-watson-owner': ownerToken }, body: JSON.stringify(sub.toJSON()),
    });
    if (!r.ok) throw new Error(`구독 저장 실패 ${r.status}`);
    const { deviceId } = await r.json();
    // 서비스 워커가 알림 내용을 가져갈 때 쓸 기기번호만 저장 (주인 열쇠는 저장하지 않음)
    const cache = await caches.open(SW_CACHE);
    await cache.put(SW_KEY, new Response(JSON.stringify({ functionsUrl: fnBase(cfg), deviceId })));
    return deviceId;
  }

  async function ack(body, cfg = globalThis.WATSON_CONFIG) {
    const d = await (await (await caches.open(SW_CACHE)).match(SW_KEY))?.json();
    if (!d) throw new Error('이 기기는 알림을 켜지 않았습니다');
    const r = await fetch(`${fnBase(cfg)}/ack`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-watson-device': d.deviceId }, body: JSON.stringify(body),
    });
    return r.json();
  }

  globalThis.WatsonSupabase = { load, toPageData, enablePush, ack };
})();

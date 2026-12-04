// 왓슨 개인 페이지 ↔ Supabase 연결 파일 (작은 연결 파일, 외부 라이브러리 없음)
// - data.json 대신 Supabase 공개 보기(web_public)를 공개 키(publishable/anon)로 읽어 data.json 과 같은 모양으로 돌려줍니다.
// - 주인 화면(loadOwner): 비밀번호만 입력 → Supabase 로그인 → web_owner 보기(로그인한 주인만)를 읽습니다.
//   슬랙·노션(web_owner.slack / web_owner.notion)도 여기서 읽어 data.slack / data.notion 에 넣습니다 (그리기는 feeds.js).
//   회사 숫자(web_owner.work_metrics, BOS·CMS)는 data.metrics 에 넣습니다 (가공은 metrics.js).
//   Claude 팀원 상태(web_owner.team_status)는 data.team 에 넣습니다 (그림은 team.js, 2026-12-04).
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
  const addDaysKey = (key, n) => { const d = new Date(`${key}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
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

  // ---------- 주인 화면: 비밀번호만 입력하는 로그인 ----------
  // - 아이디는 고정(config.js 의 ownerEmail, 기본 owner@watson.local)이라 화면에는 비밀번호 칸만 있습니다.
  // - Supabase 로그인(Auth)으로 로그인 표를 받아 web_owner 보기를 읽습니다. 로그인 전에는 어떤 기록도 읽지 않습니다.
  // - 로그인 표는 이 탭에만(sessionStorage) 둡니다. 탭을 닫으면 다시 비밀번호를 칩니다. 비밀번호 자체는 저장하지 않습니다.
  const SESSION_KEY = 'watson_owner_session';
  const ownerEmail = (cfg) => cfg.ownerEmail || 'owner@watson.local';
  const authBase = (cfg) => `${cfg.supabaseUrl.replace(/\/$/, '')}/auth/v1`;

  function readSession() {
    try { return JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null'); } catch { return null; }
  }
  function saveSession(s) {
    try { sessionStorage.setItem(SESSION_KEY, JSON.stringify({ access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at })); } catch { /* 저장 못 해도 이번 화면은 됨 */ }
  }
  function clearSession() { try { sessionStorage.removeItem(SESSION_KEY); } catch { /* 없음 */ } }

  async function authToken(cfg, fetchImpl, grant, body) {
    const r = await fetchImpl(`${authBase(cfg)}/token?grant_type=${grant}`, {
      method: 'POST', cache: 'no-store',
      headers: { apikey: cfg.publishableKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error_description || j.msg || j.error || `HTTP ${r.status}`); e.status = r.status; throw e; }
    if (!j.expires_at) j.expires_at = Math.floor(Date.now() / 1000) + (j.expires_in || 3600);
    return j;
  }

  async function login(password, cfg = globalThis.WATSON_CONFIG, fetchImpl = globalThis.fetch.bind(globalThis)) {
    const s = await authToken(cfg, fetchImpl, 'password', { email: ownerEmail(cfg), password });
    saveSession(s);
    return s;
  }

  // 쓸 수 있는 로그인 표 (곧 끝나면 새로 받음). 없으면 null
  async function validSession(cfg, fetchImpl) {
    const s = readSession();
    if (!s || !s.access_token) return null;
    if (s.expires_at - 60 > Date.now() / 1000) return s;
    try { const n = await authToken(cfg, fetchImpl, 'refresh_token', { refresh_token: s.refresh_token }); saveSession(n); return n; }
    catch { clearSession(); return null; }
  }

  async function ownerView(cfg, fetchImpl, token, name, query) {
    const url = `${cfg.supabaseUrl.replace(/\/$/, '')}/rest/v1/${name}?${query}`;
    const r = await fetchImpl(url, { cache: 'no-store', headers: { apikey: cfg.publishableKey, Authorization: `Bearer ${token}`, 'Accept-Profile': 'web_owner' } });
    if (r.status === 401 || r.status === 403) { const e = new Error('로그인이 끝났습니다'); e.status = 401; throw e; }
    if (!r.ok) throw new Error(`${name} 읽기 실패 ${r.status}`);
    return r.json();
  }

  // Claude 팀원 상태 (2026-12-04): 작전실 왼쪽 팀원 판(team.js)이 씀. 서버 보기 web_owner.team_status
  const TEAM_QUERY = 'select=member,name,team,team_order,member_order,role,state,task,stage,detail,started_at,last_beat,history,updated_at&order=team_order,member_order&limit=50';
  let lastToken = null; // 마지막으로 주인 데이터를 읽은 열쇠 (로그인 표 또는 열림 스위치의 공개 열쇠)

  async function loadOwnerData(cfg, fetchImpl, token, now = new Date()) {
    const today = kst(now.toISOString()).date;
    const [tasks, events, memos, people, study, ideas, items, links] = await Promise.all([
      ownerView(cfg, fetchImpl, token, 'tasks', 'select=id,area,title,status,due_at&order=due_at.asc.nullslast&limit=200'),
      ownerView(cfg, fetchImpl, token, 'events', `select=id,area,title,starts_at,ends_at,all_day,status&starts_at=gte.${encodeURIComponent(dayStart(today))}&starts_at=lt.${encodeURIComponent(dayStart(today, 2))}&order=starts_at.asc`),
      ownerView(cfg, fetchImpl, token, 'memos', 'select=id,area,title,body,memo_kind,created_at&order=created_at.desc&limit=50'),
      ownerView(cfg, fetchImpl, token, 'people', 'select=id,display_name&order=display_name.asc&limit=100'),
      ownerView(cfg, fetchImpl, token, 'study', 'select=id,area,kind,title,status,progress_pct,due_at,finished_at&limit=100'),
      ownerView(cfg, fetchImpl, token, 'ideas', 'select=id,area,title&limit=100'),
      ownerView(cfg, fetchImpl, token, 'items', 'select=item_table,id,label&limit=500'),
      ownerView(cfg, fetchImpl, token, 'links', 'select=from_id,to_id,relation&limit=300'),
    ]);
    let status = null;
    try {
      const r = await fetchImpl(`${cfg.supabaseUrl.replace(/\/$/, '')}/functions/v1/public`, { cache: 'no-store' });
      if (r.ok) status = await r.json();
    } catch { /* 상태는 없어도 그림 */ }
    const d = toPageData({ tasks, events, memos, people, study, ideas, items, links }, status, now);
    d.meta.source = 'Supabase 주인 화면(web_owner)';
    // 슬랙·노션 (2026-12-03): 못 읽어도 다른 화면은 그대로 → null 로 두면 화면이 '읽지 못함'을 보여 줌
    const soft = (e) => { if (e.status === 401) throw e; return null; };
    const [slack, notion, metricRows, team] = await Promise.all([
      ownerView(cfg, fetchImpl, token, 'slack', 'select=id,area,kind,channel_id,channel_name,sender_name,preview,posted_at,permalink,thread_ts,updated_at&order=posted_at.desc&limit=200').catch(soft),
      ownerView(cfg, fetchImpl, token, 'notion', 'select=id,area,page_id,title,status,due_date,url,parent_name,role,last_edited_at,updated_at&order=last_edited_at.desc&limit=100').catch(soft),
      // 회사 숫자 BOS·CMS (2026-12-03): 크롬 확장 '왓슨 수집기'가 보낸 것. 최근 21일 중 종류별 최신 + 생산 실적 최근 7일
      //   (가공은 metrics.js 의 WatsonMetrics.fromRows) · 못 읽으면 null → 화면이 '읽지 못함' + 예시 숫자
      ownerView(cfg, fetchImpl, token, 'work_metrics', `select=kind,metric_date,data,as_of,updated_at&metric_date=gte.${addDaysKey(today, -21)}&order=metric_date.desc,as_of.desc&limit=300`).catch(soft),
      // 팀원 상태 (2026-12-04): 아직 배포 전이거나 권한이 없어도 다른 화면은 그대로 → 어떤 실패든 null (판이 '아직 받지 못했습니다')
      ownerView(cfg, fetchImpl, token, 'team_status', TEAM_QUERY).catch(() => null),
    ]);
    d.slack = slack;
    d.notion = notion;
    d.metrics = metricRows === null ? null : globalThis.WatsonMetrics ? globalThis.WatsonMetrics.fromRows(metricRows, now) : null;
    d.team = Array.isArray(team) ? team : null;
    lastToken = token;
    return d;
  }

  // 팀원 상태만 다시 읽기 (작전실이 60초마다 부름). 못 읽으면 null — 로그인 칸을 띄우거나 오류를 내지 않음
  async function loadTeam(cfg = globalThis.WATSON_CONFIG, fetchImpl = globalThis.fetch && globalThis.fetch.bind(globalThis)) {
    try {
      if (!cfg || !cfg.supabaseUrl || !cfg.publishableKey || !fetchImpl || !lastToken) return null;
      const s = await validSession(cfg, fetchImpl);
      const token = s ? s.access_token : lastToken === cfg.publishableKey ? cfg.publishableKey : null;
      if (!token) return null;
      const rows = await ownerView(cfg, fetchImpl, token, 'team_status', TEAM_QUERY);
      return Array.isArray(rows) ? rows : null;
    } catch { return null; }
  }

  // 로그인 칸 (페이지 전체를 덮음). 로그인 전에는 페이지 내용이 보이지 않습니다.
  let gate = null;
  function showGate() {
    if (gate) { gate.style.display = 'flex'; gate.querySelector('input[type=password]').focus(); return gate; }
    const doc = globalThis.document;
    gate = doc.createElement('div');
    gate.id = 'watsonGate';
    gate.setAttribute('role', 'dialog');
    gate.setAttribute('aria-modal', 'true');
    gate.setAttribute('aria-label', '로그인');
    gate.style.cssText = 'position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:24px;background:var(--bg,#fff);color:var(--text,#111)';
    const box = doc.createElement('form');
    box.autocomplete = 'on';
    box.style.cssText = 'width:100%;max-width:340px;display:flex;flex-direction:column;gap:12px';
    const title = doc.createElement('div');
    title.textContent = '221B'; // 이름을 드러내지 않음 (2026-12-03, Home → 221B)
    title.style.cssText = 'font-size:24px;font-weight:700;text-align:center;margin-bottom:4px';
    const user = doc.createElement('input');
    user.type = 'text'; user.name = 'username'; user.autocomplete = 'username'; user.value = ownerEmail(globalThis.WATSON_CONFIG || {});
    user.readOnly = true; user.tabIndex = -1; user.setAttribute('aria-hidden', 'true');
    user.style.cssText = 'position:absolute;width:1px;height:1px;opacity:0;pointer-events:none';
    const pw = doc.createElement('input');
    pw.type = 'password'; pw.name = 'password'; pw.autocomplete = 'current-password'; pw.placeholder = '비밀번호'; pw.required = true;
    pw.setAttribute('aria-label', '비밀번호');
    pw.style.cssText = 'min-height:48px;padding:0 14px;font-size:16px;border:1px solid var(--line,#ccc);border-radius:12px;background:var(--surface,#fff);color:inherit';
    const go = doc.createElement('button');
    go.type = 'submit'; go.textContent = '열기';
    go.style.cssText = 'min-height:48px;font-size:16px;font-weight:600;border:0;border-radius:12px;background:var(--accent,#2f5bd3);color:var(--on-accent,#fff);cursor:pointer';
    const msg = doc.createElement('p');
    msg.setAttribute('role', 'status'); msg.setAttribute('aria-live', 'polite');
    msg.style.cssText = 'min-height:20px;margin:0;font-size:14px;text-align:center;color:var(--muted,#666)';
    box.append(title, user, pw, go, msg);
    gate.append(box);
    doc.body.append(gate);
    pw.focus();
    return gate;
  }
  function hideGate() { if (gate) { gate.style.display = 'none'; const pw = gate.querySelector('input[type=password]'); if (pw) pw.value = ''; } }

  // 비밀번호를 받을 때까지 기다렸다가 로그인
  function askPassword(cfg, fetchImpl, note) {
    const g = showGate();
    const form = g.querySelector('form');
    const msg = g.querySelector('p');
    const go = g.querySelector('button');
    msg.textContent = note || '';
    return new Promise((resolve) => {
      form.onsubmit = async (e) => {
        e.preventDefault();
        const pw = form.password.value;
        if (!pw) return;
        go.disabled = true; msg.textContent = '확인하는 중입니다…';
        try { resolve(await login(pw, cfg, fetchImpl)); }
        catch (err) {
          form.password.value = '';
          msg.textContent = err.status === 400 ? '비밀번호가 맞지 않습니다.'
            : err.status === 429 ? '너무 많이 시도했습니다. 잠시 뒤에 다시 해 주세요.'
            : '연결하지 못했습니다. 잠시 뒤에 다시 해 주세요.';
        } finally { go.disabled = false; }
      };
    });
  }

  // 비밀번호 없이 열기 스위치 (2026-12-03, 주인님 지시로 잠시 엶)
  // 서버 watson.web_open_switch 가 true 면 공개 열쇠(anon)로도 web_owner 를 읽을 수 있습니다.
  // 다시 잠그기는 서버 SQL 한 줄(update watson.web_open_switch set is_open = false ...) — 이 파일은 고칠 필요 없음.
  async function isOpen(cfg, fetchImpl) {
    try {
      const url = `${cfg.supabaseUrl.replace(/\/$/, '')}/rest/v1/open_state?select=is_open`;
      const r = await fetchImpl(url, { cache: 'no-store', headers: { apikey: cfg.publishableKey, Authorization: `Bearer ${cfg.publishableKey}`, 'Accept-Profile': 'web_owner' } });
      if (!r.ok) return false;
      const j = await r.json();
      return Array.isArray(j) && j.length > 0 && j[0].is_open === true;
    } catch { return false; }
  }

  // 페이지 시작에서 부름: 로그인된 주인 데이터가 나올 때까지 돌려주지 않음(예시·빈 화면으로 새지 않게)
  async function loadOwner(cfg = globalThis.WATSON_CONFIG, fetchImpl = globalThis.fetch.bind(globalThis)) {
    if (!cfg || !cfg.supabaseUrl || !cfg.publishableKey) throw new Error('WATSON_CONFIG 가 없습니다 (web/config.js)');
    // 로그인 표가 없고 서버 스위치가 열려 있으면 비밀번호 없이 공개 열쇠로 읽음 (나가기 버튼 없음)
    if (!(await validSession(cfg, fetchImpl)) && await isOpen(cfg, fetchImpl)) {
      try {
        const d = await loadOwnerData(cfg, fetchImpl, cfg.publishableKey);
        hideGate();
        return d;
      } catch { /* 못 읽으면 아래 비밀번호 흐름 그대로 */ }
    }
    let note = '';
    for (;;) {
      let s = await validSession(cfg, fetchImpl);
      if (!s) s = await askPassword(cfg, fetchImpl, note);
      try {
        const d = await loadOwnerData(cfg, fetchImpl, s.access_token);
        hideGate();
        addLogoutButton(cfg, fetchImpl);
        return d;
      } catch (err) {
        if (err.status === 401) { clearSession(); note = '다시 로그인해 주세요.'; continue; }
        clearSession(); note = '기록을 읽지 못했습니다. 다시 시도해 주세요.';
      }
    }
  }

  async function logout(cfg = globalThis.WATSON_CONFIG, fetchImpl = globalThis.fetch.bind(globalThis)) {
    const s = readSession();
    clearSession();
    if (s && s.access_token) {
      try { await fetchImpl(`${authBase(cfg)}/logout`, { method: 'POST', headers: { apikey: cfg.publishableKey, Authorization: `Bearer ${s.access_token}` } }); } catch { /* 서버 쪽 끊기는 실패해도 이 탭에서는 지움 */ }
    }
    globalThis.location.reload();
  }

  function addLogoutButton(cfg, fetchImpl) {
    const doc = globalThis.document;
    if (doc.getElementById('logoutBtn')) return;
    const row = doc.querySelector('.top-row');
    if (!row) return;
    const b = doc.createElement('button');
    b.className = 'btn'; b.id = 'logoutBtn'; b.type = 'button'; b.textContent = '나가기';
    b.addEventListener('click', () => logout(cfg, fetchImpl));
    row.append(b);
  }

  // 키가 설정돼 있으면 페이지가 뜨자마자 로그인 칸으로 덮음
  // (열림 스위치가 켜져 있으면 loadOwner 가 확인 뒤 바로 걷어 냄 → 확인 전까지 내용이 새지 않음)
  if (globalThis.document && globalThis.WATSON_CONFIG && globalThis.WATSON_CONFIG.publishableKey && !readSession()) {
    if (globalThis.document.body) showGate();
    else globalThis.document.addEventListener('DOMContentLoaded', showGate);
  }

  globalThis.WatsonSupabase = { load, toPageData, enablePush, ack, login, loadOwner, logout, loadTeam };
})();

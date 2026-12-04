// 왓슨 작전실 — 'Claude 팀원' 판 (2026-12-04, 주인님 결재: 작전실 첫 화면 왼쪽, 오른쪽은 비워 둠)
// - 팀원(보조 Claude)이 지금 일하는지 점 색으로 보여 줍니다. 이름을 누르거나(마우스·손가락·Enter) 말로 물으면 그 팀원 카드를 띄웁니다.
// - 데이터: Supabase web_owner.team_status (supabase-data.js 가 data.team 으로 넘김, 60초마다 WatsonSupabase.loadTeam 으로 다시 읽음).
//   못 읽으면 판에 '팀 상황을 아직 받지 못했습니다'만 보여 줍니다. 시험판(예시 데이터)에서는 아래 예시 팀을 씁니다.
// - 소식 없음: state 가 working 인데 last_beat 가 30분 넘게 지나면 점선 회색 점 + '소식 없음 — 확인 필요'.
// - 이 파일은 바깥으로 아무것도 보내지 않습니다. 글자는 textContent 로만 넣습니다. 외부 라이브러리 없음.
// - map.js 가 mount(판 붙이기) · update(데이터) · layout(자리) · interpret/run(말) 을 부릅니다.
(function () {
  'use strict';
  if (typeof document === 'undefined') return;

  const STALE_MIN = 30;
  const POLL_MS = 60000;
  const LABEL = { working: '일하는 중', waiting: '결재·확인 대기', blocked: '막힘', done: '오늘 일 끝냄', idle: '쉬는 중', quiet: '소식 없음 — 확인 필요' };

  // ---------- 작은 도구 ----------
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
  const put = (el, ...kids) => el.replaceChildren(...kids.flat().filter((k) => k != null && k !== false));
  const p2 = (n) => String(n).padStart(2, '0');
  const store = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* 저장 못 해도 됨 */ } } };
  const str = (v) => (v == null ? '' : typeof v === 'object' ? '' : String(v));
  const time = (v) => { if (!v) return null; const d = new Date(v); return Number.isNaN(d.getTime()) ? null : d; };
  const hhmm = (d) => `${p2(d.getHours())}:${p2(d.getMinutes())}`;
  const when = (d, now) => (d.toDateString() === now.toDateString() ? hhmm(d) : `${d.getMonth() + 1}/${d.getDate()} ${hhmm(d)}`);
  const span = (ms) => { const m = Math.max(0, Math.round(ms / 60000)); if (m < 1) return '방금'; if (m < 60) return `${m}분`; const hr = Math.floor(m / 60); return m % 60 ? `${hr}시간 ${m % 60}분` : `${hr}시간`; };
  // 조사 고르기: 끝의 괄호 부분·기호를 떼고 마지막 한글 글자로 판단 ("비서실장(팀장)" → '장' → 은)
  const hasBatchim = (w) => {
    const base = String(w).replace(/\s*[(\[{（][^)\]}）]*[)\]}）]\s*$/, '').replace(/[^\uac00-\ud7a3A-Za-z0-9]+$/, '');
    const c = base.charCodeAt(base.length - 1);
    return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0;
  };
  const eun = (w) => `${w}${hasBatchim(w) ? '은' : '는'}`;
  const eul = (w) => `${w}${hasBatchim(w) ? '을' : '를'}`;
  const norm = (t) => String(t || '').toLowerCase().replace(/[\s.,!?~·・'"“”‘’()\-/]/g, '').replace(/^(왓슨|watson|헤이|야)+/, '');

  // ---------- 예시 팀 (시험판에서만: 23명 · 9묶음) ----------
  // 서버 시드(web_owner.team_status)와 같은 slug·이름 23명 (2026-12-04)
  const ROSTER = [
    ['비서실', [['chief', '비서실장(팀장)', '주인님 지시를 받아 팀을 나누고 맡기고 검사한 뒤 보고'], ['recorder', '기록원', '업무일지·결정기록 정리']]],
    ['전략기획실', [['strategy', '전략 담당', '방향과 우선순위 정리'], ['planner', '기획·설계자', '일의 설계서 쓰기']]],
    ['마케팅팀', [['content', '콘텐츠 기획', '채널 콘텐츠 계획'], ['channel', '채널 성과 담당', '채널 숫자 읽기'], ['copy', '소개 문구 담당', '소개 글 쓰기']]],
    ['개발팀', [['dev-screen', '화면 개발자', '작전실·목록 화면 만들기'], ['dev-server', '서버·저장소 개발자', 'Supabase 표·함수 만들기'], ['dev-connect', '연결 담당', '앱 연결']]],
    ['디자인팀', [['design', '시안 디자이너', '화면 시안 만들기'], ['gemini', 'Gemini 디자이너', '다른 눈으로 시안 검토'], ['research', '조사원', '자료 조사']]],
    ['생산팀', [['prod-report', '생산 보고 담당', '생산 보고 초안'], ['prod-handover', '교대 인수인계 담당', '교대 인수인계서 초안'], ['prod-plan', '생산 계획 담당', '생산 계획 초안'], ['prod-equip', '설비 담당', '설비 기록 정리']]],
    ['품질·보안팀', [['qa', '검사원', '만든 Claude와 다른 눈으로 검사'], ['security', '보안 담당', '비밀값·공개 범위 점검']]],
    ['운영팀', [['ops-cron', '정기 담당', '예약 작업 돌보기'], ['ops-check', '운영 점검', '배포 뒤 점검']]],
    ['대기', [['alert', '알림 담당', '알림 규칙'], ['brain', '두뇌 담당', '기억·판단 보조']]],
  ];
  function demoTeam(now) {
    const ago = (m) => new Date(now.getTime() - m * 60000).toISOString();
    const set = {
      chief: { state: 'working', task: '작전실 팀원 판 만들기', stage: '제작', detail: '화면 개발자·서버 개발자에게 나눠 맡김', started_at: ago(48), last_beat: ago(3) },
      'dev-screen': { state: 'working', task: '작전실 팀원 판 만들기', stage: '제작·시험', detail: '왼쪽 판과 팀원 카드', started_at: ago(40), last_beat: ago(2) },
      design: { state: 'working', task: '휴대폰 띠 시안 다듬기', stage: '시안', detail: '', started_at: ago(15), last_beat: ago(6) },
      'ops-cron': { state: 'working', task: '22:00 저녁 요약 준비', stage: '정기', detail: '', started_at: ago(10), last_beat: ago(4) },
      'dev-server': { state: 'working', task: '팀원 상태 표 만들기', stage: '배포 확인', detail: 'web_owner.team_status 보기', started_at: ago(70), last_beat: ago(42) },
      gemini: { state: 'waiting', task: '시안 2안 비교', stage: '주인님 결재 대기', detail: '', started_at: ago(30), last_beat: ago(20) },
      planner: { state: 'done', task: '팀원 판 설계서', stage: '끝', detail: '', started_at: ago(120), last_beat: ago(60) },
    };
    const rows = [];
    ROSTER.forEach(([team, members], ti) => members.forEach(([member, name, role], mi) => {
      const s = set[member] || { state: 'idle', task: '', stage: '', detail: '', started_at: null, last_beat: null };
      const history = s.task ? [
        { at: s.last_beat, state: s.state, task: s.task, stage: s.stage, note: '' },
        { at: s.started_at, state: 'working', task: s.task, stage: '접수', note: '비서실장이 맡김' },
      ] : [];
      rows.push({ member, name, team, team_order: ti + 1, member_order: mi + 1, role, ...s, history, updated_at: s.last_beat || ago(90) });
    }));
    return rows;
  }

  // ---------- 상태 ----------
  let hooks = null, mounted = false, apiRef = null;
  let board, boardTitle, boardBody, boardSum, boardEx, boardX, tab, strip;
  let rows = [], source = 'none', fetchedAt = null, polled = null, polling = false;
  let collapsed = store.get('watson.team.collapsed', '0') === '1';
  let sheetMode = false, sheetOpen = false;

  const isStale = (r, now) => {
    if (r.state !== 'working') return false;
    const t = time(r.last_beat) || time(r.updated_at) || time(r.started_at);
    return !t || now - t > STALE_MIN * 60000;
  };
  const look = (r, now) => (isStale(r, now) ? 'quiet' : LABEL[r.state] ? r.state : 'idle');
  const sorted = (list) => [...list].sort((a, b) => (Number(a.team_order) || 0) - (Number(b.team_order) || 0) || (Number(a.member_order) || 0) - (Number(b.member_order) || 0));
  function counts(now = new Date()) {
    const c = { working: 0, quiet: 0, waiting: 0, blocked: 0 };
    for (const r of rows) { const k = look(r, now); if (k in c) c[k]++; }
    return c;
  }

  // ---------- 데이터 고르기 ----------
  function pick() {
    const d = apiRef && apiRef.data && apiRef.data();
    if (polled) { rows = sorted(polled); source = 'real'; return; }
    if (d && Array.isArray(d.team)) { rows = sorted(d.team); source = 'real'; if (!fetchedAt) fetchedAt = new Date(); return; }
    if (d && d.meta && d.meta.example) { rows = demoTeam(new Date()); source = 'demo'; if (!fetchedAt) fetchedAt = new Date(); return; }
    rows = []; source = 'none';
  }
  async function poll() {
    if (polling || !mounted || document.hidden || source === 'demo') return;
    const root = board && board.closest('#ops');
    if (!root || root.hidden) return;
    const S = window.WatsonSupabase;
    if (!S || typeof S.loadTeam !== 'function') return;
    polling = true;
    try {
      const got = await S.loadTeam();
      if (Array.isArray(got)) { polled = got; fetchedAt = new Date(); pick(); }
    } catch { /* 조용히: 다음 차례에 다시 */ } finally { polling = false; }
    render();
  }

  // ---------- 판 그리기 ----------
  const dot = (k) => h('i', { class: `tdot s-${k}`, 'aria-hidden': 'true' });
  function render() {
    if (!mounted) return;
    const now = new Date();
    const n = rows.length, c = counts(now);
    board.classList.toggle('ex', source === 'demo');
    boardEx.hidden = source !== 'demo';
    boardTitle.textContent = n ? `팀원 ${n}` : '팀원';
    if (!n) {
      boardBody.replaceChildren(h('p', { class: 'tb-note' }, '팀 상황을 아직 받지 못했습니다'));
      boardSum.replaceChildren();
    } else {
      const groups = [];
      for (const r of rows) { const g = groups.find((x) => x.team === str(r.team)); if (g) g.list.push(r); else groups.push({ team: str(r.team), list: [r] }); }
      boardBody.replaceChildren(...groups.map((g) => h('div', { class: 'tb-g' },
        h('div', { class: 'tb-h' }, g.team || '팀'),
        h('div', { class: 'tb-mem' }, g.list.map((r) => {
          const k = look(r, now), name = str(r.name) || str(r.member);
          return h('button', { class: 'tb-m' + (k === 'working' || k === 'quiet' || k === 'waiting' || k === 'blocked' ? ' on' : ''), type: 'button', 'data-member': str(r.member), title: `${name} · ${LABEL[k]}`, 'aria-label': `${name}, ${LABEL[k]}. 눌러서 자세히`, onclick: (e) => { e.stopPropagation(); openMember(str(r.member)); } },
            dot(k), h('span', { class: 'tb-n' }, name));
        })))));
      put(boardSum,
        h('span', null, '일하는 중 ', h('b', null, String(c.working))),
        h('span', { class: c.quiet ? 'warn' : '' }, '소식 없음 ', h('b', null, String(c.quiet))),
        h('span', null, '결재 대기 ', h('b', null, String(c.waiting))),
        c.blocked ? h('span', { class: 'bad' }, '막힘 ', h('b', null, String(c.blocked))) : null,
        h('span', null, '갱신 ', h('b', null, fetchedAt ? hhmm(fetchedAt) : '—')));
    }
    const head = n ? `팀원 ${n}` : '팀원';
    put(tab, h('span', null, head), n ? h('span', { class: 'tb-tab-n' }, ` · 일하는 중 ${c.working}`) : null, h('span', { 'aria-hidden': 'true' }, ' ▸'));
    put(strip, dot(c.working ? 'working' : c.quiet ? 'quiet' : 'idle'), h('span', null, n ? `${head} · 일하는 중 ${c.working}` : '팀원 · 팀 상황을 아직 받지 못했습니다'),
      c.quiet ? h('span', { class: 'warn' }, ` · 소식 없음 ${c.quiet}`) : null);
    applyMode();
    if (hooks && hooks.paintCore) hooks.paintCore();
  }
  function applyMode() {
    if (!mounted) return;
    board.classList.toggle('sheet', sheetMode);
    board.classList.toggle('open', sheetMode && sheetOpen);
    board.classList.toggle('collapsed', !sheetMode && collapsed);
    board.setAttribute('aria-hidden', (sheetMode ? !sheetOpen : collapsed) ? 'true' : 'false');
    tab.hidden = sheetMode || !collapsed;
    strip.hidden = !sheetMode;
    strip.setAttribute('aria-expanded', sheetOpen ? 'true' : 'false');
    boardX.setAttribute('aria-label', sheetMode ? '팀원 판 닫기' : '팀원 판 접기');
    boardX.title = sheetMode ? '닫기 (Esc)' : '접기';
    const root = board.closest('#ops'); if (root) root.classList.add('has-team');
  }

  // ---------- 펼치기 · 접기 ----------
  function expand() { if (sheetMode) sheetOpen = true; else { collapsed = false; store.set('watson.team.collapsed', '0'); } applyMode(); }
  function fold() { if (sheetMode) sheetOpen = false; else { collapsed = true; store.set('watson.team.collapsed', '1'); } applyMode(); }

  // ---------- 팀원 카드 ----------
  function find(slug) { return rows.find((r) => str(r.member) === slug) || null; }
  function card(r) {
    const now = new Date(), k = look(r, now);
    const task = str(r.task), stage = str(r.stage), detail = str(r.detail);
    const st = time(r.started_at), beat = time(r.last_beat) || time(r.updated_at);
    const kids = [];
    kids.push(h('p', { class: 'tc-state' }, dot(k), h('b', null, LABEL[k]), k === 'quiet' && beat ? ` · ${span(now - beat)}째 소식 없음` : ''));
    if (task) {
      kids.push(h('dl', { class: 'tc-dl' },
        h('dt', null, '맡은 일'), h('dd', null, task),
        stage ? [h('dt', null, '단계'), h('dd', null, stage)] : null,
        detail ? [h('dt', null, '설명'), h('dd', null, detail)] : null,
        st ? [h('dt', null, '시작'), h('dd', null, `${when(st, now)} · ${span(now - st)} 지남`)] : null,
        beat ? [h('dt', null, '마지막 소식'), h('dd', null, `${when(beat, now)} (${span(now - beat)} 전)`)] : null));
    } else {
      kids.push(h('p', { class: 'tc-none' }, '지금 맡은 일이 없습니다'));
      if (beat) kids.push(h('p', { class: 'tc-sub' }, `마지막 소식 ${when(beat, now)} (${span(now - beat)} 전)`));
    }
    const hist = (Array.isArray(r.history) ? r.history : []).filter((x) => x && typeof x === 'object')
      .map((x) => ({ x, t: time(x.at) })).sort((a, b) => (b.t ? b.t.getTime() : 0) - (a.t ? a.t.getTime() : 0)).slice(0, 5);
    kids.push(h('h3', { class: 'tc-h' }, '최근 이력'));
    kids.push(hist.length ? h('ol', { class: 'tc-hist' }, hist.map(({ x, t }) => {
      const s = LABEL[str(x.state)] ? str(x.state) : 'idle';
      const words = [str(x.task), str(x.stage), str(x.note)].filter(Boolean).join(' · ');
      return h('li', null, h('span', { class: 'tc-at' }, t ? when(t, now) : '—'), dot(s), h('span', { class: 'tc-hs' }, LABEL[s]), words ? h('span', { class: 'tc-hw' }, words) : null);
    })) : h('p', { class: 'tc-sub' }, '이력이 아직 없습니다.'));
    if (source === 'demo') kids.push(h('p', { class: 'tc-sub' }, '예시 데이터입니다.'));
    return h('div', { class: 'tc' }, kids);
  }
  function openMember(slug) {
    const r = find(slug);
    if (!r || !hooks) return null;
    const name = str(r.name) || str(r.member);
    hooks.showDoc('THE IRREGULARS', name, [str(r.team), str(r.role)].filter(Boolean).join(' · '), card(r));
    return r;
  }
  function say(r) {
    const now = new Date(), k = look(r, now), name = str(r.name) || str(r.member), task = str(r.task), stage = str(r.stage);
    const job = task ? `${task}${stage ? `, ${stage} 단계` : ''}` : '';
    if (!task && k !== 'quiet') return `${eun(name)} 지금 맡은 일이 없습니다.`;
    if (k === 'quiet') { const b = time(r.last_beat) || time(r.updated_at); return `${eun(name)} ${eul(task || '맡은 일')} 하던 중인데 ${b ? span(now - b) + '째 ' : ''}소식이 없습니다. 확인이 필요합니다.`; }
    if (k === 'waiting') return `${eun(name)} ${job}에서 주인님 결재나 확인을 기다리고 있습니다.`;
    if (k === 'blocked') return `${eun(name)} ${job}에서 막혀 있습니다.`;
    if (k === 'done') return `${eun(name)} 오늘 ${eul(task)} 끝냈습니다.`;
    if (k === 'idle') return `${eun(name)} 지금 쉬는 중입니다. 마지막 일은 ${task}입니다.`;
    return `${eun(name)} 지금 ${job}입니다.`;
  }

  // ---------- 말 알아듣기 ----------
  const GENERIC = new Set(['개발자', '담당', '담당자', '팀', '원', '자']);
  const ALIAS = { chief: ['실장', '팀장', '비서실장'], 'dev-server': ['서버', '저장소'], 'dev-screen': ['화면'], gemini: ['제미나이', '제미니', '재미나이'] };
  const INTENT = /(뭐해|뭐하고|뭐하니|뭐하는|뭐함|뭐한|무엇을하|상황|어디까지|진행|하고있|하는중|어때)/;
  const bare = (name) => name.replace(/\s*[(（][^)）]*[)）]/g, '');
  // 이름 전체·별칭·slug 로 맞음(exact) / 이름 조각만 맞음(part) 을 나눔
  function matchMember(t, kind) {
    let best = [], top = 0, how = '';
    for (const r of rows) {
      const name = str(r.name);
      let score = 0, by = '';
      if (kind === 'exact') {
        const keys = [norm(name), norm(bare(name))].filter((k) => k.length >= 2);
        const fk = keys.filter((k) => t.includes(k)).sort((a, b) => b.length - a.length)[0];
        if (fk) { score = 100 + fk.length; by = 'full'; }
        else {
          const slug = norm(r.member);
          if (slug.length >= 3 && t.includes(slug)) { score = 50 + slug.length; by = 'alias'; }
          for (const a of ALIAS[str(r.member)] || []) if (t.includes(a) && 10 + a.length > score) { score = 10 + a.length; by = 'alias'; }
        }
      } else {
        let strong = 0, weak = 0;
        for (const part of bare(name).split(/[\s·・,/()]+/).map(norm).filter((x) => x.length >= 2)) {
          if (!t.includes(part)) continue;
          if (GENERIC.has(part)) weak += 0.4; else strong += 1;
        }
        if (strong) { score = strong + weak; by = 'part'; }
      }
      if (!score) continue;
      if (score > top) { top = score; best = [r]; how = by; } else if (score === top) best.push(r);
    }
    return { list: best, by: how };
  }
  const asResult = (m) => (m.list.length === 1 ? { kind: 'member', member: str(m.list[0].member), by: m.by } : m.list.length > 1 ? { kind: 'pick', members: m.list.map((r) => str(r.member)), by: m.by } : null);
  // 1단계 (map.js 가 다른 말보다 먼저 봄): 펼치기·접기·누가 일해 + 이름 전체·별칭으로 맞은 팀원
  function interpret(raw) {
    const t = norm(raw);
    if (!t) return null;
    const board = /(팀상황|팀원|팀판|irregulars|이레귤러)/.test(t);
    if (board && /(닫|접|치워|숨겨|꺼|내려)/.test(t)) return { kind: 'close' };
    if (/(누가|누구).*(일하|작업|움직)|일하는(사람|팀원|중인)|일하고있는(사람|팀원)/.test(t)) return { kind: 'who' };
    if (INTENT.test(t)) { const r = asResult(matchMember(t, 'exact')); if (r) return r; }
    if (board) return { kind: 'open' };
    return null;
  }
  // 2단계 (map.js 가 명령·슬랙/노션·화면·서류를 모두 찾아본 뒤 맨 마지막에): 이름 조각만 맞은 팀원
  function interpretLate(raw) {
    const t = norm(raw);
    if (!t || !INTENT.test(t)) return null;
    return asResult(matchMember(t, 'part'));
  }
  function run(r) {
    const reply = (t) => { if (hooks && hooks.reply) hooks.reply(t); };
    if (!r) return;
    if (r.kind === 'open') { expand(); reply(rows.length ? '팀 상황을 펼칩니다.' : '팀 상황을 펼칩니다. 팀 상황을 아직 받지 못했습니다.'); return; }
    if (r.kind === 'close') { fold(); reply('팀 상황을 접었습니다.'); return; }
    if (!rows.length) { reply('팀 상황을 아직 받지 못했습니다.'); return; }
    const now = new Date();
    if (r.kind === 'who') {
      const on = rows.filter((x) => look(x, now) === 'working').map((x) => str(x.name));
      const quiet = rows.filter((x) => look(x, now) === 'quiet').length;
      const tail = quiet ? ` 소식 없는 팀원 ${quiet}명은 확인이 필요합니다.` : '';
      reply(on.length ? `지금 일하는 팀원은 ${on.join(', ')}입니다.${tail}` : `지금 일하는 팀원이 없습니다.${tail}`);
      expand();
      return;
    }
    if (r.kind === 'pick') { reply(`${r.members.map((m) => str((find(m) || {}).name)).join(', ')} 중 누구인지 말씀해 주세요.`); return; }
    if (r.kind === 'member') {
      const row = openMember(r.member);
      reply(row ? say(row) : '그 팀원을 찾지 못했습니다.');
    }
  }

  // ---------- 자리 (map.js 의 layout 이 부름) ----------
  function layout(core, tall) {
    if (!mounted) return;
    const vw = window.innerWidth;
    const margin = Math.max(12, vw * 0.016);
    const room = core && core.D ? core.cx - core.D / 2 - margin * 2 : vw * 0.25;
    const w = Math.min(vw * 0.25, room);
    const next = !!tall || w < 210;
    if (next !== sheetMode) { sheetMode = next; sheetOpen = false; }
    board.style.setProperty('--tbw', sheetMode ? 'auto' : `${Math.round(w)}px`);
    applyMode();
  }

  // ---------- 붙이기 ----------
  function mount(root, hk) {
    if (mounted) return;
    hooks = hk || {};
    injectStyle();
    boardTitle = h('h2', { id: 'tbTitle' }, '팀원');
    boardEx = h('span', { class: 'tb-ex', hidden: true, title: '연결 전이라 모양만 보여 드리는 예시입니다' }, '예시');
    boardX = h('button', { class: 'tb-x', type: 'button', onclick: (e) => { e.stopPropagation(); fold(); } }, '×');
    boardBody = h('div', { class: 'tb-body' });
    boardSum = h('div', { class: 'tb-sum', 'aria-live': 'polite' });
    board = h('aside', { class: 'tb', role: 'region', 'aria-labelledby': 'tbTitle' },
      h('header', { class: 'tb-head' }, boardTitle, h('small', null, 'THE IRREGULARS'), boardEx, boardX),
      boardBody, boardSum);
    tab = h('button', { class: 'tb-tab', type: 'button', hidden: true, title: '팀원 판 펼치기', onclick: (e) => { e.stopPropagation(); expand(); } });
    strip = h('button', { class: 'tb-strip', type: 'button', hidden: true, 'aria-expanded': 'false', title: '팀원 판 열기', onclick: (e) => { e.stopPropagation(); if (sheetOpen) fold(); else expand(); } });
    root.append(board, tab, strip);
    mounted = true;
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !sheetMode || !sheetOpen || e.defaultPrevented) return;
      if (hooks.docOpen && hooks.docOpen()) return; // 카드가 먼저 닫힘 (map.js)
      if (board.closest('#ops') && board.closest('#ops').hidden) return;
      e.preventDefault(); fold();
    });
    setInterval(() => { poll(); render(); }, POLL_MS);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && fetchedAt && Date.now() - fetchedAt.getTime() > POLL_MS) poll(); });
    render();
  }
  function update(api) {
    apiRef = api;
    pick();
    render();
  }
  function coreText() {
    const n = counts().working;
    return n ? `팀원 ${n}명 일하는 중` : '';
  }

  window.WatsonTeam = { mount, update, layout, interpret, interpretLate, run, coreText, openMember, _rows: () => rows, _source: () => source, _say: (slug) => { const r = find(slug); return r ? say(r) : null; } };

  // ---------- 모양 ----------
  function injectStyle() {
    const css = `
#ops .tb{position:absolute;left:1.6vw;top:13vh;bottom:4vh;width:var(--tbw,25vw);z-index:45;box-sizing:border-box;display:flex;flex-direction:column;padding:14px 16px 10px;background:rgba(14,17,22,.72);border:1px solid rgba(201,162,39,.35);border-radius:10px;-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);color:var(--parch);font-size:clamp(12px,.92vw,14.5px);transition:opacity .25s,transform .3s cubic-bezier(.2,.75,.2,1),visibility 0s}
#ops .tb.collapsed{opacity:0;visibility:hidden;pointer-events:none;transform:translateX(-12px);transition:opacity .2s,transform .2s,visibility 0s linear .2s}
#ops .tb-head{display:flex;align-items:baseline;gap:8px;margin:0 0 10px;flex:none}
#ops .tb-head h2{margin:0;font-size:1.2em;font-weight:700;color:var(--brass2);letter-spacing:.04em}
#ops .tb-head small{font-size:.78em;color:var(--parch3);letter-spacing:.14em}
#ops .tb-ex{font-size:.75em;font-weight:700;color:var(--ox2);letter-spacing:.06em}
#ops .tb-ex[hidden]{display:none}
#ops .tb-x{margin-left:auto;align-self:center;width:28px;height:28px;border:0;border-radius:50%;background:none;color:var(--parch3);font-size:18px;line-height:1;cursor:pointer}
#ops .tb-x:hover{color:var(--parch);background:rgba(201,162,39,.14)}
#ops .tb-body{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:rgba(201,162,39,.36) transparent;padding-right:2px}
#ops .tb-g{margin:0 0 9px}
#ops .tb-h{font-size:.86em;color:var(--brass);letter-spacing:.06em;margin:0 0 3px}
#ops .tb-mem{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1px 8px}
#ops .tb-m{display:flex;align-items:center;gap:7px;min-width:0;min-height:26px;padding:2px 4px;margin:0 -4px;border:0;border-radius:6px;background:none;color:var(--parch2);font:inherit;text-align:left;cursor:pointer}
#ops .tb-m:hover{background:rgba(201,162,39,.12);color:var(--parch)}
#ops .tb-m.on{color:var(--parch);font-weight:700}
#ops .tb-n{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#ops .tb-note{margin:6px 0 0;color:var(--parch3);font-size:.95em}
#ops .tb-sum{flex:none;display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:6px;padding-top:8px;border-top:1px solid rgba(201,162,39,.22);font-size:.86em;color:var(--parch2)}
#ops .tb-sum:empty{display:none}
#ops .tb-sum b{color:var(--parch);font-variant-numeric:tabular-nums}
#ops .tb-sum .warn b{color:var(--brass2)}
#ops .tb-sum .bad b{color:var(--ox2)}
#ops .tdot{display:inline-block;width:9px;height:9px;border-radius:50%;flex:none;box-sizing:border-box;background:rgba(232,220,192,.25)}
#ops .tdot.s-working{background:var(--verd2);box-shadow:0 0 7px var(--verd2);animation:tbBlink 1.6s ease-in-out infinite}
#ops .tdot.s-waiting{background:var(--brass2)}
#ops .tdot.s-blocked{background:var(--ox2)}
#ops .tdot.s-done{background:var(--parch2)}
#ops .tdot.s-quiet{background:transparent;border:1.5px dashed #9aa0a6}
@keyframes tbBlink{50%{opacity:.35}}
#ops .tb-tab{position:absolute;left:1.6vw;top:13vh;z-index:45;min-height:34px;padding:0 14px;border:1px solid rgba(201,162,39,.35);border-radius:999px;background:rgba(14,17,22,.72);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);color:var(--brass2);font:700 12.5px/1 Arial,"Helvetica Neue",Helvetica,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;cursor:pointer}
#ops .tb-tab .tb-tab-n{color:var(--parch2);font-weight:600}
#ops .tb-strip{position:absolute;left:4%;right:4%;bottom:calc(12px + env(safe-area-inset-bottom));z-index:46;display:flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 14px;border:1px solid rgba(201,162,39,.35);border-radius:14px;background:rgba(14,17,22,.8);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);color:var(--parch);font:700 13.5px/1.2 Arial,"Helvetica Neue",Helvetica,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;cursor:pointer}
#ops .tb-strip .warn{color:var(--brass2);font-weight:600}
#ops .tb-tab[hidden],#ops .tb-strip[hidden]{display:none}
/* 휴대폰(세로)·좁은 창: 아래에서 올라오는 판 */
#ops .tb.sheet{left:0;right:0;top:auto;bottom:0;width:auto;max-height:min(80vh,640px);border-radius:16px 16px 0 0;border-bottom:0;padding:14px 16px calc(12px + env(safe-area-inset-bottom));z-index:47;font-size:14px;background:rgba(14,17,22,.92);transform:translateY(105%);visibility:hidden;pointer-events:none;transition:transform .3s cubic-bezier(.2,.75,.2,1),visibility 0s linear .3s}
#ops .tb.sheet.open{transform:none;visibility:visible;pointer-events:auto;transition:transform .3s cubic-bezier(.2,.75,.2,1),visibility 0s}
#ops .tb.sheet .tb-m{min-height:34px}
#ops.has-team.tall .ops-cap{bottom:calc(68px + env(safe-area-inset-bottom))}
/* 잠금 칸이 떠 있을 때는 판을 숨김 */
body:has(#unlockPanel.open) #ops .tb,body:has(#unlockPanel.open) #ops .tb-tab,body:has(#unlockPanel.open) #ops .tb-strip{display:none}
/* 팀원 카드 (작전실 문서 모양 재사용) */
.ops-panel.doc .tc{font-size:14px;color:var(--parch)}
.ops-panel.doc .tdot{display:inline-block;width:10px;height:10px;border-radius:50%;flex:none;box-sizing:border-box;background:rgba(43,34,23,.22)}
.ops-panel.doc .tdot.s-working{background:var(--verd2);box-shadow:0 0 6px rgba(63,110,75,.6);animation:tbBlink 1.6s ease-in-out infinite}
.ops-panel.doc .tdot.s-waiting{background:var(--brass2)}
.ops-panel.doc .tdot.s-blocked{background:var(--ox2)}
.ops-panel.doc .tdot.s-done{background:#8c836f}
.ops-panel.doc .tdot.s-quiet{background:transparent;border:1.5px dashed #6b6f74}
.tc-state{display:flex;align-items:center;gap:8px;margin:0 0 12px;font-size:15px}
.tc-dl{display:grid;grid-template-columns:6.5em 1fr;gap:6px 12px;margin:0}
.tc-dl dt{color:var(--parch3);font-size:13px}
.tc-dl dd{margin:0;font-weight:600}
.tc-none{margin:0;font-size:15px;font-weight:600}
.tc-sub{margin:8px 0 0;font-size:12.5px;color:var(--parch3)}
.tc-h{margin:16px 0 6px;font-size:13px;color:var(--brass);letter-spacing:.04em}
.tc-hist{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.tc-hist li{display:flex;align-items:center;gap:8px;font-size:13px;min-width:0}
.tc-at{flex:none;min-width:5.6em;font-variant-numeric:tabular-nums;color:var(--parch2)}
.tc-hs{flex:none;font-weight:700}
.tc-hw{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--parch2)}
@media (prefers-reduced-motion: reduce){
#ops .tdot.s-working,.ops-panel.doc .tdot.s-working{animation:none!important}
#ops .tb,#ops .tb.sheet{transition:none!important}
}
`;
    document.head.append(h('style', { id: 'team-style' }, css));
  }
})();

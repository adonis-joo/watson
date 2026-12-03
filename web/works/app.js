// 외부인 채널 — Supabase 공개 보기 2개(web_public.showcase_profile, web_public.showcase)만 읽습니다.
// 이 두 보기에는 주인님이 '공개'로 정한 상업 결과물만 들어 있습니다. 다른 기록은 이 페이지가 읽지 않습니다.
// 주소 끝에 ?demo=1 을 붙이면 예시 내용으로 채운 모습을 봅니다(실제 내용 아님, 위에 띠 표시).
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    return el;
  }
  const safeUrl = (u, mail) => (typeof u === 'string' && (/^https:\/\//.test(u) || (mail && /^mailto:/.test(u))) ? u : null);
  const arr = (v) => (Array.isArray(v) ? v : []);
  const ym = (d) => (d ? d.slice(0, 7).replace('-', '.') : '');
  const period = (w) => {
    const a = ym(w.started_on); const b = ym(w.finished_on);
    if (a && b) return a === b ? a : `${a} ~ ${b}`;
    if (a) return `${a} ~ 진행 중`;
    return b;
  };

  const DEMO = {
    profile: {
      headline: '예시 이름', role_line: '제조 현장 운영 · 자동화',
      intro: '현장에서 문제를 찾고, 설비와 일하는 방식을 바꿔 숫자로 확인합니다.\n이 화면은 예시입니다.',
      highlights: [{ label: '끝낸 결과물', value: '3건' }, { label: '예시 지표 A', value: '-10%' }, { label: '예시 지표 B', value: '+20%' }],
      contact_url: null, updated_at: new Date().toISOString(),
    },
    items: [
      { id: 'd1', category: '설비·자동화', title: '예시 결과물 A — 공정 자동화', summary: '손으로 하던 한 단계를 설비로 바꾼 예시입니다.', problem: '예시: 사람 손이 많이 가는 단계가 있었습니다.', action: '예시: 설비를 들이고 작업 순서를 다시 짰습니다.', result: '예시: 같은 양을 더 적은 사람으로 처리합니다.', metrics: [{ label: '예시 지표 A', value: '-10%' }], started_on: '2025-03-01', finished_on: '2025-09-30', link_url: null, sort: 1 },
      { id: 'd2', category: '운영 개선', title: '예시 결과물 B — 교대 인수인계 양식', summary: '교대 때 빠지는 정보가 없도록 양식을 통일한 예시입니다.', problem: '예시: 교대마다 전달 내용이 달랐습니다.', action: '예시: 한 장짜리 양식을 만들고 모든 교대에 적용했습니다.', result: '예시: 전달 누락이 줄었습니다.', metrics: [{ label: '예시 지표 B', value: '+20%' }], started_on: '2026-01-01', finished_on: '2026-04-30', link_url: null, sort: 2 },
      { id: 'd3', category: '디지털', title: '예시 결과물 C — 개인 업무 비서', summary: '일정·할 일·메모를 한곳에 모은 예시입니다.', problem: '예시: 정보가 여러 앱에 흩어져 있었습니다.', action: '예시: 한 화면으로 모으고 자동 요약을 붙였습니다.', result: '예시: 아침 준비 시간이 줄었습니다.', metrics: [], started_on: '2026-11-01', finished_on: null, link_url: null, sort: 3 },
    ],
  };

  async function load() {
    if (new URLSearchParams(location.search).get('demo') === '1') return { ...DEMO, demo: true };
    const cfg = window.WATSON_CONFIG;
    if (!cfg || !cfg.supabaseUrl || !cfg.publishableKey) throw new Error('설정 없음');
    const base = cfg.supabaseUrl.replace(/\/$/, '') + '/rest/v1/';
    const get = async (q) => {
      const r = await fetch(base + q, { headers: { apikey: cfg.publishableKey, 'Accept-Profile': 'web_public' }, cache: 'no-store' });
      if (!r.ok) throw new Error('읽기 실패 ' + r.status);
      return r.json();
    };
    const [profile, items] = await Promise.all([
      get('showcase_profile?select=headline,role_line,intro,highlights,contact_url,updated_at&limit=1'),
      get('showcase?select=id,category,title,summary,problem,action,result,metrics,started_on,finished_on,link_url,sort,updated_at&order=sort.asc,finished_on.desc.nullsfirst&limit=200'),
    ]);
    return { profile: profile[0] || null, items };
  }

  const state = { cat: '전체', data: null };

  function renderProfile(p, items) {
    const name = (p && p.headline) || '결과물';
    document.title = (p && p.headline) || 'Home'; // 탭 제목에 성격을 드러내는 말은 넣지 않음
    $('logoName').textContent = name;
    $('headline').textContent = name;
    $('roleLine').textContent = (p && p.role_line) || '상업 결과물 모음';
    $('intro').textContent = (p && p.intro) || (items.length ? '' : '공개할 결과물을 준비하고 있습니다.');
    $('endName').textContent = p && p.headline ? p.headline : '';
    const hl = arr(p && p.highlights).filter((x) => x && x.label && x.value).slice(0, 8);
    const stats = hl.length ? hl : [{ label: '공개한 결과물', value: `${items.length}건` }, { label: '분야', value: `${new Set(items.map((w) => w.category)).size}개` }];
    $('stats').replaceChildren(...stats.map((x) => h('div', null, h('dt', null, x.label), h('dd', null, x.value))));
    const c = safeUrl(p && p.contact_url, true);
    $('contactBtn').hidden = !c; if (c) $('contactBtn').href = c;
    $('contactNote').textContent = c ? '아래 단추로 연락하실 수 있습니다.' : '문의 창구를 준비하고 있습니다.';
    const times = [p && p.updated_at, ...items.map((w) => w.updated_at)].filter(Boolean).sort();
    $('updatedAt').textContent = times.length ? `최근 업데이트 ${times[times.length - 1].slice(0, 10)}` : '';
  }

  function card(w) {
    const m = arr(w.metrics).filter((x) => x && x.label && x.value).slice(0, 3);
    return h('li', null, h('button', { class: 'wc', type: 'button', onclick: () => openDetail(w), 'aria-haspopup': 'dialog' },
      h('span', { class: 'cat' }, w.category),
      h('h4', null, w.title),
      w.summary ? h('p', null, w.summary) : null,
      m.length ? h('div', { class: 'pills' }, m.map((x) => h('span', null, x.label, h('b', null, x.value)))) : null,
      period(w) ? h('span', { class: 'when' }, period(w)) : null,
      h('span', { class: 'more' }, '자세히 보기 →')));
  }

  function renderList() {
    const items = state.data.items;
    const cats = ['전체', ...new Set(items.map((w) => w.category))];
    if (!cats.includes(state.cat)) state.cat = '전체';
    $('cats').hidden = cats.length <= 2;
    $('cats').replaceChildren(...cats.map((c) => h('button', { type: 'button', 'aria-pressed': c === state.cat ? 'true' : 'false', onclick: () => { state.cat = c; renderList(); } },
      c, h('span', null, c === '전체' ? items.length : items.filter((w) => w.category === c).length))));
    const shown = state.cat === '전체' ? items : items.filter((w) => w.category === state.cat);
    $('list').replaceChildren(...(shown.length ? shown.map(card) : [h('li', { style: 'grid-column:1/-1;display:block' }, h('div', { class: 'empty' }, '공개한 결과물이 아직 없습니다. 곧 채워집니다.'))]));
  }

  function renderHistory() {
    const by = new Map();
    for (const w of state.data.items) {
      const y = (w.finished_on || w.started_on || '').slice(0, 4);
      if (!y) continue;
      if (!by.has(y)) by.set(y, []);
      by.get(y).push(w);
    }
    const years = [...by.keys()].sort().reverse();
    $('hist').replaceChildren(...(years.length ? years.map((y) => h('li', null, h('p', { class: 'yr' }, y),
      h('ul', null, by.get(y).map((w) => h('li', null, h('button', { type: 'button', onclick: () => openDetail(w) }, w.title), h('small', null, w.finished_on ? '' : '진행 중')))))) : [h('li', null, h('p', { class: 'yr' }, '—'), h('ul', null, h('li', null, '아직 없습니다.')))]));
  }

  function openDetail(w) {
    $('dlgCat').textContent = w.category;
    $('dlgTitle').textContent = w.title;
    $('dlgWhen').textContent = period(w);
    $('dlgPills').replaceChildren(...arr(w.metrics).filter((x) => x && x.label && x.value).map((x) => h('span', null, x.label, h('b', null, x.value))));
    const rows = [['무엇이 문제였나', w.problem], ['무엇을 했나', w.action], ['무엇이 달라졌나', w.result]].filter((r) => r[1]);
    $('dlgRows').replaceChildren(...(rows.length ? rows : [['요약', w.summary || '자세한 내용을 준비하고 있습니다.']]).map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v))));
    const u = safeUrl(w.link_url, false);
    $('dlgLink').hidden = !u; if (u) $('dlgLink').href = u;
    const d = $('dlg');
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
  }
  $('dlgX').addEventListener('click', () => $('dlg').close());
  $('dlg').addEventListener('click', (e) => { if (e.target === $('dlg')) $('dlg').close(); });

  // 위쪽 진행 막대와 현재 마디 표시
  const links = [...document.querySelectorAll('.nav nav a')];
  function onScroll() {
    const d = document.documentElement; const m = d.scrollHeight - d.clientHeight;
    $('prog').style.transform = `scaleX(${m > 0 ? Math.min(1, d.scrollTop / m) : 0})`;
    let cur = null;
    for (const a of links) { const el = document.getElementById(a.getAttribute('href').slice(1)); if (el && el.getBoundingClientRect().top < 140) cur = a; }
    for (const a of links) if (a === cur) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
  }
  addEventListener('scroll', onScroll, { passive: true });

  (async () => {
    let data;
    try { data = await load(); } catch (e) { data = { profile: null, items: [], error: true }; }
    data.items = arr(data.items);
    state.data = data;
    $('demo').hidden = !data.demo;
    renderProfile(data.profile, data.items);
    renderList();
    renderHistory();
    if (data.error) $('list').replaceChildren(h('li', { style: 'grid-column:1/-1;display:block' }, h('div', { class: 'empty' }, '지금은 내용을 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.')));
    onScroll();
  })();
})();

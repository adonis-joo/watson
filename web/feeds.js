// 왓슨 슬랙·노션 목록 (2026-12-03) — 목록 화면(index.html)과 작전실(map.js)이 같이 씀
// - 데이터는 supabase-data.js 가 web_owner.slack / web_owner.notion 에서 읽어 data.slack / data.notion 에 넣습니다.
//   undefined = 아직 연결 전(예시 데이터) · null = 읽기 실패 · [] = 읽었지만 없음
// - 보안: 미리보기·제목은 글자로만 그립니다(textContent). 링크는 https:// 로 시작할 때만 겁니다.
// - 이 파일은 바깥으로 아무것도 보내지 않습니다. 외부 라이브러리 없음. CSP: script-src 'self' 로 읽힘.
(function () {
  'use strict';
  const KST = 9 * 3600000;
  const p2 = (n) => String(n).padStart(2, '0');
  const kstParts = (iso) => {
    const t = new Date(iso).getTime(); if (!Number.isFinite(t)) return null;
    const d = new Date(t + KST);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), hh: d.getUTCHours(), mm: d.getUTCMinutes() };
  };
  // MM/DD HH:mm (한국 시간)
  const stamp = (iso) => { const k = iso && kstParts(iso); return k ? `${p2(k.m)}/${p2(k.d)} ${p2(k.hh)}:${p2(k.mm)}` : ''; };
  const kstToday = (now = new Date()) => { const k = kstParts(now.toISOString()); return `${k.y}-${p2(k.m)}-${p2(k.d)}`; };
  const dayNum = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number); return Date.UTC(y, (m || 1) - 1, d || 1) / 86400000; };
  const safeUrl = (u) => (typeof u === 'string' && /^https:\/\//i.test(u) ? u : null);
  const str = (v) => (v == null ? '' : String(v));

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (const kid of kids.flat(Infinity)) {
      if (kid == null || kid === false) continue;
      el.append(kid instanceof Node ? kid : document.createTextNode(String(kid))); // 글자는 언제나 글자로
    }
    return el;
  }
  const card = (id, title, sub, ...body) => h('section', { class: 'card', id, 'aria-labelledby': id + '-h' },
    h('h2', { id: id + '-h' }, title), sub ? h('p', { class: 'sub' }, sub) : null, ...body);
  const empty = (t) => h('p', { class: 'empty' }, t);
  // 줄 전체를 링크로 (https 만). 아니면 그냥 상자
  const rowLink = (url, label, ...kids) => {
    const u = safeUrl(url);
    return u ? h('a', { class: 'feed-a', href: u, target: '_blank', rel: 'noopener noreferrer', 'aria-label': label }, ...kids) : h('div', { class: 'feed-a' }, ...kids);
  };
  const maxUpdated = (rows) => {
    let m = 0; for (const r of rows || []) { const t = new Date(r.updated_at).getTime(); if (t > m) m = t; }
    return m ? stamp(new Date(m).toISOString()) : null;
  };

  // ---------- 슬랙 ----------
  const SLACK_KIND = { mention: '나를 부른 글', dm: 'DM', request: '업무요청' };
  const SLACK_TAB = { mention: '나를 부른 글', dm: 'DM', request: '업무요청 채널' };
  const slackWho = (r) => {
    const ch = str(r.channel_name).trim(), who = str(r.sender_name).trim();
    if (r.kind === 'dm') return who || ch || 'DM';
    return [ch ? `#${ch.replace(/^#/, '')}` : '', who].filter(Boolean).join(' · ') || '슬랙';
  };
  function slackItems(rows, withKind) {
    return h('ul', { class: 'list feed' }, rows.map((r) => {
      const who = slackWho(r), when = stamp(r.posted_at), text = str(r.preview);
      return h('li', null, rowLink(r.permalink, `${when} ${who}: ${text} (슬랙에서 열기)`,
        h('div', { class: 'row' }, h('span', { class: 'time feed-time' }, when),
          h('div', { class: 'feed-main' },
            h('div', { class: 'meta feed-who' }, withKind ? h('span', { class: 'tag accent' }, SLACK_KIND[r.kind] || r.kind) : null, h('span', { class: 'feed-src' }, who)),
            h('div', { class: 'feed-text' }, text || '(내용 없음)')))));
    }));
  }
  const slackRows = (d, kind) => (Array.isArray(d && d.slack) ? d.slack : []).filter((r) => !kind || r.kind === kind)
    .sort((a, b) => new Date(b.posted_at) - new Date(a.posted_at));

  // ---------- 노션 ----------
  const NOTION_PICK = {
    assigned: (r) => r.role === 'assigned' || r.role === 'both',
    created: (r) => r.role === 'created' || r.role === 'both',
    edited: (r) => r.role === 'edited',
  };
  const NOTION_TAB = { assigned: '맡은 일', created: '내가 만든', edited: '최근 고친' };
  const ROLE = { assigned: '맡음', created: '만듦', both: '맡음·만듦', edited: '고침' };
  // 끝난 일(완료·Done 등)은 마감이 지나도 빨간 '지남'을 붙이지 않음
  const DONE = /(?<!미)완료|끝남|종료|닫힘|(?<!not )done|^complete|completed|closed|resolved/i;
  function dueChip(iso, today, status) {
    if (!iso) return null;
    const diff = dayNum(iso) - dayNum(today);
    const [, m, d] = String(iso).slice(0, 10).split('-');
    const label = `마감 ${m}/${d}`;
    if (DONE.test(str(status))) return h('span', { class: 'tag' }, label);
    if (diff < 0) return h('span', { class: 'tag warn' }, `${label} · 지남`);
    if (diff <= 2) return h('span', { class: 'tag amber' }, diff === 0 ? `${label} · 오늘` : `${label} · D-${diff}`);
    return h('span', { class: 'tag' }, `${label} · D-${diff}`);
  }
  function notionItems(rows, withRole, now) {
    const today = kstToday(now);
    return h('ul', { class: 'list feed' }, rows.map((r) => {
      const title = str(r.title).trim() || '(제목 없음)';
      return h('li', null, rowLink(r.url, `${title} (노션에서 열기)`,
        h('div', { class: 'title feed-title' }, title),
        h('div', { class: 'meta' },
          r.status ? h('span', { class: 'tag accent' }, str(r.status)) : null,
          dueChip(r.due_date, today, r.status),
          withRole ? h('span', { class: 'tag' }, ROLE[r.role] || str(r.role)) : null,
          r.parent_name ? h('span', null, str(r.parent_name)) : null,
          r.last_edited_at ? h('span', null, `고침 ${stamp(r.last_edited_at)}`) : null)));
    }));
  }
  const notionRows = (d, pick) => (Array.isArray(d && d.notion) ? d.notion : []).filter((r) => !pick || NOTION_PICK[pick](r))
    .sort((a, b) => new Date(b.last_edited_at) - new Date(a.last_edited_at));

  // ---------- 목록 화면 칸 ----------
  const SOON = {
    slack: ['슬랙', '주인님을 부른 글·DM·업무요청 채널 글을 모아 둘 자리입니다.', '서버가 15분마다 슬랙을 읽어 채웁니다(로그인한 주인 화면에서만 보임).'],
    notion: ['노션', '맡은 일·내가 만든 페이지·최근 고친 페이지를 모아 둘 자리입니다.', '서버가 15분마다 노션을 읽어 채웁니다(로그인한 주인 화면에서만 보임).'],
  };
  function notReady(id, which, raw) {
    const [title, what, how] = SOON[which];
    if (raw === null) return card(id, title, null, empty(`${title} 기록을 읽지 못했습니다. 잠시 뒤 ↻ 새로고침을 눌러 주세요.`));
    return card(id, title, null, h('div', { class: 'soon' }, h('span', { class: 'tag accent' }, '준비 중'), h('p', null, what), h('p', { class: 'sub' }, `채우는 방법: ${how}`)));
  }
  function sub(rows, count, extra) {
    const u = maxUpdated(rows);
    return `${count}건${extra ? ' · ' + extra : ''} · 최근 업데이트 ${u || '—'} (15분마다 새로 읽음)`;
  }
  // which: 'slack' | 'notion', part: slack kind 또는 notion pick
  function view(which, part, d, now = new Date()) {
    const id = `${which}-${part}`;
    if (which === 'slack') {
      if (!Array.isArray(d && d.slack)) return notReady(id, 'slack', d && d.slack);
      const rows = slackRows(d, part);
      return card(id, `슬랙 · ${SLACK_TAB[part] || part}`, sub(d.slack, rows.length, '최근 2~3일, 새 글이 위'),
        rows.length ? slackItems(rows, false) : empty('최근 2~3일 동안 여기에 들어온 글이 없습니다.'));
    }
    if (!Array.isArray(d && d.notion)) return notReady(id, 'notion', d && d.notion);
    const rows = notionRows(d, part);
    return card(id, `노션 · ${NOTION_TAB[part] || part}`, sub(d.notion, rows.length, '최근 고친 순'),
      rows.length ? notionItems(rows, part !== 'edited', now) : empty('해당하는 노션 페이지가 없습니다.'));
  }

  // ---------- 작전실 문서: 최근 n건 ----------
  // which: 'slack' | 'notion', part: (없음)=전체 또는 kind/pick
  function latest(which, part, d, n = 10, now = new Date()) {
    const src = d && d[which];
    if (!Array.isArray(src)) return h('p', { class: 'empty' }, src === null ? '기록을 읽지 못했습니다. 잠시 뒤 다시 불러 주세요.' : '아직 연결 전입니다. 로그인한 주인 화면에서 15분마다 채워집니다.');
    const rows = (which === 'slack' ? slackRows(d, part) : notionRows(d, part)).slice(0, n);
    const u = maxUpdated(src);
    return h('div', { class: 'feed-doc' },
      h('p', { class: 'sub' }, `최근 ${rows.length}건 · 최근 업데이트 ${u || '—'}`),
      rows.length ? (which === 'slack' ? slackItems(rows, !part) : notionItems(rows, true, now)) : h('p', { class: 'empty' }, '보여 드릴 것이 없습니다.'));
  }
  const title = (which, part) => (which === 'slack' ? (part ? `슬랙 · ${SLACK_TAB[part]}` : '슬랙') : (part ? `노션 · ${NOTION_TAB[part]}` : '노션'));

  globalThis.WatsonFeeds = { view, latest, title, stamp, safeUrl };
})();

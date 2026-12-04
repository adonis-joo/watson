// 수집기 요약 함수 시험: node collector/test.mjs
import assert from 'node:assert/strict';
import { kstDate, prodDate, addDay, planActual, quarters, issues, live, staff, planFor, rollPlan } from './lib.js';

let ok = 0;
const t = (name, fn) => { fn(); ok++; console.log('통과', name); };

t('한국 날짜', () => {
  assert.equal(kstDate(new Date('2026-12-03T14:59:00Z')), '2026-12-03');
  assert.equal(kstDate(new Date('2026-12-03T15:00:00Z')), '2026-12-04');
  assert.equal(kstDate(new Date('2026-12-03T15:00:00Z'), 1), '2026-12-05');
});

t('BOS 생산일: 07시 전은 전날', () => {
  const lc = { reset_at: '2026-12-02T21:50:00Z' };
  assert.equal(prodDate(lc, new Date('2026-12-03T15:05:00Z')), '2026-12-03'); // 12/4 00:05 KST
  assert.equal(prodDate(null, new Date('2026-12-03T15:05:00Z')), '2026-12-03');
  assert.equal(prodDate(null, new Date('2026-12-03T23:00:00Z')), '2026-12-04'); // 12/4 08:00 KST
  assert.equal(prodDate({ reset_at: '2026-12-03T21:50:00Z' }, new Date('2026-12-03T22:00:00Z')), '2026-12-04');
  assert.equal(addDay('2026-12-31', 1), '2027-01-01');
});

t('계획·실적 합치기 (같은 아이템 두 줄 합산)', () => {
  const r = planActual(
    [{ factory: '클린허브', plan: 100, items: [{ line: 'A', item: '스텐 식판', plan: 60 }, { line: 'B', item: '젓가락', plan: 40 }] }],
    { items: [{ factory: '클린허브', item: '스텐 식판', qty: 30 }, { factory: '클린허브', item: '스텐 식판', qty: 5 }, { factory: '광명D', item: '4찬', qty: 7 }] },
  );
  assert.equal(r.factories[0].actual, 35);
  assert.equal(r.factories[0].items[0].actual, 35);
  assert.equal(r.factories[1].factory, '광명D');
  assert.equal(r.factories[1].plan, null);
  assert.deepEqual(r.totals, { plan: 100, actual: 42 });
});

t('계획을 못 읽어도 실적은 남음', () => {
  const r = planActual([], { items: [{ factory: 'X', item: 'a', qty: 3 }] });
  assert.equal(r.totals.plan, null);
  assert.equal(r.totals.actual, 3);
});

t('쿼터: 그날만, 합계', () => {
  const r = quarters({ items: [
    { d: '2026-12-03', factory: 'F', q: '1쿼터', shift: '주간', qty: 2 },
    { d: '2026-12-03', factory: 'F', q: '1쿼터', shift: '주간', qty: 3 },
    { d: '2026-12-02', factory: 'F', q: '1쿼터', shift: '주간', qty: 9 },
  ] }, '2026-12-03');
  assert.deepEqual(r.rows, [{ factory: 'F', q: '1쿼터', shift: '주간', qty: 5 }]);
});

t('이슈: 개수만, 이슈 없음 제외, 글 내용 없음', () => {
  const r = issues({ rows: [
    { factory: 'F', line: 'L', issue_type: '설비', issue_note: '• 박OO님 체인 끊어짐', resolved_at: '', is_urgent: true },
    { factory: 'F', line: 'L', issue_type: '품질', issue_note: '• 이슈 없음.', resolved_at: '' },
    { factory: 'F', line: 'M', issue_type: '인원', issue_note: 'x', resolved_at: '2026-12-03 15:00' },
  ] });
  assert.equal(r.total, 2);
  assert.equal(r.open, 1);
  assert.equal(r.urgent, 1);
  assert.deepEqual(r.by_type, { 설비: 1, 인원: 1 });
  assert.ok(!JSON.stringify(r).includes('박OO'));
});

t('실시간 카운트', () => {
  const r = live({ lines: [{ line_id: 'a', today: 5, captured_at: 't', estimate: true }] });
  assert.deepEqual(r.lines[0], { line_id: 'a', today: 5, captured_at: 't', estimate: true });
});

t('CMS 인원: 날짜 거르기·취소 제외·단계', () => {
  const r = staff([
    { workDate: '2026-12-04', factory: '클린허브', shift: '주간', requiredCount: 11, contractorName: '가', rosterGender: { m: 3, f: 8 }, stage: { turn: 'wait', cells: { attendance: { label: '근무 전' } } }, cancel: null },
    { workDate: '2026-12-04', factory: '화성A', shift: '주간', requiredCount: 8, contractorName: '나', rosterGender: { m: 9, f: 0 }, stage: { turn: 'ours', activeCell: 'confirm', cells: {} }, cancel: null },
    { workDate: '2026-12-04', factory: '광명D', shift: '야간', requiredCount: 5, contractorName: '다', rosterGender: null, stage: { turn: 'theirs', activeCell: 'roster' }, cancel: { at: 'x' } },
    { workDate: '2026-11-01', factory: '광명D', shift: '야간', requiredCount: 5, stage: {} },
  ], ['2026-12-04']);
  assert.equal(r.days.length, 2);
  assert.equal(r.days[0].roster, 11);
  assert.equal(r.days[0].stage, '근무 전');
  assert.equal(r.days[1].stage, '뽀득 차례');
  assert.equal(r.days[1].step, '');
});

t('전날 계획 고르기·넘기기', () => {
  const p4 = { date: '2026-12-04', at: 'a', factories: [] }, p5 = { date: '2026-12-05', at: 'b', factories: [] };
  assert.equal(planFor('2026-12-04', p4, null), p4);
  assert.equal(planFor('2026-12-04', p5, p4), p4);
  assert.equal(planFor('2026-12-03', p5, p4), null);
  assert.deepEqual(rollPlan(p4, null, p5), { plan: p5, planPrev: p4 });   // 날짜 바뀜 → 옛 계획 보관
  const p4b = { ...p4, at: 'c' };
  assert.deepEqual(rollPlan(p4, null, p4b), { plan: p4b, planPrev: null }); // 같은 날 다시 읽음
  assert.deepEqual(rollPlan(p5, p4, { ...p5, at: 'd' }), { plan: { ...p5, at: 'd' }, planPrev: p4 }); // 보관본 유지
  assert.equal(addDay('2026-12-01', -1), '2026-11-30');
});

console.log(`모두 ${ok}개 통과`);

// 새 목소리 발음 다듬기 시험. 실행: node test/ko-norm-test.mjs
import assert from 'node:assert/strict';
import { koNormalize as k, sino, native } from '../web/tts/ko-norm.mjs';
let pass = 0; const ok = (name, fn) => { fn(); pass++; console.log('  통과', name); };
ok('한자어 숫자', () => { assert.equal(sino(0), '영'); assert.equal(sino(10), '십'); assert.equal(sino(1234), '천이백삼십사'); assert.equal(sino(10000), '만'); assert.equal(sino(25000), '이만오천'); assert.equal(sino(120000000), '일억이천만'); });
ok('고유어 숫자', () => { assert.equal(native(1), '한'); assert.equal(native(20), '스무'); assert.equal(native(14), '열네'); assert.equal(native(32), '서른두'); });
ok('시각·날짜', () => {
  assert.equal(k('12월 7일 14:30 회의'), '십이월 칠 일 열네 시 삼십 분 회의');
  assert.equal(k('6월 10일, 10월 3일'), '유월 십 일, 시월 삼 일');
  assert.equal(k('2026-12-08'), '이천이십육 년 십이월 팔 일');
  assert.equal(k('9:00에'), '아홉 시에');
});
ok('단위·퍼센트·범위', () => {
  assert.equal(k('생산 90%'), '생산 구십 퍼센트');
  assert.equal(k('3명, 12개, 2시간'), '세 명, 열두 개, 두 시간');
  assert.equal(k('1,234원'), '천이백삼십사 원');
  assert.equal(k('3~5건'), '삼 에서 오 건');
  assert.equal(k('가동률 87.5%'), '가동률 팔십칠점오 퍼센트');
});
ok('영어 약자·기호', () => {
  assert.equal(k('BOS 숫자와 CMS 인원'), '보스 숫자와 씨엠에스 인원');
  assert.equal(k('XYZ 라인'), '엑스와이지 라인');
  assert.equal(k('**중요** (확인 필요)'), '중요 확인 필요');
  assert.equal(k('일정 · 할 일 → 완료'), '일정, 할 일, 완료');
});
ok('숫자 없는 문장은 그대로', () => { assert.equal(k('주인님, 내일 회의는 없습니다.'), '주인님, 내일 회의는 없습니다.'); });
console.log(`\n발음 다듬기 시험 ${pass}개 통과`);

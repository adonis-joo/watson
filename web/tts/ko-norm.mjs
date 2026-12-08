// 새 목소리(Supertonic) 발음 다듬기 (2026-12-08): 읽기 전에 숫자·영어 약자·기호를 한국어 읽는 말로 바꿉니다.
//   예) "12월 7일 14:30 회의, 생산 90% (BOS)" → "십이월 칠 일 열네 시 삼십 분 회의, 생산 구십 퍼센트 보스"
//   모델이 숫자·영어·기호를 잘 못 읽어서 생기는 어색한 발음을 줄이는 것이 목적입니다. 글자는 밖으로 나가지 않습니다.

const DIG = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
const SMALL = ['', '십', '백', '천'];
const BIG = ['', '만', '억', '조'];

// 한자어 숫자: 1234 → 천이백삼십사, 0 → 영
export function sino(n) {
  n = Math.floor(Math.abs(n));
  if (n === 0) return '영';
  let out = '';
  for (let g = 0; n > 0 && g < BIG.length; g++, n = Math.floor(n / 10000)) {
    const part = n % 10000;
    if (!part) continue;
    let s = '';
    for (let i = 3; i >= 0; i--) {
      const d = Math.floor(part / 10 ** i) % 10;
      if (!d) continue;
      s += (d === 1 && i > 0 ? '' : DIG[d]) + SMALL[i];
    }
    if (g === 1 && part === 1) s = ''; // 10000 → 만 (일만 아님)
    out = s + BIG[g] + out;
  }
  return out;
}

// 고유어 숫자(시·개·명 등 앞): 1~99. 그 밖은 한자어로.
const ONES = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉'];
const TENS = ['', '열', '스물', '서른', '마흔', '쉰', '예순', '일흔', '여든', '아흔'];
export function native(n) {
  n = Math.floor(n);
  if (n < 1 || n > 99) return sino(n);
  if (n === 20) return '스무';
  return TENS[Math.floor(n / 10)] + ONES[n % 10];
}

const decimal = (s) => { const [a, b = ''] = s.split('.'); return sino(Number(a)) + (b ? `점${[...b].map((d) => (d === '0' ? '영' : DIG[+d])).join('')}` : ''); };

// 고유어로 읽는 단위
const NATIVE_UNITS = ['시간', '시', '개', '명', '번', '살', '가지', '군데', '마리', '사람', '잔', '병', '권', '장'];
// 영어 약자 읽기
const LETTERS = { A: '에이', B: '비', C: '씨', D: '디', E: '이', F: '에프', G: '지', H: '에이치', I: '아이', J: '제이', K: '케이', L: '엘', M: '엠', N: '엔', O: '오', P: '피', Q: '큐', R: '알', S: '에스', T: '티', U: '유', V: '브이', W: '더블유', X: '엑스', Y: '와이', Z: '지' };
const WORDS = { BOS: '보스', CMS: '씨엠에스', KPI: '케이피아이', OEE: '오이이', AI: '에이아이', DM: '디엠', PC: '피씨', API: '에이피아이', OK: '오케이', Watson: '왓슨', WATSON: '왓슨', Slack: '슬랙', Notion: '노션', Groq: '그록', Claude: '클로드' };

export function koNormalize(text) {
  let t = String(text || '');
  // 마크다운·기호
  t = t.replace(/[*_#`>|]+/g, ' ').replace(/[“”"]/g, '').replace(/[‘’]/g, "'");
  t = t.replace(/[()[\]{}]/g, ' ').replace(/[·•]/g, ', ').replace(/→|->|=>/g, ', ').replace(/…|\.{3,}/g, '. ');
  // 숫자 안의 쉼표(1,234) 지우기
  t = t.replace(/(\d),(?=\d{3}\b)/g, '$1');
  // 날짜·시각
  t = t.replace(/(\d{4})[-./](\d{1,2})[-./](\d{1,2})/g, (_, y, m, d) => `${y}년 ${+m}월 ${+d}일`);
  t = t.replace(/\b(\d{1,2}):(\d{2})\b/g, (_, h, m) => `${+h}시${+m ? ` ${+m}분` : ''}`);
  t = t.replace(/\b(\d{1,2})\/(\d{1,2})\b/g, (_, m, d) => `${+m}월 ${+d}일`);
  // 범위·부호
  t = t.replace(/(\d)\s*[~∼]\s*(?=\d)/g, '$1에서 ');
  t = t.replace(/(\d)\s*%/g, '$1 퍼센트').replace(/%/g, ' 퍼센트');
  t = t.replace(/(\d)\s*[x×]\s*(?=\d)/gi, '$1 곱하기 ');
  t = t.replace(/\+(?=\d)/g, '플러스 ').replace(/(^|\s)-(?=\d)/g, '$1마이너스 ');
  // 월 이름(6월·10월)
  t = t.replace(/(^|[^\d])(\d{1,2})\s*월/g, (_, p, m) => `${p}${+m === 6 ? '유' : +m === 10 ? '시' : sino(+m)}월`);
  // 고유어 단위 앞 숫자 (예: 3시 → 세 시, 12개 → 열두 개). '시'는 뒤에 '간' 아닌 경우만 — 시간은 따로.
  const unitRe = new RegExp(`(\\d+)\\s*(${NATIVE_UNITS.join('|')})`, 'g');
  t = t.replace(unitRe, (_, n, u) => `${native(+n)} ${u}`);
  // 영어 단어·약자
  t = t.replace(/[A-Za-z]+/g, (w) => {
    if (WORDS[w]) return WORDS[w];
    if (/^[A-Z]{2,6}$/.test(w)) return [...w].map((c) => LETTERS[c]).join('');
    return w;
  });
  // 남은 숫자(소수 포함)는 한자어로
  t = t.replace(/\d+(?:\.\d+)?/g, (s) => ` ${decimal(s)} `);
  return t.replace(/\s+([,.!?])/g, '$1').replace(/\s{2,}/g, ' ').trim();
}

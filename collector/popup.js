// 수집기 창: 열쇠 저장, 지금 보내기, 마지막 결과 보기
const $ = (id) => document.getElementById(id);
const WORD = { ok: '정상', login: '다시 로그인 필요', error: '읽기 실패' };

function line(label, value, good) {
  const d = document.createElement('div');
  d.append(label + ': ');
  const b = document.createElement('span');
  b.className = good ? 'ok' : 'bad';
  b.textContent = value;
  d.append(b);
  return d;
}

async function show() {
  const { last, token, plan } = await chrome.storage.local.get(['last', 'token', 'plan']);
  $('token').placeholder = token ? '저장됨 (바꿀 때만 넣으세요)' : '한 번만 넣으면 됩니다';
  const box = $('state');
  box.textContent = '';
  if (!last) { box.textContent = '아직 보낸 적이 없습니다.'; return; }
  const t = new Date(last.at).toLocaleString('ko-KR', { hour12: false });
  const head = document.createElement('div');
  head.textContent = `마지막: ${t}`;
  box.append(head,
    line('BOS', WORD[last.bos] || last.bos, last.bos === 'ok'),
    line('CMS', WORD[last.cms] || last.cms, last.cms === 'ok'),
    line('왓슨 전송', last.ok ? `성공 (저장 ${last.saved ?? 0}건)` : (last.error || '실패'), last.ok));
  const p = document.createElement('div');
  p.className = 'note';
  p.textContent = plan ? `계획 숫자 읽은 때: ${new Date(plan.at).toLocaleString('ko-KR', { hour12: false })}` : '계획 숫자를 아직 못 읽었습니다(1시간마다 BOS 창을 잠깐 열어 읽음).';
  box.append(p);
  if (last.bos === 'login' || last.cms === 'login') {
    const w = document.createElement('div');
    w.className = 'bad';
    w.textContent = '크롬에서 BOS·CMS에 다시 로그인해 주세요.';
    box.append(w);
  }
}

$('save').addEventListener('click', async () => {
  const v = $('token').value.trim();
  if (!v) return;
  await chrome.storage.local.set({ token: v });
  $('token').value = '';
  show();
});
$('now').addEventListener('click', async () => {
  $('state').textContent = '보내는 중… (계획 숫자를 읽느라 30초쯤 걸릴 수 있습니다)';
  await chrome.runtime.sendMessage({ type: 'collect-now' });
  show();
});
show();

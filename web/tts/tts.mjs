// 왓슨 '새 목소리' — Supertonic 3 (Supertone, 한국어 지원, 기기 안에서 만듦, 무료) (2026-12-07)
// - 평소엔 불러오지 않습니다. 주인님이 "새 목소리 켜"라고 하면 그때 map.js 가 이 파일을 불러옵니다.
// - 모델(약 400MB)은 처음 한 번 Hugging Face에서 받아 브라우저 저장소(Cache Storage)에 둡니다. 다음부터는 바로 씁니다.
// - 글자는 밖으로 나가지 않습니다(소리는 이 기기 안에서 만듦). 키·계정 필요 없음.
// - 모델 라이선스: OpenRAIL-M(Supertone). 코드: MIT. 실행기: ONNX Runtime Web(MIT, tts/ort/).

import { koNormalize } from './ko-norm.mjs?v=1'; // 숫자·영어 약자·기호를 한국어 읽는 말로 (2026-12-08 발음 다듬기)

const REV = 'aafc6e32416a594460b32413efc49d7fe4ce6d46'; // 공식 웹 예제가 고정해 둔 판
const HF = `https://huggingface.co/supertone-oss-archive/supertonic-3/resolve/${REV}`;
const CACHE = 'watson-tts-supertonic3';
const BASE = new URL('./', import.meta.url).href; // .../web/tts/
export const VOICES = ['M1', 'M2', 'M3', 'M4', 'M5', 'F1', 'F2', 'F3', 'F4', 'F5'];
const FILES = [
  ['onnx/duration_predictor.onnx', 3.7], ['onnx/text_encoder.onnx', 36.4],
  ['onnx/vector_estimator.onnx', 257], ['onnx/vocoder.onnx', 101],
];
export const TOTAL_MB = 398;

let tts = null, helper = null, loading = null, backend = '', styles = new Map();
let ctx = null, current = null, queueId = 0, speakingNow = false, busy = Promise.resolve();

function loadScript(src) {
  return new Promise((ok, no) => {
    if (globalThis.ort) { ok(); return; }
    const s = document.createElement('script'); s.src = src; s.onload = () => ok(); s.onerror = () => no(new Error('ort 불러오기 실패'));
    document.head.append(s);
  });
}

// 캐시에 있으면 꺼내고, 없으면 받아서 넣음. 받는 양을 onBytes로 알림.
async function getBuf(path, onBytes) {
  const url = `${HF}/${path}`;
  let cache = null;
  try { cache = await caches.open(CACHE); } catch { /* 저장소 못 쓰면 매번 받음 */ }
  if (cache) { const hit = await cache.match(url); if (hit) { const b = await hit.arrayBuffer(); onBytes(b.byteLength); return b; } }
  const r = await fetch(url, { mode: 'cors', credentials: 'omit' });
  if (!r.ok || !r.body) throw new Error(`모델 받기 실패 (${r.status}) ${path}`);
  const reader = r.body.getReader(); const parts = []; let n = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); n += value.byteLength; onBytes(value.byteLength); }
  const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.byteLength; }
  if (cache) { try { await cache.put(url, new Response(out.slice().buffer, { headers: { 'content-type': 'application/octet-stream' } })); } catch { /* 저장 공간 부족이면 다음에 다시 받음 */ } }
  return out.buffer;
}
async function getJson(path) { return JSON.parse(new TextDecoder().decode(await getBuf(path, () => {}))); }

async function makeSessions(bufs, eps) {
  const out = [];
  for (const b of bufs) out.push(await globalThis.ort.InferenceSession.create(new Uint8Array(b), { executionProviders: eps, graphOptimizationLevel: 'all' }));
  return out;
}

// progress(받은MB, 전체MB, 단계글)
export function load(progress = () => {}) {
  if (tts) return Promise.resolve(tts);
  if (loading) return loading;
  loading = (async () => {
    await loadScript(`${BASE}ort/ort.webgpu.min.js`);
    const ort = globalThis.ort;
    ort.env.wasm.wasmPaths = `${BASE}ort/`;
    ort.env.wasm.numThreads = 1; // 깃허브 페이지는 여러 스레드용 머리글을 못 붙임
    ort.env.wasm.proxy = false;
    helper = await import('./supertonic-helper.mjs?v=1');
    let got = 0; const tick = (b) => { got += b; progress(got / 1048576, TOTAL_MB, '모델 받는 중'); };
    const cfgs = await getJson('onnx/tts.json');
    const indexer = await getJson('onnx/unicode_indexer.json');
    const bufs = [];
    for (const [p] of FILES) bufs.push(await getBuf(p, tick));
    progress(TOTAL_MB, TOTAL_MB, '목소리 준비 중');
    let s;
    if (globalThis.navigator && navigator.gpu) { try { s = await makeSessions(bufs, ['webgpu']); backend = 'webgpu'; } catch { s = null; } }
    if (!s) { s = await makeSessions(bufs, ['wasm']); backend = 'wasm'; }
    bufs.length = 0;
    tts = new helper.TextToSpeech(cfgs, new helper.UnicodeProcessor(indexer), s[0], s[1], s[2], s[3]);
    return tts;
  })();
  loading.catch(() => { loading = null; });
  return loading;
}

async function style(name) {
  if (styles.has(name)) return styles.get(name);
  const j = await getJson(`voice_styles/${name}.json`);
  const ort = globalThis.ort;
  const t = (k) => new ort.Tensor('float32', new Float32Array(j[k].data.flat(Infinity)), j[k].dims);
  const st = new helper.Style(t('style_ttl'), t('style_dp'));
  styles.set(name, st);
  return st;
}

function play(wav, rate) {
  return new Promise((ok) => {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const buf = ctx.createBuffer(1, wav.length, rate); buf.copyToChannel(Float32Array.from(wav), 0);
    const src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination);
    current = src; src.onended = () => { if (current === src) current = null; ok(); };
    src.start();
  });
}

export function stop() { queueId++; speakingNow = false; if (current) { try { current.stop(); } catch { /* 이미 멈춤 */ } current = null; } }
export const ready = () => !!tts;
export const speaking = () => speakingNow;
export const info = () => ({ backend, ready: !!tts });

// 문장 단위로 만들고 바로바로 읽음(다음 문장은 읽는 동안 미리 만듦)
// steps: 소리 다듬는 횟수. 8 → 12 로 올려 발음을 또렷하게(2026-12-08, 문장당 만드는 시간 약 1.5배)
export async function speak(text, { voice = 'M1', speed = 1.0, steps = 12 } = {}) {
  stop();
  const id = queueId; const t = await load(); const st = await style(voice);
  const parts = koNormalize(text).split(/(?<=[^\d\s][.!?。])\s+/).map((x) => x.trim()).filter(Boolean);
  if (!parts.length) return;
  speakingNow = true;
  // 모델은 한 번에 한 문장만 만듦(2026-12-08 '튕김' 수정): 말이 연달아 오면 앞 말의 계산이 끝난 뒤 시작,
  // 멈춘 말의 남은 문장은 만들지 않음. 겹쳐 돌리면 그래픽 메모리가 터져 탭이 다시 열릴 수 있음.
  const make = (p) => { const run = busy.then(() => (id === queueId ? t.call(p, 'ko', st, steps, speed, 0.2) : null)); busy = run.catch(() => null); return run; };
  let next = make(parts[0]);
  for (let i = 0; i < parts.length; i++) {
    const got = await next;
    if (id !== queueId || !got) return;
    const { wav } = got;
    next = i + 1 < parts.length ? make(parts[i + 1]) : null;
    await play(wav, t.sampleRate);
    if (id !== queueId) return;
  }
  if (id === queueId) speakingNow = false;
}

// 저장해 둔 모델 지우기(브라우저 저장소만, 서버와 무관)
export async function forget() { stop(); tts = null; loading = null; styles.clear(); try { await caches.delete(CACHE); } catch { /* 없음 */ } }

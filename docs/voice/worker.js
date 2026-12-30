/* Makes speech on this device with Supertonic 2 (code MIT, voice model OpenRAIL-M), run by ONNX Runtime Web (MIT). Runs apart from the page so scrolling stays smooth. */
import * as ort from './ort.wasm.min.mjs';
import {spoken, breath} from './spoken.js';
const RATE = 44100, FRAME = 3072, STEPS = 6;
let M = null;
const F = (a, d) => new ort.Tensor('float32', a, d), file = f => new URL(f, import.meta.url).href;
async function load() {
  if (M) return M; ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = new URL('./', import.meta.url).href;
  const m = {}, get = async f => { const r = await fetch(file(f)); if (!r.ok) throw Error('missing ' + f); return r.arrayBuffer(); };
  for (const n of ['duration_predictor', 'text_encoder', 'vector_estimator', 'vocoder']) m[n] = await ort.InferenceSession.create(new Uint8Array(await get(n + '.onnx')), {executionProviders: ['wasm'], enableCpuMemArena: false});
  m.style = new Float32Array((await get('voices.bin')).slice(48)); m.n = m.style.length / 12928; m.letters = new Int32Array(await get('letters.bin')); return M = m;
}
/* Long sentences are read clause by clause: in one go the voice can skip words */
function clauses(t, max) {
  const out = [];
  while (t.length > max) {
    let cut = -1, best = 1e9; for (const m of t.matchAll(/[,;:.!?]["')]*\s/g)) { const at = m.index + m[0].length, d = Math.abs(at - Math.min(t.length / 2, max * .8)); if (at > 25 && t.length - at > 25 && at <= max && d < best) { best = d; cut = at; } }
    if (cut < 0) { cut = t.lastIndexOf(' ', max) + 1; if (cut < 40) break; }
    out.push(t.slice(0, cut).trim()); t = t.slice(cut);
  }
  return [...out, t];
}
async function speak(text, who, pace) {
  const parts = [];
  for (const c of clauses(spoken(text), 130)) {
    const twice = c.length < 40 && / /.test(c) && second(trim(await say(c + ' ' + c, who, pace)));
    parts.push(twice || trim(await say(c, who, pace)));
  }
  return wav(parts, breath(text));
}
/* The voice needs a run-up: a very short line comes out clearer when said twice, keeping the second take */
function second(a) {
  const W = RATE * .01 | 0, quiet = []; let run = 0, best = null;
  for (let i = 0; i + W <= a.length; i += W) { let top = 0; for (let k = i; k < i + W; k++) top = Math.max(top, Math.abs(a[k])); quiet.push(top < .012); }
  quiet.push(false);
  quiet.forEach((q, i) => { if (q) return run++; const mid = (i - run / 2) / quiet.length; if (run >= 7 && mid > .33 && mid < .67 && (!best || run > best.run)) best = {run, at: i}; run = 0; });
  return best && a.subarray(Math.max(0, best.at * W - RATE * .05 | 0));
}
async function say(text, who, pace) {
  const m = await load(), said = `<en>${text.normalize('NFKD')}</en>`;
  const ids = [...said].map(c => m.letters[c.codePointAt(0)] ?? -1).filter(v => v >= 0).map(BigInt), n = ids.length;
  const t = new ort.Tensor('int64', BigInt64Array.from(ids), [1, n]), tm = F(new Float32Array(n).fill(1), [1, 1, n]);
  const style = F(m.style.slice(who * 12800, (who + 1) * 12800), [1, 50, 256]), beat = F(m.style.slice(m.n * 12800 + who * 128, m.n * 12800 + (who + 1) * 128), [1, 8, 16]);
  const sec = (await m.duration_predictor.run({text_ids: t, style_dp: beat, text_mask: tm})).duration.data[0] / pace, L = Math.max(1, Math.ceil(sec * RATE / FRAME));
  const emb = (await m.text_encoder.run({text_ids: t, style_ttl: style, text_mask: tm})).text_emb;
  let s = 9308; const u = () => (s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff || 1e-9; // the same start each time keeps the voice steady
  const z = new Float32Array(144 * L); for (let i = 0; i < z.length; i++) z[i] = Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
  let x = F(z, [1, 144, L]); const lm = F(new Float32Array(L).fill(1), [1, 1, L]);
  for (let k = 0; k < STEPS; k++) x = (await m.vector_estimator.run({noisy_latent: x, text_emb: emb, style_ttl: style, latent_mask: lm, text_mask: tm, current_step: F(Float32Array.of(k), [1]), total_step: F(Float32Array.of(STEPS), [1])})).denoised_latent;
  return (await m.vocoder.run({latent: x})).wav_tts.data.slice(0, Math.floor(sec * RATE));
}
/* Trims dead air at both ends */
function trim(a) {
  let lo = 0, hi = a.length - 1; while (lo < hi && Math.abs(a[lo]) < .004) lo++; while (hi > lo && Math.abs(a[hi]) < .004) hi--;
  return a.subarray(Math.max(0, lo - RATE * .06 | 0), Math.min(a.length, hi + RATE * .08 | 0));
}
/* Joins the clauses, evens out loudness, adds the breath, and makes a WAV file */
function wav(parts, rest) {
  const GAP = RATE * .1 | 0, n = parts.reduce((k, p) => k + p.length, 0) + GAP * (parts.length - 1), a = new Float32Array(n), fade = RATE * .005; let at = 0;
  for (const p of parts) { for (let i = 0; i < p.length; i++) a[at + i] = p[i] * Math.min(1, i / fade, (p.length - i) / fade); at += p.length + GAP; }
  let sum = 0, c = 0, top = 1e-6; for (const x of a) { const v = Math.abs(x); if (v > .02) { sum += v * v; c++; } if (v > top) top = v; }
  const g = Math.min(.13 / Math.sqrt(sum / (c || 1) + 1e-9), 1.25 / top, 12), all = n + Math.round(rest * RATE), buf = new ArrayBuffer(44 + all * 2), d = new DataView(buf), out = new Int16Array(buf, 44);
  const str = (o, t) => [...t].forEach((ch, i) => d.setUint8(o + i, ch.charCodeAt(0)));
  str(0, 'RIFF'); d.setUint32(4, 36 + all * 2, true); str(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, RATE, true); d.setUint32(28, RATE * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); str(36, 'data'); d.setUint32(40, all * 2, true);
  for (let i = 0; i < n; i++) { const v = a[i] * g, q = Math.abs(v) > .8 ? Math.sign(v) * (.8 + .18 * Math.tanh((Math.abs(v) - .8) / .18)) : v; out[i] = q * 32767; }
  return {buf, sec: all / RATE};
}
onmessage = async ({data: {id, text, who, pace}}) => {
  try { if (text == null) { await load(); return postMessage({id}); } const t = performance.now(), r = await speak(text, who, pace); postMessage({id, ...r, ms: performance.now() - t}, [r.buf]); }
  catch (e) { postMessage({id, error: String(e?.message || e)}); }
};

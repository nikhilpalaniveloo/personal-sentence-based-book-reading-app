/* Turns the text of PDF pages into sentences. No DOM here, so it can be tested in Node. */
const BookText = (() => {
  const LIG = {'\uFB00':'ff','\uFB01':'fi','\uFB02':'fl','\uFB03':'ffi','\uFB04':'ffl','\uFB05':'st','\uFB06':'st'};
  const clean = s => s.replace(/[\uFB00-\uFB06]/g, c => LIG[c]).replace(/[\u0000-\u001f\u00a0]/g, ' ');
  const ENDS = /[.!?…:][)"'”’\]]*$/;

  // pdf.js text items -> lines of one page, in reading order
  function lines(items) {
    const out = []; let L = null;
    for (const it of items) {
      if (it.str === undefined) continue;
      const s = clean(it.str), x = it.transform[4], y = it.transform[5];
      const size = Math.hypot(it.transform[2], it.transform[3]) || it.height || 10;
      if (!s.trim()) { if (L && s) L.t += ' '; continue; }
      if (L && Math.abs(y - L.y) < .6 * Math.max(size, L.size) && x > L.x - 1) {
        if (size < .78 * L.size && /^\s*[\d*†‡]+\s*$/.test(s) && y > L.y + 1) continue; // footnote marker
        if (x - L.end > .16 * size && !/\s$/.test(L.t) && !/^\s/.test(s)) L.t += ' ';
        L.t += s; L.end = x + it.width;
        if (s.length > 2 && size > L.size) L.size = size;
      } else out.push(L = {t: s, x, y, size, end: x + it.width});
    }
    for (const l of out) l.t = l.t.replace(/\s+/g, ' ').trim();
    return out.filter(l => l.t);
  }

  // Running headers, footers and page numbers repeat at page edges: drop them
  function strip(pages) {
    const key = l => l.t.toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ');
    const number = l => /^[-–—\s|]*(page\s*)?(\d{1,4}|[ivxl]{1,7})[-–—\s|]*$/i.test(l.t);
    const edges = pages.map(p => {
      const s = [...p].sort((a, b) => b.y - a.y);
      return [s.slice(0, 2), s.slice(2).slice(-2).reverse()];
    });
    const seen = new Map();
    for (const e of edges) for (const k of new Set(e.flat().map(key))) seen.set(k, (seen.get(k) || 0) + 1);
    return pages.map((p, i) => {
      const body = p.map(l => l.size).sort((a, b) => a - b)[p.length >> 1] || 0; // larger type at the top is a chapter heading
      const gone = new Set();
      for (const side of edges[i]) for (const l of side) {
        if (number(l) || (l.t.length < 90 && l.size < 1.2 * body && seen.get(key(l)) >= 3)) gone.add(l); else break;
      }
      return p.filter(l => !gone.has(l));
    });
  }

  // Lines -> paragraphs that remember which page each part came from
  function paragraphs(pages) {
    const out = []; let P = null, prev = null;
    pages.forEach((p, n) => {
      const right = Math.max(...p.map(l => l.end)), gaps = [];
      for (let i = 1; i < p.length; i++) { const g = p[i-1].y - p[i].y; if (g > 0) gaps.push(g); }
      const gap = gaps.sort((a, b) => a - b)[gaps.length >> 1] || 0;
      p.forEach((l, i) => {
        let brk = !prev;
        if (prev) {
          const resized = Math.abs(l.size - prev.size) > .15 * prev.size;
          if (i) { const g = prev.y - l.y; brk = resized || (gap && g > 1.45 * gap); }
          else brk = resized || ENDS.test(prev.t) || !(prev.full || /^[a-z]/.test(l.t));
        }
        if (brk) out.push(P = {t: '', at: []});
        if (P.t) {
          if (/\u00ad$/.test(P.t) || (/\p{Ll}[-‐]$/u.test(P.t) && /^\p{Ll}/u.test(l.t))) P.t = P.t.slice(0, -1);
          else if (!/[—–]$/.test(P.t)) P.t += ' ';
        }
        P.at.push([P.t.length, n + 1]);
        P.t += l.t;
        prev = {...l, full: l.end > right - .15 * (right - l.x)};
      });
    });
    return out;
  }

  const ABBR = /(?:^|[\s("“‘])(?:Mr|Mrs|Ms|Dr|Prof|Rev|Gen|Col|Capt|Lt|Sgt|Sen|Gov|Hon|St|Mt|vs|viz|e\.g|i\.e|cf|al|No|Nos|Fig|Figs|Vol|Ch|Sec|Ed|Eds|pp?|ca|approx|[A-HJ-Z]|(?:[A-Z]\.)+[A-Z])\.\s*$/;
  const MAX = 320;
  function pieces(t) {
    let raw;
    if (typeof Intl !== 'undefined' && Intl.Segmenter) raw = [...new Intl.Segmenter('en', {granularity: 'sentence'}).segment(t)].map(s => s.segment);
    else raw = t.match(/[^.!?…]+(?:[.!?…]+[)"'”’\]]*\s*|$)/g) || [t];
    const out = [];
    for (const s of raw) {
      const last = out[out.length - 1];
      if (last !== undefined && (ABBR.test(last) || /^\s*\(?[\dIVXivx]{1,5}[.)]\s*$/.test(last) || /^[^\p{L}\d]*$/u.test(s) || /^\p{Ll}/u.test(s))) out[out.length - 1] += s;
      else out.push(s);
    }
    // A very long sentence is shown in parts, cut at a pause
    return out.flatMap(s => {
      const parts = [];
      while (s.length > MAX) {
        const head = s.slice(0, MAX); let cut = -1;
        for (const re of [/[;:—]\s?/g, /,["”’]?\s/g, /\s/g]) {
          for (const m of head.matchAll(re)) if (m.index > MAX * .4) cut = m.index + m[0].length;
          if (cut > 0) break;
        }
        if (cut < 0) cut = MAX;
        parts.push(s.slice(0, cut)); s = s.slice(cut);
      }
      return [...parts, s];
    });
  }

  function sentences(pages) {
    const s = [], p = [];
    for (const q of paragraphs(strip(pages))) {
      let off = 0;
      for (const piece of pieces(q.t)) {
        const start = off + (piece.length - piece.trimStart().length);
        const text = piece.replace(/\u00ad/g, '').replace(/(?:\s?\.){4,}/g, ' … ').replace(/\s+/g, ' ').trim();
        off += piece.length;
        if (!/[\p{L}\d]/u.test(text)) continue;
        let page = 1;
        for (const [o, n] of q.at) if (o <= start) page = n;
        s.push(text); p.push(page);
      }
    }
    return {s, p};
  }
  return {lines, sentences, pieces};
})();
if (typeof module !== 'undefined') module.exports = BookText;

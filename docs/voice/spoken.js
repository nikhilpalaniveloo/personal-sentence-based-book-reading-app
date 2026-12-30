/* Turns written text into what a person would say, and decides how long to breathe afterwards. */
const ROMAN = {I: 1, V: 5, X: 10, L: 50, C: 100};
const roman = r => [...r.toUpperCase()].reduce((n, c, i, a) => n + (ROMAN[c] < (ROMAN[a[i + 1]] || 0) ? -ROMAN[c] : ROMAN[c]), 0);
const TITLES = {Mr: 'Mister', Dr: 'Doctor', Prof: 'Professor', Rev: 'Reverend', Capt: 'Captain', Col: 'Colonel', Gen: 'General', Lt: 'Lieutenant', Sgt: 'Sergeant', Sen: 'Senator', Gov: 'Governor', Jr: 'Junior', Sr: 'Senior'};
const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '), TENS = '  twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
export function words(n) {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[n / 10 | 0] + (n % 10 ? '-' + ONES[n % 10] : '');
  if (n < 1000) return ONES[n / 100 | 0] + ' hundred' + (n % 100 ? ' and ' + words(n % 100) : '');
  for (const [v, w] of [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']]) if (n >= v) return words(Math.floor(n / v)) + ' ' + w + (n % v ? (n % v < 100 ? ' and ' : ' ') + words(n % v) : '');
}
const year = n => n % 1000 < 10 ? words(n) : words(n / 100 | 0) + ' ' + (n % 100 === 0 ? 'hundred' : n % 100 < 10 ? 'oh ' + words(n % 100) : words(n % 100));
const ORD = {one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth'};
const ordinal = n => words(n).replace(/[a-z]+$/, w => ORD[w] || (w.endsWith('y') ? w.slice(0, -1) + 'ieth' : w + 'th'));
const point = d => d.split('.').map((x, i) => i ? [...x].map(c => ONES[+c]).join(' ') : words(+x)).join(' point ');

const unmark = t => t.replace(/\[\s*\d+(?:\s*[,–-]\s*\d+)*\s*\]/g, '').replace(/([a-z][.,;!?"'”’)]+)\d{1,3}(?=\s|$)/g, '$1'); // footnote numbers

export function spoken(t) {
  t = unmark(t);
  t = t.normalize('NFC').replace(/[‘’`´]/g, "'").replace(/[“”«»„]/g, '"');
  if (t.length > 3 && t === t.toUpperCase() && /[A-Z]{3}/.test(t)) t = t.replace(/[A-Z][A-Z']+/g, (w, i, all) => /^[IVXLC]+$/.test(w) && /(CHAPTER|PART|BOOK|ACT|SCENE|VOLUME)\s+$/.test(all.slice(0, i)) ? w : w[0] + w.slice(1).toLowerCase()); // shouted headings
  t = t.replace(/\b(chapter|part|book|act|scene|volume|section)\s+([IVXLC]+)\b/gi, (m, a, r) => /^[ivxlc]+$/.test(r) && r.length < 2 ? m : a + ' ' + words(roman(r)));
  t = t.replace(/\b(Mr|Dr|Prof|Rev|Capt|Col|Gen|Lt|Sgt|Sen|Gov|Jr|Sr)\./g, (m, a) => TITLES[a]).replace(/\b(Mr|Dr)(?= [A-Z])/g, (m, a) => TITLES[a]).replace(/\bSt\.(?= [A-Z])/g, 'Saint').replace(/\bMs\./g, 'Miz');
  t = t.replace(/\be\.\s?g\.,?/gi, 'for example,').replace(/\bi\.\s?e\.,?/gi, 'that is,').replace(/\betc\.?(?=\W|$)/gi, m => 'et cetera' + (m.endsWith('.') ? '.' : '')).replace(/\bvs\.?(?=\s)/gi, 'versus').replace(/\bNo\.\s?(?=\d)/g, 'number ').replace(/\bpp?\.\s?(?=\d)/g, 'page ');
  t = t.replace(/\s*&\s*/g, ' and ').replace(/(\d)\s?%/g, '$1 percent').replace(/(\d)\s?°\s?([CF])?\b/g, (m, d, u) => d + ' degrees' + (u === 'C' ? ' Celsius' : u === 'F' ? ' Fahrenheit' : ''));
  t = t.replace(/(\d),(?=\d{3}\b)/g, '$1');
  t = t.replace(/([$£€])\s?(\d+)(?:\.(\d\d))?(\s(?:hundred|thousand|million|billion))?/g, (m, s, a, b, big) => { const u = {$: ['dollar', 'cent'], '£': ['pound', 'pence'], '€': ['euro', 'cent']}[s]; return words(+a) + (big || '') + ' ' + u[0] + (+a === 1 && !big ? '' : 's') + (+b ? ' and ' + words(+b) + ' ' + u[1] + (s === '£' || +b === 1 ? '' : 's') : ''); });
  t = t.replace(/\b(\d{1,2}):(\d\d)\b/g, (m, h, n) => words(+h) + (+n ? ' ' + (+n < 10 ? 'oh ' : '') + words(+n) : " o'clock")).replace(/\b(\d+)(?:st|nd|rd|th)\b/g, (m, n) => ordinal(+n)).replace(/\b(1[1-9]\d\d|20\d\d)s\b/g, (m, n) => year(+n).replace(/y$/, 'ies').replace(/(hundred|teen|ten|eleven|twelve)$/, '$1s'));
  t = t.replace(/\b(1[1-9]\d\d|20[1-9]\d)\b(?!\.\d)/g, (m, n) => year(+n)).replace(/\b\d+\.\d+\b/g, point).replace(/(\d)\s?[–-]\s?(?=\d)/g, '$1 to ').replace(/\b\d{1,12}\b/g, m => m.length > 1 && m[0] === '0' ? [...m].map(c => ONES[+c]).join(' ') : words(+m));
  t = t.replace(/\s*(?:—|–|--+)\s*/g, ', ').replace(/…/g, '...').replace(/[*_#|~^<>{}\\[\]]/g, ' ').replace(/\s*\/\s*/g, ' or ');
  t = t.replace(/^[\s,;:.]+/, '').replace(/,\s*(?=[,.;:!?])/g, '').replace(/\s+([,.;:!?])/g, '$1').replace(/\s+/g, ' ').trim();
  if (/,["']?$/.test(t)) t = t.replace(/,(["']?)$/, ',$1'); else if (!/[.!?;:]["')]*$/.test(t)) t += '.';
  return t;
}
/* Seconds of quiet after a sentence */
export function breath(t) {
  t = unmark(t).trim(); const end = t.replace(/["'”’)\]]+$/, '').slice(-1), quoted = /["”’]$/.test(t);
  if (!/[.!?…:;,—–-]/.test(end)) return t.length < 90 ? 1.1 : .1;                 // a heading, or part of a long sentence
  if (/[,;—–-]/.test(end)) return .16;
  if (end === '…' || /\.\.\.["”’]?$/.test(t)) return .75;
  if (/^(chapter|part|book|prologue|epilogue)\b/i.test(t) && t.length < 60) return 1.1;
  return quoted ? .4 : end === ':' ? .38 : t.length < 28 ? .42 : .5;
}

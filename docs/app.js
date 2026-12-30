{
const $ = id => document.getElementById(id), root = document.documentElement;
const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const k in props) k in e && k !== 'list' ? e[k] = props[k] : e.setAttribute(k, props[k]);
  e.append(...kids.filter(k => k != null)); return e;
};
const icon = d => { const t = h('template'); t.innerHTML = `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="${d}"/></svg>`; return t.content.firstChild; };
const PLUS = 'M12 4v16M4 12h16', MINUS = 'M4 12h16';
const pref = (k, v) => { try { if (v === undefined) return localStorage.getItem('lyric-' + k); localStorage.setItem('lyric-' + k, v); } catch { return null; } };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/* ---------- storage on this device ---------- */
const mem = {books: new Map, text: new Map, notes: new Map, dels: new Map};
let idb = null, durable = true;
const openIDB = () => new Promise(ok => {
  try {
    const r = indexedDB.open('lyric-reader', 1);
    r.onupgradeneeded = () => { for (const s in mem) r.result.createObjectStore(s, {keyPath: 'id'}); };
    r.onsuccess = () => ok(r.result); r.onerror = r.onblocked = () => ok(null);
    setTimeout(() => ok(null), 4000);
  } catch { ok(null); }
});
const tx = (store, mode, fn) => new Promise((ok, no) => {
  const t = idb.transaction(store, mode), r = fn(t.objectStore(store));
  t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error);
});
const save = async (store, v) => {
  if (store !== 'text' || !idb) mem[store].set(v.id, v);
  if (idb) try { await tx(store, 'readwrite', o => o.put(v)); } catch { mem[store].set(v.id, v); durable = false; where(); }
};
const drop = async (store, id) => { mem[store].delete(id); if (idb) try { await tx(store, 'readwrite', o => o.delete(id)); } catch {} };
const {books, notes, dels} = mem;

/* ---------- built-in guide ---------- */
const GUIDE = {
  id: 'guide', title: 'How to read here', pages: 4, added: 1, pos: 3, posAt: 1,
  cover: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 600"><path fill="#2447c9" d="M0 0h400v600H0z"/><g fill="#5a78e6"><path d="M40 90h230v34H40zM40 146h290v34H40z"/><path d="M40 380h270v34H40zM40 436h180v34H40z"/></g><path fill="#fff" d="M40 218h320v44H40zM40 282h210v44H40z"/><circle cx="322" cy="304" r="34" fill="#ffd23f"/><path d="M322 288v32M306 304h32" stroke="#14151a" stroke-width="7" stroke-linecap="round"/><text x="40" y="548" font-family="-apple-system,Helvetica,Arial" font-weight="700" font-size="30" fill="#fff">How to read here</text></svg>'),
};
const GUIDE_TEXT = [
  [1, 'This is a short guide, laid out like any book you add.'],
  [1, 'You read one sentence at a time.'],
  [1, 'The one you are on stands out, and the lines around it stay pale.'],
  [1, 'Scroll gently and the next sentence glides into place.'],
  [1, 'On a computer, the arrow keys move you one sentence at a time.'],
  [2, 'When a sentence is worth keeping, swipe it to the right.'],
  [2, 'A ring closes around a plus sign, and the sentence is copied to your notes.'],
  [2, 'Changed your mind?'],
  [2, 'Swipe it to the left, and the minus sign takes it out again.'],
  [2, 'Tap the play button at the top, and the book is read to you line by line.'],
  [3, 'Tap anywhere on the page to hide the menu, and your page number takes its place. Tap again to bring it back.'],
  [3, 'The circle at the top right fills as you get through the book.'],
  [3, 'Tap it to jump to another page, or tap the magnifying glass to search or scan a printed page.'],
  [3, 'On the library screen, the same progress is a bar under the cover.'],
  [4, 'To add a book, drop a PDF anywhere in the app or tap the tile with the plus.'],
  [4, 'Its first page becomes the cover.'],
  [4, 'If the first page is plain, hold the book down in your library and pick a better one.'],
  [4, 'Your saved sentences wait in Notes, grouped by book. Hold one and drop it on another to join them.'],
  [4, 'Now go and add something good.'],
];

const flat = c => { const g = h('canvas', {width: 24, height: 24}).getContext('2d'); g.drawImage(c, 0, 0, 24, 24); const p = g.getImageData(0, 0, 24, 24).data; let lo = 255, hi = 0; for (let i = 0; i < p.length; i += 4) { const v = (p[i] + p[i+1] + p[i+2]) / 3; lo = Math.min(lo, v); hi = Math.max(hi, v); } return hi - lo < 12; };

/* ---------- small UI helpers ---------- */
let toastT;
function toast(msg, act, fn) {
  const t = $('toast'), b = t.lastElementChild; t.firstElementChild.textContent = msg; b.hidden = !act; b.textContent = act || ''; b.onclick = () => { t.hidden = true; fn(); };
  t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, act ? 5000 : 3500);
}
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', e => { if ((e.target === d && d.id !== 'busy') || e.target.closest('[data-close]')) d.close(); });
$('busy').addEventListener('cancel', e => e.preventDefault());

const shelf = () => [...books.values()].sort((a, b) => Math.max(b.posAt || 0, b.added) - Math.max(a.posAt || 0, a.added));
const current = () => books.get(pref('book')) || shelf()[0];
const pct = b => b.n > 1 ? Math.round(b.pos / (b.n - 1) * 100) : 0;
const notesOf = id => [...notes.values()].filter(n => n.book === id).sort((a, b) => a.i - b.i);
// Notes that were joined share a `g`. Each sentence stays its own note underneath, so it can always be separated again.
const bundles = list => { const m = new Map; for (const n of list) { const k = n.g ? n.book + ' ' + n.g : n.id; m.has(k) ? m.get(k).push(n) : m.set(k, [n]); } return [...m.values()].map(v => v.sort((a, b) => a.i - b.i)); };
const bundleOf = n => n.g ? notesOf(n.book).filter(x => x.g === n.g) : [n];
const noteCount = id => plural(bundles(notesOf(id)).length, 'note');
const cover = (b, fn, label) => h(fn ? 'button' : 'div', fn ? {className: 'cover', onclick: fn, 'aria-label': label || b.title} : {className: 'cover'}, h('img', {src: b.cover, alt: fn ? '' : 'Cover of ' + b.title, draggable: false}));

/* ---------- library ---------- */
const read = id => { pref('book', id); if (location.hash === '#read') route(); else location.hash = 'read'; };
const WEB = 'web' in root.dataset; // the stand-alone web app, outside Claude
function where() {
  $('backup').hidden = !(WEB || files) || ![...books.keys()].some(k => k !== 'guide');
  if (WEB && durable) { $('where').textContent = 'Books, progress and notes are kept on this device only. Save a backup now and then so you never lose them.'; return; }
  $('where').textContent = !durable ? 'This browser is not letting the app save, so books may be gone when you close it.'
    : sync === 'on' ? 'Books, progress and notes are saved privately to your account and follow you to your other devices.'
    : sync === 'wait' ? 'Checking for your saved books…' : 'Books, progress and notes are saved in this browser, on this device.';
}
async function library() {
  const b = current();
  const add = () => $('pdf').click(), hero = $('hero');
  if (!b) hero.replaceChildren(h('div', {className: 'none'}, h('div', {}, h('blockquote', {}, 'Your shelf is empty'), h('p', {}, 'Drop a PDF anywhere here to start.'), h('button', {className: 'fill', onclick: add}, 'Add a book'))));
  else {
    const q = h('blockquote', {}, b.last || '');
    hero.replaceChildren(h('div', {}, holdable(cover(b, () => read(b.id), 'Continue ' + b.title), b), h('div', {}, q, h('p', {}, `Page ${b.page || 1} of ${b.pages}`), h('button', {className: 'fill', onclick: () => read(b.id)}, b.pos ? 'Continue reading' : 'Start reading'))));
  }
  $('shelf').replaceChildren(...shelf().map(b => h('div', {},
    holdable(cover(b, () => read(b.id), `${b.title}, ${pct(b)}% read`), b),
    h('div', {className: 'under'}, h('div', {className: 'bar'}, h('i', {style: `width:${pct(b)}%`})), h('span', {}, pct(b) + '%')))),
    h('div', {}, h('button', {className: 'add', onclick: add}, icon(PLUS), 'Add a book')));
  where();
}
const btn = (t, f, c = 'ghost') => h('button', {className: c, onclick: f}, t);
const ICONS = {
  photo: 'M6 5h12a3 3 0 013 3v8a3 3 0 01-3 3H6a3 3 0 01-3-3V8a3 3 0 013-3zM4 17l5-4 3.5 2.5L16 12l5 4.5M8.5 9.5v.01',
  share: 'M8 9H7a2 2 0 00-2 2v8a2 2 0 002 2h10a2 2 0 002-2v-8a2 2 0 00-2-2h-1M12 15V3M8.5 6L12 2.7 15.5 6',
  again: 'M4 5v5h5M4.6 14.5A8 8 0 106 6.8L4 10',
  bin: 'M4 6.5h16M9 6.5V4.8A1.3 1.3 0 0110.3 3.5h3.4A1.3 1.3 0 0115 4.8v1.7M6 6.5l.9 12.7A2 2 0 008.9 21h6.2a2 2 0 002-1.8L18 6.5M10 10.5v6.5M14 10.5v6.5',
  no: 'M6 6l12 12M18 6L6 18',
};
/* Like holding an app on iPhone: the cover lifts and its menu opens under it */
function menu(b, el) {
  const k = notesOf(b.id).length, m = $('menu'), c = $('menuC'), l = $('menuL');
  const row = (i, t, f, cls = '') => h('button', {className: 'row1 ' + cls, onclick: f}, icon(ICONS[i]), t), item = (i, t, f, cls) => row(i, t, () => { m.close(); f(); }, cls);
  $('menuI').src = b.cover; m.setAttribute('aria-label', b.title);
  l.replaceChildren(
    item('photo', 'Change cover', () => coverSheet(b)),
    ...(b.id === 'guide' ? [] : [item('share', 'Share book', () => shareSheet(b))]),
    item('again', 'Start over', () => { setPos(b, 0); library(); }),
    row('bin', 'Remove from library', () => { l.replaceChildren(item('bin', k ? `Remove book and ${noteCount(b.id)}` : 'Yes, remove it', () => removeBook(b), 'warn'), item('no', 'Keep it', () => {})); l.firstChild.focus({preventScroll: true}); }, 'warn'));
  if (m.open) return; m.showModal();
  const r = el.getBoundingClientRect(), W = innerWidth, H = innerHeight, gap = 16, lh = l.offsetHeight, lw = l.offsetWidth;
  const w = Math.min(r.width, (H - lh - gap - 40) / 1.5), ch = w * 1.5, top = Math.max(20, Math.min(r.top, H - 16 - lh - gap - ch)), left = r.left + (r.width - w) / 2;
  Object.assign(c.style, {width: w + 'px', left: left + 'px', top: top + 'px'});
  Object.assign(l.style, {left: Math.max(12, Math.min(left, W - lw - 12)) + 'px', top: top + ch + gap + 'px'});
  if (!still.matches) c.animate([{transform: `translate(${r.left - left}px,${r.top - top}px) scale(${r.width / w})`, transformOrigin: '0 0'}, {transform: 'none', transformOrigin: '0 0'}], {duration: 320, easing: 'cubic-bezier(.2,1.1,.4,1)'});
}
/* Hold a cover (or right-click it) for its menu; a plain tap still opens the book */
function holdable(el, b) {
  let t, x, y, fired = false; const off = () => { clearTimeout(t); el.classList.remove('held'); };
  const fire = () => { off(); fired = true; menu(b, el); };
  el.addEventListener('pointerdown', e => { fired = false; if (e.button) return; x = e.clientX; y = e.clientY; clearTimeout(t); t = setTimeout(() => { el.classList.add('held'); t = setTimeout(fire, 130); }, 380); });
  el.addEventListener('pointermove', e => { if (Math.hypot(e.clientX - x, e.clientY - y) > 10) off(); });
  for (const n of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(n, off);
  el.addEventListener('contextmenu', e => { e.preventDefault(); if (!fired) fire(); });
  el.addEventListener('click', e => { if (fired) { fired = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  return el;
}

/* ---------- sharing one book by link ---------- */
const APP = ''; // only used inside Claude
let store = null, me = null; // set by connect(); store also works for people who can only read
const sharedDoc = id => store.doc('shared/' + id);
let files = null; // Claude's way to hand over a file
async function handOver(name, text) {
  if (!WEB) return files.save({filename: name, data: text});
  const f = new File([text], name, {type: 'application/json'});
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({files: [f]})) return navigator.share({files: [f]});
  const a = h('a', {href: URL.createObjectURL(f), download: name}); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const tidy = t => t.replace(/[^\p{L}\d ]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Book';
async function pack(b, all) {
  const t = await textOf(b); if (!t) throw Error('no text');
  const {id, title, pages, cover, added} = b, o = {id, title, pages, cover, s: t.s, p: t.p};
  return all ? {...o, added, orig: b.orig || '', coverAt: b.coverAt || 1, pos: b.pos, posAt: b.posAt || 0, notes: notesOf(id).map(({i, text, page, mine, at, g}) => ({i, text, page, mine, at, g}))} : o;
}
/* One file with one book to send, or with everything as a backup */
async function fileSheet(list, all) {
  const say = (t, m, ...btns) => { $('shareT').textContent = t; $('shareM').textContent = m; $('shareL').hidden = true; $('shareA').replaceChildren(...btns); }, close = t => btn(t, () => $('share').close());
  $('shareI').src = list[0].cover; say(all ? 'Save a backup' : 'Share book', 'Getting the file ready…', close('Cancel')); $('share').showModal();
  let text; try { const out = []; for (const b of list) out.push(await pack(b, all)); text = JSON.stringify({app: 'lyric-reader', v: 1, books: out}); }
  catch (e) { console.warn(e); return say('That did not work', 'One of the books could not be read. Open it once, then try again.', close('Close')); }
  const name = all ? `Reader backup ${new Date().toLocaleDateString('en-CA')}.json` : tidy(list[0].title) + '.json';
  say(all ? 'Your backup is ready' : 'Ready to send', all ? `${plural(list.length, 'book')} with your notes and progress. Keep the file somewhere safe, such as Files or iCloud Drive.` : 'They open their own reader, tap Add a book and choose this file. Your notes stay private.',
    btn(all ? 'Save the file' : 'Send the file', async () => { try { await handOver(name, text); $('share').close(); if (all) toast('Backup saved'); } catch (e) { if (e?.name === 'AbortError' || e?.code === 'declined') return; console.warn(e); $('shareM').textContent = 'The file could not be saved here. Try again, or open the app on a computer.'; } }, 'fill'), close('Cancel'));
}
$('backup').onclick = () => fileSheet(shelf().filter(b => b.id !== 'guide'), true);
async function unpack(file) {
  let d; try { d = JSON.parse(await file.text()); } catch { throw Error('file'); }
  if (d?.app !== 'lyric-reader' || !Array.isArray(d.books)) throw Error('file');
  let fresh = 0, extra = 0; const num = (v, or = 0) => Number.isFinite(v) ? v : or, pic = v => typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(v);
  for (const x of d.books) {
    if (!/^\w{1,60}$/.test(x.id) || x.id === 'guide' || !Array.isArray(x.s) || !x.s.length || x.s.length !== x.p?.length || !pic(x.cover)) continue;
    const s = x.s.map(String), p = x.p.map(v => num(v, 1)); let b = books.get(x.id);
    if (!b) {
      b = {id: x.id, title: String(x.title || 'Book').slice(0, 200), pages: num(x.pages, 1), n: s.length, added: num(x.added, Date.now()), coverAt: num(x.coverAt, 1), cover: x.cover, orig: pic(x.orig) ? x.orig : '', pos: 0, posAt: 0, page: p[0], last: s[0], chunks: chunk({s, p}).length};
      await drop('dels', 'b-' + b.id); await save('text', {id: b.id, s, p}); fresh++;
    }
    const at = Math.min(s.length - 1, Math.max(0, num(x.pos) | 0)); if (num(x.posAt) > (b.posAt || 0) && b.n === s.length) Object.assign(b, {pos: at, posAt: x.posAt, page: p[at], last: s[at]});
    await save('books', b); pushBook(b, true);
    for (const n of Array.isArray(x.notes) ? x.notes : []) { const id = b.id + '-' + (n.i | 0), old = notes.get(id); if (old && old.at >= num(n.at)) continue; putNote({id, book: b.id, i: n.i | 0, text: String(n.text), page: num(n.page, 1), mine: String(n.mine || ''), at: num(n.at, Date.now()), ...(/^[\w-]{1,90}$/.test(n.g) ? {g: n.g} : {})}); extra++; }
    pref('book', b.id);
  }
  return fresh ? `Added ${plural(fresh, 'book')}${extra ? ` and ${plural(extra, 'note')}` : ''}` : extra ? `Brought in ${plural(extra, 'note')}` : 'You already have everything in that file';
}
async function shareSheet(b) {
  if (WEB) return fileSheet([b], false);
  const say = (t, m, ...btns) => { $('shareT').textContent = t; $('shareM').textContent = m; $('shareL').hidden = true; $('shareA').replaceChildren(...btns); };
  const close = t => btn(t, () => $('share').close());
  $('shareI').src = b.cover; $('share').showModal();
  if (!store || !me) return say('Sharing is not available', 'Open the app signed in to Claude to share a book.', close('Close'));
  const ready = () => {
    say('Your link is ready', 'They also need access to the app itself. Use the Share button in your library for that.',
      btn('Copy link', async () => { try { await navigator.clipboard.writeText($('shareL').value); toast('Link copied'); $('share').close(); } catch { $('shareL').select(); $('shareM').textContent = 'Press and hold the link to copy it.'; } }, 'fill'),
      btn('Stop sharing', async () => { say('Stopping…', ''); try { await unshare(b); $('share').close(); toast('The link no longer works'); } catch { say('That did not work', 'Check your connection and try again.', close('Close')); } }),
      close('Done'));
    $('shareL').value = `${APP}#get-${b.id}`; $('shareL').hidden = false;
  };
  const make = async () => {
    say('Making the link…', 'This can take a moment for a long book.');
    try {
      const t = await textOf(b); if (!t) throw Error('no text'); const parts = chunk(t);
      for (const c of parts) await store.doc(`shared/${b.id}/text/${c.k}`).set(c);
      await sharedDoc(b.id).set({id: b.id, title: b.title, pages: b.pages, n: b.n, chunks: parts.length, cover: b.cover, by: me}); ready();
    } catch (e) { console.warn('share', e); say('That did not work', e?.code === 'invalid_argument' ? 'Only the person who owns this app can share books from it.' : e?.code === 'quota_exceeded' ? 'Your storage is full. Remove a book and try again.' : 'Check your connection and try again.', close('Close')); }
  };
  say('Share book', 'Checking…', close('Cancel'));
  let d; try { d = (await sharedDoc(b.id).get()).data(); } catch {}
  if (!$('share').open) return;
  if (d?.by === me) return ready();
  say('Share book', 'Makes a link to this book and its cover. Your notes and progress stay private.', btn('Create link', make, 'fill'), close('Cancel'));
}
async function unshare(b) {
  const d = (await sharedDoc(b.id).get()).data(); if (!d || d.by !== me) return;
  await sharedDoc(b.id).delete(); for (let k = 0; k < d.chunks; k++) await store.doc(`shared/${b.id}/text/${k}`).delete();
}
let wanted = null;
async function receive() { // someone opened a book link
  const id = wanted; if (!id || sync === 'wait') return; wanted = null;
  if (books.has(id)) { read(id); return toast('You already have this book'); }
  if (!store) return toast('Sign in to Claude to get this book');
  let d; try { d = (await sharedDoc(id).get()).data(); } catch {}
  if (!d || !/^data:image\//.test(d.cover)) return toast('That book is no longer shared');
  const close = () => $('share').close();
  $('shareI').src = d.cover; $('shareT').textContent = 'A book for you'; $('shareM').textContent = `${plural(+d.pages || 1, 'page')}. It goes on your own shelf.`; $('shareL').hidden = true;
  $('shareA').replaceChildren(btn('Add to my library', async () => {
    $('shareA').replaceChildren(); $('shareM').textContent = 'Adding…';
    try {
      const parts = (await store.collection(`shared/${id}/text`).get()).docs.map(x => x.data()).sort((x, y) => x.k - y.k); if (!parts.length || parts.length !== d.chunks) throw Error('parts');
      const s = parts.flatMap(x => x.s), p = parts.flatMap(x => x.p), b = {id, title: String(d.title), pages: d.pages, n: s.length, added: Date.now(), coverAt: 1, pos: 0, posAt: 0, page: p[0], last: s[0], chunks: parts.length, cover: d.cover};
      await drop('dels', 'b-' + id); await save('text', {id, s, p}); await save('books', b); pref('book', id); pushBook(b, true); close(); library(); toast('Added to your books');
    } catch (e) { console.warn(e); $('shareM').textContent = 'That did not work. Check your connection and open the link again.'; $('shareA').replaceChildren(btn('Close', close)); }
  }, 'fill'), btn('Not now', close));
  $('share').showModal();
}

/* Changing a cover. The page cannot load pictures from other sites, so they come in by paste, drop or file. */
const art = {b: null, cover: null, orig: false};
const TIP = 'Find one on Google, copy it, then paste it here.';
const artLink = () => $('artG').href = 'https://www.google.com/search?udm=2&q=' + encodeURIComponent($('artQ').value.trim() + ' book cover');
function artShow(cover, orig, msg) { art.cover = cover; art.orig = orig; $('artI').src = cover || art.b.cover; $('artS').disabled = !cover; $('artM').textContent = msg; $('artO').hidden = orig || !art.b.orig || art.b.orig === art.b.cover && !cover; }
function coverSheet(b) {
  art.b = b; $('artQ').value = b.title.replace(/[_]+/g, ' ').slice(0, 90); artLink(); $('artP').replaceChildren();
  $('artP').dataset.hint = matchMedia('(pointer:coarse)').matches ? 'Hold here to paste' : 'Paste or drop a picture';
  artShow(null, false, TIP); $('art').showModal();
}
async function artTake(f) {
  if (!f) return; const b = art.b, url = URL.createObjectURL(f);
  try { const im = new Image; im.src = url; await im.decode(); if ($('art').open && art.b === b) artShow(shrink(im, im.naturalWidth, im.naturalHeight, 100000).cover, false, im.naturalWidth < 200 ? 'This one is small and may look blurry.' : 'Here’s how it will look.'); }
  catch { $('artM').textContent = 'That picture could not be opened. Try another one.'; }
  URL.revokeObjectURL(url);
}
const picture = d => [...(d?.files || [])].find(f => f.type.startsWith('image/'));
const NOPIC = 'That was a link, not the picture. Hold the picture and choose Copy, or save it to your photos.';
$('artQ').oninput = artLink; $('artQ').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('artG').click(); } };
$('artP').addEventListener('beforeinput', e => { if (!e.inputType.includes('Paste')) e.preventDefault(); });
$('artP').addEventListener('input', () => { // browsers that insert the picture instead of handing it over
  const im = $('artP').querySelector('img'), src = im?.src || ''; $('artP').replaceChildren();
  if (/^data:image/.test(src)) { const [m, d] = src.split(','); artTake(new Blob([Uint8Array.from(atob(d), c => c.charCodeAt(0))], {type: m.slice(5).split(';')[0]})); } else if (/^blob:/.test(src)) fetch(src).then(r => r.blob()).then(artTake, () => $('artM').textContent = NOPIC); else $('artM').textContent = NOPIC;
});
$('art').addEventListener('paste', e => { const f = picture(e.clipboardData); if (f) { e.preventDefault(); artTake(f); } else if (e.target.id !== 'artQ' && !/blob:|data:image/.test(e.clipboardData?.getData('text/html') || '') && e.clipboardData?.types.length) { e.preventDefault(); $('artM').textContent = NOPIC; } });
$('art').addEventListener('dragover', e => e.preventDefault());
$('art').addEventListener('drop', e => { e.preventDefault(); e.stopPropagation(); depth = 0; const f = picture(e.dataTransfer); f ? artTake(f) : $('artM').textContent = NOPIC; });
$('artF').onclick = () => $('img').click();
$('img').onchange = e => { const f = e.target.files[0]; e.target.value = ''; artTake(f); };
$('artO').onclick = () => artShow(art.b.orig, true, 'This is the cover from the PDF.');
$('artS').onclick = async () => {
  const b = books.get(art.b.id); $('art').close(); if (!b || !art.cover) return;
  if (!b.orig && (b.coverAt || 1) === 1) b.orig = b.cover; // keep the PDF's own cover to go back to
  b.cover = art.cover; b.coverAt = Date.now(); await save('books', b); pushBook(b); library(); toast('Cover changed');
};
function shrink(src, w, hh, max = 150000) {
  const k = Math.min(1, 480 / w), c = h('canvas', {width: Math.round(w * k), height: Math.round(hh * k)}), g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(src, 0, 0, c.width, c.height);
  let q = .84, u; do u = c.toDataURL('image/jpeg', q); while (u.length > max && (q -= .14) > .2);
  return {cover: u};
}
async function removeBook(b) {
  const ns = notesOf(b.id); if (store && me && b.id !== 'guide') unshare(b).catch(() => {});
  if (b.id === 'guide') pref('guide-gone', 1);
  else { await save('dels', {id: 'b-' + b.id, chunks: b.chunks || 0}); }
  for (const n of ns) { await save('dels', {id: 'n-' + n.id}); await drop('notes', n.id); }
  dirty.delete(b.id); pref('pos-' + b.id, '');
  await drop('books', b.id); await drop('text', b.id); if (R.id === b.id) R.id = null;
  flushDels(); library(); toast('Book removed');
}

/* ---------- adding PDFs ---------- */
let lib;
const pdfjs = () => lib ||= new Promise((ok, no) => {
  const s = h('script', {src: 'pdf.min.js'});
  s.onload = () => { pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.js', document.baseURI).href; ok(pdfjsLib); };
  s.onerror = () => { lib = null; no(Error('load')); }; document.head.append(s);
});
const busy = (p, f) => { $('busyP').textContent = p; $('busyB').style.width = f * 100 + '%'; };
async function addPdf(file) {
  busy(file.name, 0);
  const buf = await file.arrayBuffer();
  let id; try { id = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].slice(0, 10).map(v => v.toString(16).padStart(2, '0')).join(''); } catch { id = 'f' + file.size + file.name.replace(/[^a-z0-9]/gi, '').slice(0, 24); }
  if (books.has(id)) { pref('book', id); return 'have'; }
  const pj = await pdfjs(), task = pj.getDocument({data: buf, isEvalSupported: false}), doc = await task.promise;
  try {
    const canvas = h('canvas');
    for (let n = 1; n <= Math.min(3, doc.numPages); n++) {
      const pg = await doc.getPage(n), v = pg.getViewport({scale: 1}), vp = pg.getViewport({scale: 720 / v.width});
      canvas.width = vp.width; canvas.height = vp.height;
      try { await pg.render({canvasContext: canvas.getContext('2d'), viewport: vp}).promise; } catch { continue; }
      if (!flat(canvas)) break;
    }
    const art = shrink(canvas, canvas.width, canvas.height), pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const pg = await doc.getPage(n); pages.push(BookText.lines((await pg.getTextContent()).items)); pg.cleanup();
      if (n % 4 === 0 || n === doc.numPages) busy(`Reading page ${n} of ${doc.numPages}`, n / doc.numPages);
    }
    const {s, p} = BookText.sentences(pages);
    if (s.join('').length < Math.max(40, doc.numPages * 12)) throw Error('scan');
    let title = ''; try { title = ((await doc.getMetadata()).info.Title || '').trim(); } catch {}
    if (title.length < 3 || /untitled|\.(docx?|indd|pdf|qxd)$/i.test(title)) title = file.name.replace(/\.pdf$/i, '').replace(/[_]+/g, ' ');
    const b = {id, title: title.slice(0, 200), pages: doc.numPages, n: s.length, added: Date.now(), coverAt: 1, pos: 0, posAt: 0, page: p[0], last: s[0], chunks: chunk({s, p}).length, ...art};
    await drop('dels', 'b-' + id); await save('text', {id, s, p}); await save('books', b);
    pref('book', id); pushBook(b, true); return 'added';
  } finally { task.destroy(); }
}
let adding = false;
async function addAll(files) {
  if (adding) return; files = [...files];
  const packs = files.filter(f => /\.json$/i.test(f.name) || f.type === 'application/json');
  if (packs.length) {
    adding = true; $('busyT').textContent = 'Bringing in your books'; busy('', .5); $('busy').showModal(); let msg = '';
    for (const f of packs) try { msg = await unpack(f); } catch (e) { console.warn(e); msg = 'That file is not a book or backup from this app.'; }
    adding = false; $('busy').close(); toast(msg); if (location.hash !== '#library') location.hash = 'library'; else library();
    files = files.filter(f => !packs.includes(f)); if (!files.length) return;
  }
  const pdfs = files.filter(f => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
  if (!pdfs.length) return files.length && toast('That is not a PDF. Only PDF books and backups work here.');
  adding = true; $('busy').showModal(); let msg = '';
  for (const [i, f] of pdfs.entries()) {
    $('busyT').textContent = pdfs.length > 1 ? `Adding book ${i + 1} of ${pdfs.length}` : 'Adding book';
    try { msg = await addPdf(f) === 'have' ? 'You already have that book.' : 'Added to your books.'; }
    catch (e) { console.warn(e);
      msg = e.message === 'scan' ? `“${f.name}” is a scan: its pages are pictures, so there is no text to show.` : e.name === 'PasswordException' ? `“${f.name}” is locked with a password. Save an unlocked copy and add that.` : e.message === 'load' ? 'The PDF reader did not load. Check your connection and try again.' : `“${f.name}” could not be opened. The file may be damaged.`; }
  }
  adding = false; $('busy').close();
  if (location.hash !== '#library') location.hash = 'library'; else library();
  toast(msg);
}
$('pdf').onchange = e => { const f = [...e.target.files]; e.target.value = ''; addAll(f); };
let depth = 0; const hasFiles = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
addEventListener('dragenter', e => { if (hasFiles(e) && !$('art').open) { depth++; $('drop').hidden = false; } });
addEventListener('dragleave', e => { if (hasFiles(e) && --depth <= 0) { depth = 0; $('drop').hidden = true; } });
addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
addEventListener('drop', e => { if (!hasFiles(e)) return; e.preventDefault(); depth = 0; $('drop').hidden = true; addAll(e.dataTransfer.files); });

/* ---------- reader ---------- */
const box = $('lines'), sign = h('div', {id: 'sign'});
sign.innerHTML = '<svg class="loop" viewBox="0 0 58 58"><circle cx="29" cy="29" r="27"/><circle cx="29" cy="29" r="27" pathLength="100"/></svg><svg class="mark" viewBox="0 0 24 24"><path/></svg>';
const R = {id: null, s: [], p: [], els: [], i: -1, anim: 0, touch: false, moved: false};
const still = matchMedia('(prefers-reduced-motion:reduce)');
async function textOf(b) {
  if (b.id === 'guide') return {s: GUIDE_TEXT.map(x => x[1]), p: GUIDE_TEXT.map(x => x[0])};
  let t = mem.text.get(b.id); if (!t && idb) try { t = await tx('text', 'readonly', o => o.get(b.id)); } catch {}
  if (!t && db) { // added on another device: fetch once, then keep here
    const q = await db.collection(`${home}/b-${b.id}/text`).get(), parts = q.docs.map(d => d.data()).sort((x, y) => x.k - y.k);
    if (parts.length && parts.length === b.chunks) { t = {id: b.id, s: parts.flatMap(x => x.s), p: parts.flatMap(x => x.p)}; await save('text', t); }
  }
  return t;
}
async function reader() {
  const b = current();
  if (!b) { R.id = null; $('pageNow').textContent = ''; $('pageLow').textContent = 'Menu'; $('ring').hidden = $('seekB').hidden = $('playB').hidden = true; box.classList.remove('book'), box.replaceChildren(h('div', {className: 'empty'}, h('h2', {}, 'Nothing to read yet'), h('p', {}, 'Add a PDF and it opens here.'), h('button', {className: 'fill', onclick: () => $('pdf').click()}, 'Add a book'))); return; }
  $('ring').hidden = $('seekB').hidden = $('playB').hidden = false;
  if (R.id !== b.id) {
    hush();
    R.id = b.id; R.els = []; R.i = -1; box.classList.remove('book'), box.replaceChildren(h('div', {className: 'empty'}, h('p', {}, 'Opening…')));
    let t; try { t = await textOf(b); } catch (e) { console.warn(e); }
    if (R.id !== b.id) return;
    if (!t) { R.id = null; box.classList.remove('book'), box.replaceChildren(h('div', {className: 'empty'}, h('h2', {}, 'This book’s text is not on this device yet'), h('p', {}, 'Check your connection and try again, or add the PDF here.'), h('button', {className: 'fill', onclick: reader}, 'Try again'))); return; }
    R.s = t.s; R.p = t.p; R.moved = false;
    R.els = new Array(t.s.length); R.lo = R.hi = 0; sign.style.opacity = 0; box.classList.add('book'); box.replaceChildren(sign);
  } else R.els.forEach((p, i) => p.classList.toggle('kept', notes.has(b.id + '-' + i)));
  go(Math.min(b.pos, R.els.length - 1), 0); box.focus({preventScroll: true});
}
/* Only sentences near the reader are on the page, so a long book scrolls as lightly as a short one */
const SPAN = 50;
function line(i) {
  const p = document.createElement('p'), x = document.createElement('span'); x.textContent = R.s[i]; p._i = i;
  if (notes.has(R.id + '-' + i)) p.className = 'kept'; p.append(x); return R.els[i] = p;
}
function fill(i) {
  const lo = Math.max(0, i - SPAN), hi = Math.min(R.els.length, i + SPAN + 1), fix = R.els[i], y = fix?.offsetTop;
  for (let k = R.lo; k < R.hi; k++) if (k < lo || k >= hi) { R.els[k].remove(); delete R.els[k]; }
  let f = document.createDocumentFragment();
  for (let k = lo; k < hi; k++) if (R.els[k]) { if (f.childNodes.length) { box.insertBefore(f, R.els[k]); f = document.createDocumentFragment(); } } else f.append(line(k));
  box.insertBefore(f, sign); R.lo = lo; R.hi = hi;
  if (fix) { const d = fix.offsetTop - y; if (d) box.scrollTop += d; } // lines added above must not move the text
}
const near = (i, k) => (i - R.lo < k && R.lo > 0) || (R.hi - i <= k && R.hi < R.els.length);
const tall = e => e.offsetHeight > box.clientHeight * .66;
const spot = e => tall(e) ? e.offsetTop - box.clientHeight * .1 : e.offsetTop + e.offsetHeight / 2 - box.clientHeight * .42;
function stop() { cancelAnimationFrame(R.anim); R.anim = 0; }
function go(i, ms = 420) {
  if (!(i >= 0 && i < R.els.length)) return; stop();
  if (!R.els[i]) { fill(i); ms = 0; } else if (near(i, 15)) fill(i);
  const e = R.els[i]; mark(i);
  const from = box.scrollTop, to = Math.max(0, spot(e)), t0 = performance.now();
  if (!ms || still.matches || Math.abs(to - from) > box.clientHeight * 4) { box.scrollTop = to; return; }
  const step = t => {
    const x = Math.min(1, Math.max(0, (t - t0) / ms)); box.scrollTop = from + (to - from) * (1 - (1 - x) ** 4);
    R.anim = x < 1 ? requestAnimationFrame(step) : 0;
  };
  R.anim = requestAnimationFrame(step);
}
function mark(i) {
  if (i === R.i) return; const b = books.get(R.id); if (!b) return;
  for (const [k, c] of [[0, 'on'], [-1, 'n1'], [1, 'n1']]) { R.els[R.i + k]?.classList.remove(c); }
  for (const [k, c] of [[0, 'on'], [-1, 'n1'], [1, 'n1']]) { R.els[i + k]?.classList.add(c); }
  R.i = i; if (A.on && i !== A.i) { A.moved = true; follow(); } if (i !== b.pos) { R.moved = true; setPos(b, i); }
  $('pageNow').textContent = $('pageLow').textContent = `Page ${R.p[i]} of ${b.pages}`;
  const v = pct(b); $('pct').textContent = v + '%'; $('arc').style.strokeDasharray = `${v} 100`; $('arc').style.opacity = v ? 1 : 0;
}
let posT; const dirty = new Set;
function setPos(b, i) {
  b.pos = i; b.posAt = Date.now(); if (R.id === b.id && R.s[i]) { b.page = R.p[i]; b.last = R.s[i]; } else if (!i) { b.page = 1; b.last = ''; }
  dirty.add(b.id); clearTimeout(posT); posT = setTimeout(flushPos, 1200);
}
function flushPos() { clearTimeout(posT); for (const id of dirty) { const b = books.get(id); if (b) { pref('pos-' + id, JSON.stringify({pos: b.pos, posAt: b.posAt, page: b.page, last: b.last})); save('books', b); pushPos(b); } } dirty.clear(); }
addEventListener('visibilitychange', () => document.hidden && flushPos()); addEventListener('pagehide', flushPos);

const nearest = () => { // sentence closest to the reading line
  const y = box.scrollTop + box.clientHeight * .42; let a = R.lo, z = R.hi - 1;
  while (a < z) { const m = (a + z) >> 1, e = R.els[m]; if (e.offsetTop + e.offsetHeight < y) a = m + 1; else z = m; }
  return a;
};
let raf = 0, idle;
box.addEventListener('scroll', () => {
  if ($('read').hidden || !R.els.length || R.anim) return;
  raf ||= requestAnimationFrame(() => { raf = 0; if (!R.anim && !$('read').hidden && R.els.length) { mark(nearest()); if (near(R.i, 8)) fill(R.i); } });
  settle();
}, {passive: true});
function settle() { clearTimeout(idle); idle = setTimeout(() => { const e = R.els[R.i]; if (e && !R.touch && !R.anim && !$('read').hidden && !tall(e) && Math.abs(spot(e) - box.scrollTop) > 3) go(R.i, 340); else if (e && !R.touch && !R.anim && !$('read').hidden && near(R.i, 25)) fill(R.i); }, 90); }
box.addEventListener('wheel', () => { R.userAt = Date.now(); stop(); }, {passive: true});
box.addEventListener('touchstart', () => { R.touch = true; stop(); }, {passive: true});
for (const t of ['touchend', 'touchcancel']) box.addEventListener(t, e => { if (!e.touches.length) { R.touch = false; R.userAt = Date.now(); settle(); follow(); } }, {passive: true});
new ResizeObserver(() => { if (!$('read').hidden && R.i >= 0) go(R.i, 0); }).observe(box);

/* swipe: right adds, left removes */
let S = null, swiped = false; const REACH = 92;
box.addEventListener('pointerdown', e => { swiped = false; const p = e.target.closest('#lines>p'); if (p && R.els.length && e.isPrimary && e.button === 0) S = {p, i: p._i, x: e.clientX, y: e.clientY, on: false, dx: 0}; });
box.addEventListener('pointermove', e => {
  if (!S || !e.isPrimary) return; const dx = e.clientX - S.x, dy = e.clientY - S.y;
  if (!S.on) {
    if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) return S = null;
    if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
    S.on = true; box.setPointerCapture(e.pointerId); S.p.classList.add('drag');
  }
  const m = Math.abs(dx), add = dx > 0; S.dx = dx;
  S.p.style.transform = `translateX(${Math.sign(dx) * (m < 116 ? m : 116 + (m - 116) * .2)}px)`;
  if (S.side !== add) { S.side = add; sign.querySelector('path').setAttribute('d', add ? PLUS : MINUS); }
  const t = S.p.firstChild.getBoundingClientRect();
  sign.style.top = t.top + t.height / 2 - box.getBoundingClientRect().top + box.scrollTop + 'px';
  const inset = Math.min(0, m - 68); // slides in beside the text, never over it
  sign.style.left = add ? S.p.offsetLeft - 2 + inset + 'px' : S.p.offsetLeft + S.p.offsetWidth - 56 - inset + 'px';
  sign.classList.remove('done'); sign.style.opacity = Math.min(1, m / 24); sign.style.setProperty('--p', Math.min(1, Math.max(0, (m - 10) / (REACH - 10))).toFixed(3)); sign.classList.toggle('go', m >= REACH);
});
const letGo = ok => () => {
  if (!S) return; const s = S; S = null; if (!s.on) return;
  swiped = true; s.p.classList.remove('drag'); s.p.style.transform = ''; sign.style.opacity = 0;
  if (ok && Math.abs(s.dx) >= REACH) { sign.classList.add('done'); s.dx > 0 ? keep(s.i) : unkeep(s.i); } else sign.classList.remove('go');
};
box.addEventListener('pointerup', letGo(true)); box.addEventListener('pointercancel', letGo(false));
box.addEventListener('click', e => { if (!swiped && R.els.length && !e.target.closest('button')) toggleBar(); swiped = false; });
function keep(i) {
  const id = R.id + '-' + i; if (notes.has(id)) return toast('Already in your notes');
  putNote({id, book: R.id, i, text: R.s[i], page: R.p[i], mine: '', at: Date.now()}); R.els[i].classList.add('kept'); toast('Added to notes', 'Undo', () => unkeep(i, true));
}
function unkeep(i, quiet) {
  const n = notes.get(R.id + '-' + i); if (!n) return toast('That sentence is not in your notes');
  const back = takeOut([n]); R.els[i]?.classList.remove('kept'); if (!quiet) toast('Removed from notes', 'Undo', () => { back(); if (R.id === n.book) R.els[i]?.classList.add('kept'); });
}
addEventListener('keydown', e => {
  if ($('read').hidden || document.querySelector('dialog[open]') || e.metaKey || e.ctrlKey || e.altKey || !R.els.length) return;
  if (e.target.closest('button,a,input') && (e.key === ' ' || e.key === 'Enter')) return;
  const f = {ArrowDown: () => go(Math.min(R.i + 1, R.els.length - 1)), ArrowUp: () => go(Math.max(R.i - 1, 0)), ArrowRight: () => keep(R.i), ArrowLeft: () => unkeep(R.i)}; f[' '] = f.ArrowDown; f.Enter = toggleBar; f['/'] = openSeek; f.p = play;
  if (f[e.key]) { e.preventDefault(); f[e.key](); }
});

$('ring').onclick = () => { const b = books.get(R.id); if (!b || !R.els.length) return; const r = $('jumpR'); r.max = b.pages; r.value = R.p[R.i]; $('jumpN').value = r.value; $('size').value = pref('size') || 28; voiceList(); $('jump').showModal(); };
$('jumpR').oninput = e => { $('jumpN').value = e.target.value; const i = R.p.findIndex(p => p >= +e.target.value); go(i < 0 ? R.p.length - 1 : i, 0); };
$('size').oninput = e => { pref('size', e.target.value); root.style.setProperty('--size', e.target.value + 'px'); go(R.i, 0); };
root.style.setProperty('--size', (pref('size') || 28) + 'px');

/* ---------- read aloud: a natural reader made on this device, the device's own voices, or Claude's ---------- */
const synth = self.speechSynthesis, RATES = [.8, 1, 1.2, 1.5, 1.8];
const A = {on: false, i: -1, run: 0, moved: false, claude: null, keep: [], beat: 0};
const rateNow = () => +pref('rate') || 1, rateName = r => r + '×';
const ODD = /^(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Eddy|Flo|Fred|Grandma|Grandpa|Junior|Kathy|Ralph|Reed|Rocko|Sandy|Shelley)\b/;
const NICE = /premium|enhanced|natural|siri/i;
function deviceVoices() {
  const all = synth?.getVoices() || [], tongue = (navigator.language || 'en').slice(0, 2);
  return all.filter(v => /^en/i.test(v.lang) || v.lang.toLowerCase().startsWith(tongue)).filter(v => !ODD.test(v.name))
    .sort((a, b) => NICE.test(b.name) - NICE.test(a.name) || b.localService - a.localService || (b.lang === navigator.language) - (a.lang === navigator.language) || b.default - a.default);
}
const voiceNow = () => { const v = pref('voice') || ''; return (v.startsWith('claude:') && !A.claude) || (v.startsWith('reader:') && !N.ready) ? '' : v || (!synth && A.claude ? 'claude:buttery' : ''); };
function voiceList() {
  const opt = (v, t) => h('option', {value: v}, t), group = (t, ...o) => { const g = h('optgroup', {}, ...o); g.label = t; return g; };
  $('naturalB').hidden = !N.can; $('naturalB').lastElementChild.textContent = N.ready ? 'Installed' : 'Get';
  $('voice').replaceChildren(...(N.ready ? [group('Natural readers', ...READERS.map(x => opt('reader:' + x.id, x.name)))] : []), ...(synth ? [group('This device', opt('', 'Automatic'), ...deviceVoices().map(v => opt(v.voiceURI, v.name.replace(/^(Microsoft|Google) /, ''))))] : []),
    ...(A.claude ? [group('Claude', ...['Buttery', 'Airy', 'Glassy', 'Rounded'].map(n => opt('claude:' + n.toLowerCase(), 'Claude, ' + n.toLowerCase())))] : []));
  $('voice').value = voiceNow(); if ($('voice').selectedIndex < 0) $('voice').selectedIndex = 0;
  $('rate').replaceChildren(...RATES.map(x => opt(String(x), rateName(x)))); $('rate').value = String(rateNow());
}
synth?.addEventListener?.('voiceschanged', () => { if ($('jump').open) voiceList(); });
function playUI() {
  $('playB').classList.toggle('on', A.on); $('playB').setAttribute('aria-label', A.on ? 'Pause reading aloud' : 'Read aloud');
  $('rateB').hidden = !A.on; $('rateB').textContent = rateName(rateNow());
}
let lock = null;
const awake = async on => { try { if (on) lock ||= await navigator.wakeLock.request('screen'); else { await lock?.release(); lock = null; } } catch { lock = null; } };
function hush(msg) { // stop, keeping the place
  if (!A.on) return; A.on = false; A.run++; A.keep = []; clearInterval(A.watch); clearTimeout(A.wait);
  if (synth && (synth.speaking || synth.pending)) synth.cancel();
  if (A.useClaude) A.claude?.stop().catch(() => {});
  N.stop(); playUI(); awake(false); if (msg) toast(msg);
}
function reach(k) { A.i = k; A.beat = Date.now(); if (!A.moved && !R.touch && Date.now() - (R.userAt || 0) > 700) go(k, 460); }
function speakFrom(i) {
  if (!(i >= 0 && i < R.s.length)) return;
  const busy_ = synth && (synth.speaking || synth.pending), was = A.on && A.useClaude, run = ++A.run, v = voiceNow();
  A.on = true; A.i = i; A.moved = false; A.keep = []; A.beat = Date.now(); A.heard = false; clearInterval(A.watch); clearTimeout(A.wait);
  if (busy_) synth.cancel(); N.stop();
  A.useClaude = v.startsWith('claude:'); playUI(); awake(true);
  if (was && !A.useClaude) A.claude.stop().catch(() => {});
  if (A.useClaude) return claudeFrom(i, run, v.slice(7));
  if (v.startsWith('reader:')) return readerFrom(i, run, +v.slice(7));
  const voices = deviceVoices(), voice = voices.find(x => x.voiceURI === v) || voices[0], end = R.s.length - 1;
  const add = k => {
    if (k > end) return; const u = new SpeechSynthesisUtterance(R.s[k]); let begun = false;
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = 'en-US'; u.rate = rateNow();
    const begin = () => { if (begun || run !== A.run) return; begun = true; A.heard = true; reach(k); add(k + 2); };
    u.onstart = begin; u.onboundary = () => { if (run === A.run) A.beat = Date.now(); };
    u.onend = () => { if (run !== A.run) return; begin(); A.beat = Date.now(); A.done = k; A.keep = A.keep.filter(x => x !== u); if (k === end) hush('That is the end of the book'); };
    u.onerror = e => { if (run !== A.run || e.error === 'interrupted' || e.error === 'canceled') return; hush(e.error === 'not-allowed' ? 'Tap play again to start reading' : 'The voice stopped. Tap play to carry on.'); };
    A.keep.push(u); synth.speak(u); // kept: some browsers drop an utterance nobody holds
  };
  A.done = i - 1; const start = () => { if (run === A.run) { add(i); add(i + 1); } };
  if (busy_) A.wait = setTimeout(start, 80); else start(); // first start must happen inside the tap
  A.watch = setInterval(() => { // some phones go quiet without saying so
    if (synth.speaking && A.heard || synth.pending && A.heard || document.hidden || Date.now() - A.beat < 5000) return;
    if (!A.heard) hush('No voice answered. Check that this device has one, or pick another in the progress circle.'); else speakFrom(Math.min(end, A.done + 1));
  }, 1000);
}
function claudeFrom(i, run, voice) {
  const t = A.claude, end = R.s.length, line = k => ({text: R.s[k], id: String(k), voice}), STEP = 12; let next = i;
  const fail = e => {
    if (run !== A.run) return; const c = e?.code; console.warn('voice', e);
    if (c === 'rate_limited') { hush(); return synth ? toast('Claude’s voice has reached its limit for now', 'Use this device', () => { pref('voice', ''); speakFrom(R.i); }) : toast('Claude’s voice has reached its limit for now'); }
    if (c === 'not_granted') { A.claude = null; return hush('Claude’s voice is turned off for this app'); }
    hush(c === 'stopped' ? '' : c === 'busy' ? 'Finish dictating first, then tap play' : 'Claude’s voice stopped. Tap play to try again.');
  };
  const hand = first => { const a = []; while (next < end && a.length < STEP) a.push(line(next++)); if (!a.length) return; const last = next === end;
    (first ? t.speak(a, {rate: Math.min(1.5, rateNow())}) : t.add(a, {rate: Math.min(1.5, rateNow())})).then(() => { if (run === A.run && last) hush('That is the end of the book'); }, fail); };
  A.onLine = id => { if (run !== A.run) return; const k = +id; reach(k); if (next - k < 5) hand(false); };
  hand(true);
}
/* The natural reader. Its voice is downloaded once and kept; speech is made in a worker, a few sentences ahead. */
const READERS = [{id: 9, name: 'Arthur', about: 'Deep and unhurried'}, {id: 6, name: 'Victor', about: 'Very deep, a little quicker'}, {id: 5, name: 'Leo', about: 'Lively'}, {id: 4, name: 'June', about: 'Lower and even'}, {id: 0, name: 'Clara', about: 'Steady and clear'}, {id: 1, name: 'Poppy', about: 'High and bright'}];
const PARTS = {'vector_estimator.onnx': 40686657, 'text_encoder.onnx': 27431318, 'vocoder.onnx': 25977132, 'ort-wasm-simd-threaded.wasm': 11210254, 'duration_predictor.onnx': 1521526, 'voices.bin': 517168, 'letters.bin': 262144, 'ort.wasm.min.mjs': 48259, 'ort-wasm-simd-threaded.mjs': 20856};
const SHELF = 'reader-voice-1', AHEAD = 6;
const N = {can: WEB && 'caches' in self && 'serviceWorker' in navigator, ready: false, live: false, made: new Map, who: -1, n: 0, asks: new Map, swapped: 0,
  stop() { if (!N.live) return; N.live = false; N.el.pause(); N.el.onended = null; $('playB').classList.remove('wait'); }};
const voiceUrl = f => new URL('voice/' + f, document.baseURI).href;
async function readerCheck() {
  if (!N.can) return; try { const c = await caches.open(SHELF); N.ready = (await Promise.all(Object.keys(PARTS).map(f => c.match(voiceUrl(f))))).every(Boolean); } catch { N.can = false; }
}
async function readerGet(tell, signal) {
  const c = await caches.open(SHELF), total = Object.values(PARTS).reduce((a, b) => a + b); let done = 0;
  for (const [f, size] of Object.entries(PARTS)) {
    if (await c.match(voiceUrl(f))) { tell(done += size, total); continue; }
    const res = await fetch(voiceUrl(f), {signal}); if (!res.ok) throw Error('missing ' + f);
    const rd = res.body.getReader(), bits = []; let got = 0;
    for (;;) { const {done: end, value} = await rd.read(); if (end) break; bits.push(value); got += value.length; tell(done + got, total); }
    if (got !== size) throw Error('cut short ' + f);
    await c.put(voiceUrl(f), new Response(new Blob(bits), {headers: {'content-type': /\.mjs$/.test(f) ? 'text/javascript' : /\.wasm$/.test(f) ? 'application/wasm' : 'application/octet-stream', 'content-length': String(size)}})); done += size;
  }
  N.ready = true;
}
function readerAsk(o) {
  if (!N.w) {
    N.w = new Worker(voiceUrl('worker.js'), {type: 'module'});
    N.w.onmessage = ({data: d}) => { const j = N.asks.get(d.id); N.asks.delete(d.id); if (j) d.error ? j.no(Error(d.error)) : j.ok(d); };
    N.w.onerror = e => { for (const j of N.asks.values()) j.no(Error(e.message || 'voice worker')); N.asks.clear(); N.w.terminate(); N.w = null; };
  }
  return new Promise((ok, no) => { const id = ++N.n; N.asks.set(id, {ok, no}); N.w.postMessage({id, ...o}); });
}
const forget = k => { const m = N.made.get(k); N.made.delete(k); m?.then(u => URL.revokeObjectURL(u), () => {}); };
function make(k) {
  let m = N.made.get(k); if (!m) { m = readerAsk({text: R.s[k], who: N.who, pace: 1}).then(d => URL.createObjectURL(new Blob([d.buf], {type: 'audio/wav'}))); m.catch(() => N.made.delete(k)); N.made.set(k, m); } return m;
}
const hushed = () => N.hushed ||= (() => { // one second of silence
  const a = new Uint8Array(8044).fill(128), d = new DataView(a.buffer), put = (o, t) => [...t].forEach((c, i) => a[o + i] = c.charCodeAt(0));
  put(0, 'RIFF'); d.setUint32(4, 8036, true); put(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, 8000, true); d.setUint32(28, 8000, true); d.setUint16(32, 1, true); d.setUint16(34, 8, true); put(36, 'data'); d.setUint32(40, 8000, true);
  return URL.createObjectURL(new Blob([a], {type: 'audio/wav'}));
})();
async function readerFrom(i, run, who) {
  if (N.who !== who || N.book !== R.id) { for (const k of [...N.made.keys()]) forget(k); N.who = who; N.book = R.id; }
  const el = N.el ||= new Audio(), mine = () => run === A.run && A.on, end = R.s.length - 1; N.live = true; el.onended = null;
  const failed = e => { if (!mine()) return; console.warn('reader', e); hush(); toast('The natural reader could not start on this device', synth ? 'Use phone voice' : '', () => { pref('voice', ''); speakFrom(R.i); }); };
  $('playB').classList.add('wait'); el.loop = true; el.src = hushed(); el.play().catch(() => {}); // starting inside the tap lets the real voice follow
  const ahead = async k => { for (let j = k + 1; j <= Math.min(end, k + AHEAD) && mine(); j++) { try { await make(j); } catch { return; } if (A.i > k) return; } };
  const say = async k => {
    if (!mine()) return; if (k > end) return hush('That is the end of the book');
    let slow = setTimeout(() => mine() && $('playB').classList.add('wait'), 250), url;
    try { url = await make(k); } catch (e) { clearTimeout(slow); return failed(e); }
    clearTimeout(slow); if (!mine()) return; $('playB').classList.remove('wait');
    el.loop = false; el.onended = () => say(k + 1); el.src = url; el.defaultPlaybackRate = el.playbackRate = rateNow(); N.swapped = Date.now();
    try { await el.play(); } catch (e) { if (mine() && e.name === 'NotAllowedError') hush('Tap play again to start reading'); else if (mine() && e.name !== 'AbortError') failed(e); return; }
    if (!mine()) return; reach(k); for (const j of [...N.made.keys()]) if (j < k - 2 || j > k + AHEAD + 4) forget(j); ahead(k);
  };
  lockScreen(); say(i);
  A.watch = setInterval(() => { if (mine() && el.paused && !el.ended && Date.now() - N.swapped > 3000 && !$('playB').classList.contains('wait')) hush(); }, 1500); // a call or unplugged headphones paused it
}
function lockScreen() {
  const m = navigator.mediaSession, b = books.get(R.id); if (!m || !b) return;
  try {
    m.metadata = new MediaMetadata({title: b.title, artist: 'Reader', artwork: [{src: b.cover}]});
    for (const [k, f] of [['play', () => { if (!A.on) speakFrom(R.i); }], ['pause', () => hush()], ['nexttrack', () => speakFrom(Math.min(R.s.length - 1, A.i + 1))], ['previoustrack', () => speakFrom(Math.max(0, A.i - 1))]]) m.setActionHandler(k, f);
  } catch {}
}
let sampler = null, getting = null;
function readerSheet(first) {
  const d = $('natural'), mb = Math.round(Object.values(PARTS).reduce((a, b) => a + b) / 1e6); let pick = +((pref('voice') || '').startsWith('reader:') ? pref('voice').slice(7) : READERS[0].id);
  const quiet = () => { sampler?.pause(); };
  const draw = () => {
    $('natM').textContent = N.ready ? 'Tap play to hear each one.' : `Tap play to hear each one. All six come in one ${mb} MB download, so Wi-Fi is best. After that they work offline.`;
    $('natL').replaceChildren(...READERS.map(v => h('div', {className: 'voice'},
      h('button', {className: 'row1', 'aria-pressed': String(v.id === pick), onclick: () => { pick = v.id; draw(); }}, h('span', {}, v.name, h('small', {}, v.about))),
      h('button', {'aria-label': 'Hear ' + v.name, onclick: () => { hush(); quiet(); pick = v.id; draw(); sampler ||= new Audio(); sampler.src = voiceUrl(`samples/${v.id}.mp3`); sampler.play().catch(() => toast('The sample needs an internet connection')); }}, icon('M8 5.2v13.6l11-6.8z')))));
    $('natGo').textContent = N.ready ? 'Use this reader' : 'Download'; $('natGo').disabled = false; $('natNo').textContent = first && !N.ready ? 'Use my phone’s voice' : 'Cancel'; $('natP').hidden = true;
  };
  const choose = () => { pref('voice', 'reader:' + pick); d.close(); if ($('jump').open) voiceList(); toast(`${READERS.find(v => v.id === pick).name} is your reader`); if (A.on) speakFrom(A.i); };
  $('natGo').onclick = async () => {
    if (N.ready) return choose(); quiet(); getting = new AbortController(); const g = getting;
    $('natGo').disabled = true; $('natGo').textContent = 'Downloading…'; $('natNo').textContent = 'Stop'; $('natP').hidden = false;
    try { await readerGet((a, t) => { $('natP').firstElementChild.style.width = a / t * 100 + '%'; $('natM').textContent = `${Math.round(a / 1e6)} of ${mb} MB. Keep this open.`; }, g.signal); getting = null; choose(); if (first) toast('Your reader is ready. Tap play.'); }
    catch (e) { getting = null; if (!d.open) return; draw(); console.warn(e); $('natM').textContent = e.name === 'AbortError' ? 'Stopped. It carries on from there next time.' : e.name === 'QuotaExceededError' ? 'There is not enough free space on this device.' : 'The download was interrupted. Try again and it carries on from there.'; }
  };
  $('natNo').onclick = () => { if (getting) return getting.abort(); d.close(); if (first && !N.ready) play(); };
  d.onclose = () => { quiet(); getting?.abort(); }; draw(); d.showModal();
}
$('naturalB').onclick = () => readerSheet(false);

/* If you move while it reads, it carries on from where you are now */
let followT;
function follow() {
  if (!A.on) return; clearTimeout(followT);
  followT = setTimeout(() => { if (!A.on) return; if (R.touch || S) return follow(); if (R.i === A.i) { A.moved = false; return; } if (A.moved) speakFrom(R.i); else go(A.i); }, 450);
}
const play = () => { if (A.on) return hush(); if (N.can && !N.ready && !pref('reader-asked')) { pref('reader-asked', 1); return readerSheet(true); } if (!synth && !A.claude) return toast('This browser has no voices to read with'); if (R.i >= 0) speakFrom(R.i); };
$('playB').onclick = play;
const setRate = x => { pref('rate', x); playUI(); if (!A.on) return; if (A.useClaude) A.claude.setRate?.(Math.min(1.5, x)); else if (N.live) N.el.playbackRate = x; else speakFrom(A.i); };
$('rateB').onclick = () => setRate(RATES[(RATES.indexOf(rateNow()) + 1) % RATES.length]);
$('rate').onchange = e => setRate(+e.target.value);
$('voice').onchange = e => { pref('voice', e.target.value); if (A.on) speakFrom(A.i); };
addEventListener('pagehide', () => hush());
async function claudeVoice() {
  try { const t = await window.claude?.use?.('tts'); if (!t) return; A.claude = t; t.onLine(({id}) => A.onLine?.(id)); if ($('jump').open) voiceList(); } catch (e) { console.warn(e); }
}

/* ---------- find a sentence: by words, page number or a photo of the page ---------- */
const plain = t => t.normalize('NFD').replace(/[\u0300-\u036f'’‘]/g, '').toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim();
const plainBook = () => R.plainFor === R.id ? R.plain : (R.plainFor = R.id, R.plain = R.s.map(plain));
const seekSay = (m, part) => { $('seekM').textContent = m; $('seekP').hidden = part == null; if (part != null) $('seekP').firstElementChild.style.width = Math.round(part * 100) + '%'; };
const jumpTo = i => { const from = R.i, id = R.id; $('seek').close(); go(i); if (i !== from) toast(`Page ${R.p[i]}`, 'Go back', () => { if (R.id === id && !$('read').hidden) go(from); }); };
const pageStart = n => { const i = R.p.findIndex(p => p >= n); return i < 0 ? R.p.length - 1 : i; };
function shine(text, words) { // the sentence with the searched words picked out
  const out = [], re = /[\p{L}\d'’‘]+/gu; let at = 0;
  for (const m of text.matchAll(re)) { const w = plain(m[0]); if (w && words.some(q => w.startsWith(q))) { out.push(text.slice(at, m.index), h('mark', {}, m[0])); at = m.index + m[0].length; } }
  return [...out, text.slice(at)];
}
function seekRun() {
  const raw = $('seekQ').value.trim(), q = plain(raw), L = $('seekL'), b = books.get(R.id); L.replaceChildren(); L.scrollTop = 0; $('scanB').hidden = !!raw;
  if (!q || !b) return seekSay('');
  const n = /^(?:p|page)? ?(\d{1,5})$/.exec(q), rows = [];
  if (n && +n[1] >= 1 && +n[1] <= b.pages) rows.push(h('button', {className: 'hit', onclick: () => jumpTo(pageStart(+n[1]))}, `Go to page ${n[1]}`));
  const words = q.split(' '), text = plainBook(); let hits = [];
  if (q.length > 1) {
    text.forEach((t, i) => { if ((' ' + t).includes(' ' + q)) hits.push(i); });
    if (!hits.length && words.length > 1) text.forEach((t, i) => { const s = ' ' + t; if (words.every(w => s.includes(' ' + w))) hits.push(i); });
  }
  const total = hits.length; hits = hits.slice(0, 80);
  seekSay(total ? (total > 80 ? `First 80 of ${total} sentences. Add a word to narrow it down.` : plural(total, 'sentence')) : rows.length ? '' : q.length < 2 ? 'Keep typing…' : 'Nothing in this book matches that.');
  L.append(...rows, ...hits.map(i => h('button', {className: 'hit', onclick: () => jumpTo(i)}, ...shine(R.s[i], words), h('small', {}, 'Page ' + R.p[i]))));
}
let seekT, scanNo = 0;
$('seekQ').oninput = () => { scanNo++; clearTimeout(seekT); seekT = setTimeout(seekRun, 130); };
$('seekQ').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(seekT); seekRun(); $('seekL').firstElementChild?.focus(); $('seekQ').blur(); } };
function openSeek() { if (!R.els.length) return; $('seekQ').value = ''; seekRun(); $('seek').showModal(); $('seekQ').focus(); }
$('seekB').onclick = openSeek;
$('seek').addEventListener('close', () => { scanNo++; });

/* Reads the photo on this device (Tesseract). Loaded the first time it is used. */
let reader_ = null;
function pageReader(tell) {
  if (reader_) { reader_.tell = tell; return reader_.ready; }
  const me = reader_ = {tell, jobs: new Map, n: 0};
  me.run = (action, payload) => new Promise((ok, no) => { const id = action + me.n++; me.jobs.set(id, {ok, no}); me.w.postMessage({workerId: 'w', jobId: id, action, payload}); });
  me.end = () => { me.w?.terminate(); if (reader_ === me) reader_ = null; };
  me.ready = (async () => {
    const url = f => new URL('ocr/' + f, document.baseURI).href;
    if (!self.OCR_ENGLISH) await new Promise((ok, no) => { const s = h('script', {src: url('english.js')}); s.onload = ok; s.onerror = () => no(Error('load')); document.head.append(s); });
    me.tell('Getting ready…', .3);
    const data = Uint8Array.from(atob(self.OCR_ENGLISH), c => c.charCodeAt(0));
    me.w = new Worker(url('worker.min.js'));
    me.w.onmessage = ({data: m}) => { const j = me.jobs.get(m.jobId); if (m.status === 'progress') { if (m.data.status === 'recognizing text') me.tell('Reading the page…', .5 + m.data.progress * .5); } else if (j) { me.jobs.delete(m.jobId); m.status === 'resolve' ? j.ok(m.data) : j.no(Error(m.data)); } };
    const broke = new Promise((_, no) => { me.w.onerror = e => no(Error(e.message || 'worker')); setTimeout(() => no(Error('slow')), 90000); });
    await Promise.race([broke, (async () => {
      await me.run('load', {options: {lstmOnly: true, corePath: url('tesseract-core-simd-lstm.wasm.js'), logging: false}});
      await me.run('loadLanguage', {langs: [{code: 'eng', data}], options: {cacheMethod: 'none', gzip: true, lstmOnly: true}});
      await me.run('initialize', {langs: 'eng', oem: 1, config: {}});
    })()]);
    return me;
  })();
  me.ready.catch(me.end); return me.ready;
}
/* Where in the book is this page? Runs of three words are compared; rare ones count most. */
function locate(photo) {
  const w = plain(photo.replace(/[-‐]\s*\n\s*/g, '')).split(' ').filter(Boolean), want = new Set; for (let k = 2; k < w.length; k++) want.add(w[k-2] + ' ' + w[k-1] + ' ' + w[k]);
  if (want.size < 6) return {few: true};
  const text = plainBook(), seen = new Map, found = [], size = text.map(t => t ? t.split(' ').length : 0); let a = '', b = '', ia = 0, ib = 0;
  text.forEach((t, i) => { if (t) for (const c of t.split(' ')) { const g = a + ' ' + b + ' ' + c; if (want.has(g)) { seen.set(g, (seen.get(g) || 0) + 1); found.push([ia, g]); } a = b; ia = ib; b = c; ib = i; } });
  const score = new Float64Array(text.length), hits = new Uint16Array(text.length);
  for (const [i, g] of found) { score[i] += 1 / seen.get(g); hits[i]++; }
  let lo = 0, words = 0, sum = 0, n = 0, best = {sum: 0};
  for (let hi = 0; hi < text.length; hi++) {
    words += size[hi]; sum += score[hi]; n += hits[hi];
    while (lo < hi && words - size[lo] > w.length * 1.15) { words -= size[lo]; sum -= score[lo]; n -= hits[lo]; lo++; }
    if (sum > best.sum + 1e-9) best = {sum, n, lo, hi};
  }
  if (!best.sum || best.n < Math.max(5, want.size * .15)) return {};
  for (let i = best.lo; i <= best.hi; i++) if (size[i] > 3 && hits[i] >= size[i] * .5) return {i}; // first whole sentence on the page
  let top = best.lo; for (let i = best.lo; i <= best.hi; i++) if (hits[i] > hits[top]) top = i; return {i: top};
}
$('scanB').onclick = () => $('shot').click();
$('shot').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f || !$('seek').open) return;
  const my = ++scanNo, on = () => my === scanNo && $('seek').open, tell = (m, v) => on() && seekSay(m, v), url = URL.createObjectURL(f);
  $('seekQ').blur(); $('seekL').replaceChildren(); tell('Getting ready. The first scan takes a little longer…', .1);
  try {
    const im = new Image; im.src = url; try { await im.decode(); } catch { throw Error('picture'); }
    const k = Math.min(1, 2000 / Math.max(im.naturalWidth, im.naturalHeight)), c = h('canvas', {width: Math.round(im.naturalWidth * k), height: Math.round(im.naturalHeight * k)}), g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
    const shot = new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/jpeg', .92))).arrayBuffer());
    const rd = await pageReader(tell); if (!on()) return; tell('Reading the page…', .5);
    const {text} = await rd.run('recognize', {image: shot, options: {}, output: {text: true}}); if (!on()) return;
    const r = locate(text);
    if (r.i != null) return jumpTo(r.i);
    seekSay(r.few ? 'I could not make out enough words. Try again with more light, holding the phone flat above the page.' : 'That page does not seem to be in this book. Try a sharper photo, or type a few of its words above.');
  } catch (x) { console.warn('scan', x); tell(x.message === 'picture' ? 'That photo could not be opened.' : 'Scanning did not start here. Type a few words from the page above instead.'); }
  finally { URL.revokeObjectURL(url); }
};

/* ---------- notes ---------- */
const putNote = n => { save('notes', n); drop('dels', 'n-' + n.id); pushNote(n); };
const cutNote = async n => { await drop('notes', n.id); await save('dels', {id: 'n-' + n.id}); flushDels(); };
// Runs a change to some notes and gives back a function that undoes it
function undoable(list, fn) { const was = list.map(n => ({...n})); fn(); return () => { for (const n of was) putNote({...n, synced: false, at: Date.now()}); }; }
const takeOut = ns => undoable([...new Set(ns.flatMap(bundleOf))], () => {
  for (const n of ns) { const heir = n.mine && bundleOf(n).find(x => !ns.includes(x)); cutNote(n); if (heir) putNote({...notes.get(heir.id), mine: [n.mine, heir.mine].filter(Boolean).join('\n'), at: Date.now()}); } // your words stay with the rest of the note
});
function join(a, b) {
  const all = [...a, ...b].sort((x, y) => x.i - y.i), g = (a[0].g || b[0].g || all[0].id), mine = [...new Set([a, b].sort((x, y) => x[0].i - y[0].i).flatMap(v => v.map(n => n.mine)).filter(Boolean))].join('\n');
  return undoable(all, () => all.forEach((n, k) => putNote({...n, g, mine: k ? '' : mine, at: Date.now()})));
}
const separate = ns => undoable(ns, () => ns.forEach(n => { const {g, ...rest} = n; putNote({...rest, g: '', at: Date.now()}); }));
function noteRow(ns, b) {
  const n = ns[0], last = ns.at(-1), t = h('textarea', {id: 'mine-' + n.id, rows: 1, value: ns.map(x => x.mine).filter(Boolean).join('\n'), placeholder: 'What this means to you', 'aria-label': 'Your thoughts on this note'}); let w;
  const first = t.value, store = () => { clearTimeout(w); if (t.value === (t.saved ?? first)) return; t.saved = t.value; ns.forEach((x, k) => { const cur = notes.get(x.id); if (cur && cur.mine !== (k ? '' : t.value)) putNote({...cur, mine: k ? '' : t.value, at: Date.now()}); }); };
  t.oninput = () => { clearTimeout(w); w = setTimeout(store, 700); }; t.onblur = store;
  const redo = (back, msg) => { notesView(); toast(msg, 'Undo', () => { back(); notesView(); }); };
  const now = () => ns.map(x => notes.get(x.id)).filter(Boolean);
  const row = h('article', {className: 'note'}, cover(b), h('div', {}, h('blockquote', {}, ns.map(x => x.text).join(' ')),
    h('div', {className: 'links'}, h('a', {href: '#read', onclick: e => { e.preventDefault(); setPos(b, n.i); b.page = n.page; b.last = n.text; read(b.id); }}, n.page === last.page ? 'Page ' + n.page : `Pages ${n.page}–${last.page}`),
      ns.length > 1 ? h('button', {onclick: () => { store(); redo(separate(now()), 'Separated'); }}, 'Separate') : null), t),
    h('button', {'aria-label': 'Remove this note', onclick: () => { store(); redo(takeOut(now()), 'Removed from notes'); }}, '−'));
  row._ns = now; return row;
}

/* Hold a note until it lifts, then drop it on another to join them */
let D = null;
function noteDrag(list) {
  const cards = () => [...list.querySelectorAll('.note')], view = $('notes');
  const lift = () => {
    if (!D) return; D.on = true; document.activeElement?.blur(); getSelection()?.removeAllRanges(); D.el.classList.add('held'); list.classList.add('sorting'); D.top = view.scrollTop; move(); D.roll = requestAnimationFrame(roll);
  };
  const move = () => {
    const dy = D.y - D.y0 + view.scrollTop - D.top; D.el.style.transform = `translate(${D.x - D.x0}px,${dy}px) scale(.96)`;
    const hit = cards().find(c => { if (c === D.el) return false; const q = c.getBoundingClientRect(); return D.y > q.top && D.y < q.bottom && D.x > q.left - 20 && D.x < q.right + 20; }) || null;
    if (hit !== D.hit) { D.hit?.classList.remove('target'); hit?.classList.add('target'); D.hit = hit; }
  };
  const roll = () => { // near the top or bottom edge the page scrolls along
    if (!D?.on) return; const H = innerHeight, v = D.y < 110 ? (D.y - 110) / 9 : D.y > H - 150 ? (D.y - H + 150) / 9 : 0;
    if (v) { const s = view.scrollTop; view.scrollTop += Math.max(-14, Math.min(14, v)); if (view.scrollTop !== s) move(); } D.roll = requestAnimationFrame(roll);
  };
  const end = ok => {
    if (!D) return; const d = D; D = null; clearTimeout(d.t); cancelAnimationFrame(d.roll); if (!d.on) return;
    list.classList.remove('sorting'); d.el.classList.remove('held'); d.hit?.classList.remove('target');
    if (!ok || !d.hit) { d.el.style.transform = ''; return; }
    const a = d.hit._ns(), b = d.el._ns(); if (!a.length || !b.length) return notesView();
    const back = join(a, b), id = [...a, ...b].sort((x, y) => x.i - y.i)[0].id; notesView();
    document.getElementById('mine-' + id)?.closest('.note').classList.add('joined'); toast('Joined into one note', 'Undo', () => { back(); notesView(); });
  };
  list.addEventListener('pointerdown', e => {
    const el = e.target.closest('.note'); if (!el || !e.isPrimary || e.button || e.target.closest('textarea,a,button') || cards().length < 2) return;
    D = {el, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, on: false, hit: null, id: e.pointerId, mouse: e.pointerType === 'mouse'};
    if (!D.mouse) D.t = setTimeout(lift, 320);
  });
  list.addEventListener('pointermove', e => {
    if (!D || e.pointerId !== D.id) return; D.x = e.clientX; D.y = e.clientY;
    if (D.on) return move(); if (Math.hypot(D.x - D.x0, D.y - D.y0) > (D.mouse ? 5 : 9)) D.mouse ? (list.setPointerCapture(e.pointerId), lift()) : end(false);
  });
  list.addEventListener('pointerup', () => end(true)); list.addEventListener('pointercancel', () => end(false));
  list.addEventListener('touchmove', e => { if (D?.on) e.preventDefault(); }, {passive: false}); // once lifted, the finger moves the note and not the page
  list.addEventListener('contextmenu', e => { if (D || list.classList.contains('sorting')) e.preventDefault(); });
}
let find = '';
function notesView() {
  const el = $('notes'), b = books.get(location.hash.slice(7)); 
  if (b) {
    const ns = bundles(notesOf(b.id)), at = el.dataset.book === b.id ? el.scrollTop : 0, k = h('button', {className: 'ghost', onclick: async () => {
      const txt = bundles(notesOf(b.id)).map(v => { const [n] = v, z = v.at(-1), mine = v.map(x => x.mine).filter(Boolean).join('\n'); return `“${v.map(x => x.text).join(' ')}” (${n.page === z.page ? 'page ' + n.page : `pages ${n.page}–${z.page}`})${mine ? '\n' + mine : ''}`; }).join('\n\n');
      try { await navigator.clipboard.writeText(b.title + '\n\n' + txt); toast('Notes copied'); } catch { toast('Copying is blocked in this browser.'); } }}, 'Copy all');
    el.replaceChildren(h('header', {className: 'band nhead'}, h('div', {}, cover(b, () => read(b.id), 'Open ' + b.title), h('div', {}, h('h1', {}, plural(ns.length, 'note')), h('div', {className: 'acts'}, h('a', {className: 'ghost', href: '#notes'}, 'All books'), ns.length ? k : null)))),
      h('div', {className: 'wrap', id: 'pile'}, ns.length > 1 ? h('p', {className: 'tip'}, 'Hold a note and drop it on another to join them.') : null, ...(ns.length ? ns.map(v => noteRow(v, b)) : [h('div', {className: 'empty', style: 'padding-block:6vh'}, h('h2', {}, 'Nothing saved from this book yet'), h('p', {}, 'While you read, swipe a sentence to the right to keep it here.'))])));
    noteDrag($('pile')); el.dataset.book = b.id; el.scrollTop = at; return;
  }
 
  delete el.dataset.book; const body = h('div', {className: 'wrap'}), any = [...notes.values()].some(n => books.has(n.book));
  const fill = () => {
    const q = find.trim().toLowerCase();
    if (q) { const hit = bundles([...notes.values()].filter(n => books.has(n.book))).filter(v => v.map(n => n.text).concat(v.map(n => n.mine)).join(' ').toLowerCase().includes(q)); return body.replaceChildren(...(hit.length ? hit.map(v => noteRow(v, books.get(v[0].book))) : [h('p', {}, 'No notes match that.')])); }
    body.replaceChildren(any ? '' : h('p', {style: 'margin-bottom:24px;max-width:60ch'}, 'While you read, swipe a sentence to the right. It is kept here, under its book.'),
      h('div', {className: 'shelf'}, ...shelf().map(b => h('div', {}, cover(b, () => location.hash = 'notes-' + b.id, `Notes from ${b.title}`), h('p', {className: 'count'}, noteCount(b.id))))));
  };
  el.replaceChildren(h('header', {className: 'band nhead'}, h('div', {}, h('h1', {}, 'Notes'), any ? h('form', {onsubmit: e => e.preventDefault()}, h('input', {type: 'search', id: 'find', value: find, placeholder: 'Search notes', 'aria-label': 'Search notes', oninput: e => { find = e.target.value; fill(); }})) : null)), body);
  fill();
}

/* ---------- private sync between your own devices ---------- */
let db = null, home = '', sync = 'wait', chain = Promise.resolve();
const sent = new Map;
const bytes = s => new TextEncoder().encode(s).length;
function chunk({s, p}) { const out = []; let c = null, n = 0; s.forEach((t, i) => { const z = bytes(t) + 16; if (!c || n + z > 170000) { out.push(c = {k: out.length, s: [], p: []}); n = 0; } c.s.push(t); c.p.push(p[i]); n += z; }); return out; }
const queue = fn => {
  if (sync !== 'on') return chain;
  return chain = chain.then(async () => {
    if (sync !== 'on') return;
    try { await fn(); } catch (e) {
      if (e?.code === 'unavailable' || e?.code === 'resource_exhausted') { await new Promise(r => setTimeout(r, 2500)); try { return await fn(); } catch (x) { e = x; } }
      console.warn('sync', e);
      if (['invalid_argument', 'revoked', 'not_granted', 'capability_disabled'].includes(e?.code)) { sync = 'off'; where(); }
      if (e?.code === 'quota_exceeded') toast('Your account storage is full. New books stay on this device only.');
    }
  });
};
const docOf = id => db.doc(`${home}/${id}`);
const once = (key, at, fn) => { if (sync !== 'on' || sent.get(key) >= at) return; sent.set(key, at); queue(async () => { try { await fn(); } catch (e) { sent.delete(key); throw e; } }); };
function pushBook(b, withText) {
  if (b.id === 'guide') return;
  once('b-' + b.id, b.coverAt, async () => {
    if (withText || !b.synced) { const t = await textOf(b); if (!t) return; for (const c of chunk(t)) await db.doc(`${home}/b-${b.id}/text/${c.k}`).set(c); }
    if (!books.has(b.id)) return;
    await docOf('b-' + b.id).set({kind: 'book', id: b.id, title: b.title, pages: b.pages, n: b.n, added: b.added, coverAt: b.coverAt, chunks: b.chunks, cover: b.cover, orig: b.orig || ''});
  });
}
const pushPos = b => { if (b.posAt > 1) once('p-' + b.id, b.posAt, () => docOf('p-' + b.id).set({kind: 'pos', id: b.id, pos: b.pos, at: b.posAt, page: b.page || 1, last: b.last || ''})); };
const pushNote = n => once('n-' + n.id, n.at, () => { const {synced, ...d} = n; return docOf('n-' + n.id).set({...d, kind: 'note'}); });
function flushDels() {
  for (const d of [...dels.values()]) queue(async () => {
    if (!dels.has(d.id)) return; sent.delete(d.id);
    if (d.id[0] === 'b') { await docOf(d.id).delete(); await docOf('p-' + d.id.slice(2)).delete(); for (let k = 0; k < d.chunks; k++) await db.doc(`${home}/${d.id}/text/${k}`).delete(); }
    else await docOf(d.id).delete();
    if (dels.has(d.id)) await drop('dels', d.id);
  });
}
async function merge(snap) {
  if (snap.metadata.fromCache) return;
  const seen = new Set; let change = false, turn = null;
  const docs = snap.docs.map(d => d.data()).sort((a, b) => (a.kind > b.kind) - (a.kind < b.kind)); // book, note, pos
  for (const d of docs) {
    if (d.kind === 'book') {
      seen.add('b-' + d.id); if (dels.has('b-' + d.id)) continue; const b = books.get(d.id);
      if (!b) { const {kind, ...x} = d; await save('books', {...x, pos: 0, posAt: 0, page: 1, last: '', synced: true}); change = true; }
      else if (d.coverAt > b.coverAt) { Object.assign(b, {cover: d.cover, orig: d.orig || '', coverAt: d.coverAt, synced: true}); await save('books', b); change = true; }
      else if (!b.synced) { b.synced = true; await save('books', b); }
      if (b && b.coverAt > d.coverAt) pushBook(b);
    } else if (d.kind === 'note') {
      seen.add('n-' + d.id); if (dels.has('n-' + d.id)) continue; const n = notes.get(d.id);
      if (!n || d.at > n.at) { const {kind, ...x} = d; await save('notes', {...x, synced: true}); change = true; }
      else { if (!n.synced) { n.synced = true; await save('notes', n); } if (n.at > d.at) pushNote(n); }
    } else if (d.kind === 'pos') {
      seen.add('p-' + d.id); const b = books.get(d.id); if (!b) continue;
      if (d.at > (b.posAt || 0)) { Object.assign(b, {pos: d.pos, posAt: d.at, page: d.page, last: d.last}); await save('books', b); change = true; if (R.id === b.id && !R.moved) turn = d.pos; }
      else if (b.posAt > d.at) pushPos(b);
    }
  }
  for (const b of [...books.values()]) if (b.id !== 'guide' && !seen.has('b-' + b.id)) {
    if (b.synced) { await drop('books', b.id); await drop('text', b.id); if (R.id === b.id) R.id = null; change = true; } else pushBook(b, true);
  }
  for (const b of books.values()) if (!seen.has('p-' + b.id)) pushPos(b);
  for (const n of [...notes.values()]) if (!seen.has('n-' + n.id)) { if (n.synced) { await drop('notes', n.id); change = true; } else pushNote(n); }
  if (!change) return;
  if (!$('read').hidden) {
    if (R.id && turn == null) R.els.forEach((p, i) => p.classList.toggle('kept', notes.has(R.id + '-' + i)));
    else if (turn != null) go(turn, 0); else reader();
  } else if (!$('library').hidden) library();
  else if (!/TEXTAREA|INPUT/.test(document.activeElement?.tagName)) notesView();
}
async function connect() {
  try {
    const [d, u] = await Promise.all([window.claude?.use?.('db'), window.claude?.use?.('user')]), uid = d && await u?.id(); store = d || null; me = uid || null;
    if (uid) {
      db = d; home = 'data/users/' + uid; sync = 'on'; flushDels(); let run = Promise.resolve();
      db.collection(home).onSnapshot(s => { run = run.then(() => merge(s)).catch(e => console.warn('merge', e)); }, e => { console.warn(e); sync = 'off'; where(); });
    } else sync = 'off';
  } catch (e) { console.warn(e); sync = 'off'; }
  where(); receive();
}

async function extras() {
  if (!WEB) { try { files = await window.claude?.use?.('downloads') || null; } catch {} return where(); }
  readerCheck(); navigator.serviceWorker?.register('sw.js').catch(e => console.warn(e)); navigator.storage?.persist?.().catch(() => {});
  const phone = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (phone && !navigator.standalone) { $('install').hidden = false; $('install').textContent = 'Put this on your Home Screen before adding books: tap Share, then Add to Home Screen, and open it from there. Books added in the browser do not carry over.'; }
}

/* ---------- navigation ---------- */
const bar = () => document.body.classList.toggle('reading', !$('read').hidden) | document.body.classList.toggle('bare', !$('read').hidden && pref('bar') === 'off');
const toggleBar = () => { pref('bar', document.body.classList.contains('bare') ? 'on' : 'off'); bar(); };
$('showBar').onclick = () => { toggleBar(); box.focus({preventScroll: true}); };
function route() {
  const g = location.hash.match(/^#get-(\w+)$/); if (g) { wanted = g[1]; location.hash = 'library'; receive(); return; }
  const v = location.hash.slice(1).split('-')[0], name = ['library', 'read', 'notes'].includes(v) ? v : 'library';
  stop(); flushPos(); pref('view', location.hash);
  for (const s of ['library', 'read', 'notes']) $(s).hidden = s !== name;
  bar(); if (name !== 'read') hush();
  for (const a of document.querySelectorAll('nav a')) a.hash === '#' + name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  ({library, read: reader, notes: notesView})[name]();
}
addEventListener('hashchange', route);
(async () => {
  idb = await openIDB(); durable = !!idb;
  if (idb) for (const s of ['books', 'notes', 'dels']) try { for (const v of await tx(s, 'readonly', o => o.getAll())) mem[s].set(v.id, v); } catch { durable = false; }
  if (!pref('guide-gone')) books.set('guide', {...GUIDE, n: GUIDE_TEXT.length, page: 1, last: GUIDE_TEXT[3][1], ...pick(books.get('guide'))});
  // The last move before closing may only have reached this quick copy
  for (const b of books.values()) try { const q = JSON.parse(pref('pos-' + b.id) || 'null'); if (q && q.posAt > (b.posAt || 0)) Object.assign(b, q); } catch {}
  route(); connect(); claudeVoice(); extras();
})();
function pick(b) { return b ? {pos: b.pos, posAt: b.posAt, page: b.page, last: b.last, ...(b.coverAt ? {cover: b.cover, orig: b.orig, coverAt: b.coverAt} : {})} : {}; }
}

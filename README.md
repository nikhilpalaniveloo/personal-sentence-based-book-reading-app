# Lyric Reader

A personal book reader that shows a PDF one sentence at a time, like song lyrics.

- Swipe a sentence right to save it to that book's notes, left to remove it
- Search a book, or photograph a printed page to jump to it
- Have the book read aloud
- Works offline from the Home Screen. Books, notes and progress stay on the device; **Save a backup** puts them in one file

## What is where

| Folder | What it holds |
|---|---|
| `docs/` | The app itself: plain HTML, CSS and JavaScript. `app.js` is the app, `text.js` turns PDF pages into sentences, `sw.js` keeps it working offline |
| `docs/ocr/` | Tesseract, which reads photographed pages on the device |
| `tools/` | `build.py` (run it after every change in `docs/`) and `icon.js` |
| `design/` | Pictures of the design directions and the chosen look |
| `licenses/` | Licences of the libraries used |

## Try it

    python3 -m http.server -d docs 8000

Then open http://localhost:8000.

## Put it online

Any static host works. With GitHub Pages: **Settings, Pages, Deploy from a branch, `main`, `/docs`**. On GitHub's free plan the repository has to be public for this.

## Libraries

[PDF.js](https://mozilla.github.io/pdf.js/) 3.11 and [Tesseract.js](https://github.com/naptha/tesseract.js) 5.1, with Tesseract's English data. All Apache-2.0.

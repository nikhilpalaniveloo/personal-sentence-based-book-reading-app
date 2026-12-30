# Lyric Reader

A personal book reader that shows a PDF one sentence at a time, like song lyrics.

- Swipe a sentence right to save it to that book's notes, left to remove it
- In Notes, hold a note and drop it on another to join them into one
- Search a book, or photograph a printed page to jump to it
- Have the book read aloud by a natural voice made on the device, with no account, key or limit
- Works offline from the Home Screen. Books, notes and progress stay on the device; **Save a backup** puts them in one file

## What is where

| Folder | What it holds |
|---|---|
| `docs/` | The app itself: plain HTML, CSS and JavaScript. `app.js` is the app, `text.js` turns PDF pages into sentences, `sw.js` keeps it working offline |
| `docs/ocr/` | Tesseract, which reads photographed pages on the device |
| `docs/voice/` | The natural readers. `spoken.js` works out what to say and where to pause, `worker.js` makes the speech, the rest is the Supertonic 2 voice model (about 108 MB, downloaded once when someone asks for it) |
| `tools/` | `build.py` (run it after every change in `docs/`) and `icon.js` |
| `design/` | Pictures of the design directions and the chosen look |
| `licenses/` | Licences of the libraries used |

## Try it

    python3 -m http.server -d docs 8000

Then open http://localhost:8000.

## Put it online

Any static host works. With GitHub Pages: **Settings, Pages, Deploy from a branch, `main`, `/docs`**. On GitHub's free plan the repository has to be public for this.

## Libraries

[PDF.js](https://mozilla.github.io/pdf.js/) 3.11 and [Tesseract.js](https://github.com/naptha/tesseract.js) 5.1, with Tesseract's English data, all Apache-2.0. [Supertonic 2](https://github.com/supertone-inc/supertonic) speech model, in the int8 version packaged by [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx), and [ONNX Runtime Web](https://onnxruntime.ai/) 1.22, both MIT. The Supertonic voice model itself is under the [OpenRAIL-M licence](https://huggingface.co/Supertone/supertonic-2/blob/main/LICENSE): free to use and pass on, but its rules against harmful use (such as impersonating someone or deceiving people) apply to anyone who uses or copies the files in `docs/voice/`.

"""Run after changing anything in docs/:

    python3 tools/build.py [--claude-link https://claude.ai/artifact/...]

1. Stamps docs/sw.js with a new version, so phones that have the app pick up the change.
2. Makes build/claude/, the variant that runs as a Claude artifact (synced to the account,
   book links, Claude's voices). It is not committed. --claude-link is that artifact's address,
   used for the book links it creates.
"""
import argparse, hashlib, pathlib, re, shutil

root = pathlib.Path(__file__).resolve().parent.parent
web, out = root / 'docs', root / 'build' / 'claude'
link = argparse.ArgumentParser(); link.add_argument('--claude-link', default=''); link = link.parse_args().claude_link
if link and not re.fullmatch(r'https://claude\.ai/artifact/\w+', link): raise SystemExit('--claude-link should look like https://claude.ai/artifact/...')

sw = (web / 'sw.js').read_text()
core = re.findall(r"'([^']+)'", re.search(r'CORE = \[(.*?)\]', sw)[1])
sha = hashlib.sha256(b''.join((web / f).read_bytes() for f in core)).hexdigest()[:12]
sw, n = re.subn(r"VERSION = 'reader-\w+'", f"VERSION = 'reader-{sha}'", sw); assert n == 1
(web / 'sw.js').write_text(sw)

def swap(text, pattern, new):
    text, n = re.subn(pattern, lambda m: new, text, flags=re.S); assert n == 1, pattern; return text

shutil.rmtree(out, ignore_errors=True); out.mkdir(parents=True)
for f in ['app.css', 'text.js', 'pdf.min.js', 'pdf.worker.min.js']: shutil.copy(web / f, out / f)
shutil.copytree(web / 'ocr', out / 'ocr')
page = (web / 'index.html').read_text()
page = swap(page, ' data-web>', '>')
page = swap(page, r'<meta name="viewport".*?icons/192\.png">', '<meta name="viewport" content="width=device-width,initial-scale=1">')
page = swap(page, r'<h2>Your books</h2>', '<h2>Your books</h2><claude-share></claude-share>')
(out / 'index.html').write_text(page)
(out / 'app.js').write_text(swap((web / 'app.js').read_text(), r"const APP = '';[^\n]*", f"const APP = '{link}';"))
print('docs/ is version', sha, '| Claude variant in', out.relative_to(root))

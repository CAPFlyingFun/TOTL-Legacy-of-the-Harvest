#!/usr/bin/env python3
"""Build ONE self-contained HTML file for testing on a phone.

The modular files (index.html + src/*.js + assets/*) stay the source of
truth. This script copies index.html, pastes every <script src="..."> file
inline, and turns every assets/... image into a data: URI, so the result
opens with no other files next to it.

Usage:  python3 build-standalone.py            -> dist/Team-Orange-vs-Team-Lettuce-vX.Y.Z.html
"""
import base64, pathlib, re

root = pathlib.Path(__file__).resolve().parent
html = (root / 'index.html').read_text(encoding='utf-8')

# Version comes from the config so the file name always matches the build.
version = re.search(r"TOVL\.VERSION = '([^']+)'", (root / 'src/sim/config.js').read_text()).group(1)

# 1. Inline each <script src="src/..."></script>
def inline_script(m):
    code = (root / m.group(1)).read_text(encoding='utf-8')
    code = code.replace('</script', '<\\/script')  # never close the tag early
    return f'<script>/* {m.group(1)} */\n{code}\n</script>'
html, n_js = re.subn(r'<script src="(src/[^"]+)"></script>', inline_script, html)

# 2. Turn assets/... references (HTML, CSS and JS) into data: URIs
MIME = {'.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml'}
def inline_asset(m):
    p = root / m.group(0)
    return f'data:{MIME[p.suffix]};base64,' + base64.b64encode(p.read_bytes()).decode()
html, n_img = re.subn(r'assets/[A-Za-z0-9_.-]+\.(?:webp|png|jpg|svg)', inline_asset, html)

out = root / 'dist' / f'Team-Orange-vs-Team-Lettuce-v{version}.html'
out.parent.mkdir(exist_ok=True)
out.write_text(html, encoding='utf-8')
print(f'{out.name}: {n_js} scripts and {n_img} images inlined, {out.stat().st_size/1024:.0f} KB')

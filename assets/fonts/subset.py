# /// script
# requires-python = ">=3.11"
# dependencies = ["fonttools==4.69.1", "brotli==1.2.1"]
# ///
"""Run `uv run assets/fonts/subset.py` after changing the display copy or fonts."""

import base64
import io
import re
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

FONTS = Path(__file__).resolve().parent
PAGE = FONTS.parents[1] / "index.html"


def encode(name, text, low, high):
    font = TTFont(FONTS / f"{name}.woff2", recalcTimestamp=False)
    options = subset.Options()
    options.hinting = False
    options.layout_features = ["kern", "liga", "rlig"]
    glyphs = subset.Subsetter(options)
    glyphs.populate(text=text)
    glyphs.subset(font)
    instantiateVariableFont(font, {"wght": (low, low, high)}, inplace=True)
    stream = io.BytesIO()
    font.save(stream)
    return base64.b64encode(stream.getvalue()).decode("ascii")


html = PAGE.read_text()
headings = re.findall(r'<(?:h1|h2|div class="row brand")[^>]*>(.*?)</(?:h1|h2|div)>', html, re.S)
serif = re.sub(r"<[^>]*>", "", " ".join(headings))
sans = "".join(chr(i) for i in range(32, 127)) + "…×·’“”–—"
for name, data in [("newsreader", encode("newsreader", serif, 535, 700)), ("dmsans", encode("dmsans", sans, 400, 700))]:
    pattern = rf"(/\* {name} \*/ src: url\('data:font/woff2;base64,)[^']*"
    html, count = re.subn(pattern, lambda match: match[1] + data, html)
    if count != 1:
        raise ValueError(f"Expected one inline font for {name}")
PAGE.write_text(html)

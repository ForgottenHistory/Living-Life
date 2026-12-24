"""
Fetch the iPhone's emoji as a web font for the app.

    pip install fonttools uharfbuzz
    python scripts/get_emoji_font.py

Writes `static/fonts/AppleColorEmoji.ttf`, which app.css loads as
'Apple Color Emoji'. Without it the app shows the system's own emoji. The art
is Apple's, so the file is gitignored: **never commit it**.

Apple's font joins skin tones, families and flags with a `morx` table, which
Chrome and Firefox throw away in web fonts, leaving "👍🏽" as two pictures. So
every sequence in Unicode's list is shaped here with HarfBuzz (which reads
morx), and the answers are written back as an ordinary ligature table (GSUB).
"""

from __future__ import annotations

import hashlib
import io
import urllib.request
from pathlib import Path

import uharfbuzz as hb
from fontTools.otlLib.builder import buildLigatureSubstSubtable, buildLookup, buildMultipleSubstSubtable
from fontTools.ttLib import TTFont, newTable
from fontTools.ttLib.tables import otTables as ot

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "static" / "fonts" / "AppleColorEmoji.ttf"

FONT_URL = (
    "https://github.com/samuelngs/apple-emoji-ttf/releases/download/"
    "macos-26-20260219-2aa12422/AppleColorEmoji-Linux.ttf"
)
FONT_SHA256 = "535a043af04706d24471059e64745bfc80d6617ada2eea3435dc5620dc0f5318"
SEQUENCES_URL = "https://www.unicode.org/Public/17.0.0/emoji/emoji-test.txt"


def fetch(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(request) as response:
        return response.read()


def sequences(listing: str) -> list[str]:
    """Every emoji made of more than one code point."""
    found = []
    for line in listing.splitlines():
        if not line or line.startswith("#"):
            continue
        text = "".join(chr(int(code, 16)) for code in line.split(";")[0].split())
        if len(text) > 1:
            found.append(text)
    return found


class Shaper:
    def __init__(self, data: bytes, names: list[str]):
        self.font = hb.Font(hb.Face(data))
        self.names = names

    def shape(self, text: str) -> list[tuple[str, int, int]]:
        """The glyphs drawn for a text, each with its advance and offset."""
        buffer = hb.Buffer()
        buffer.add_str(text)
        buffer.guess_segment_properties()
        hb.shape(self.font, buffer)
        drawn = [
            (self.names[info.codepoint], pos.x_advance, pos.x_offset)
            for info, pos in zip(buffer.glyph_infos, buffer.glyph_positions)
        ]
        return [g for g in drawn if g[0] != "space"]


def gsub(ligatures: dict[tuple[str, ...], str], pairs: dict[str, list[str]]) -> ot.GSUB:
    """A GSUB table: sequences to their glyph, then stand-ins to their two halves."""
    lookups = [buildLookup([buildLigatureSubstSubtable(ligatures)])]
    if pairs:
        lookups.append(buildLookup([buildMultipleSubstSubtable(pairs)]))

    table = ot.GSUB()
    table.Version = 0x00010000
    table.LookupList = ot.LookupList()
    table.LookupList.Lookup = lookups
    table.LookupList.LookupCount = len(lookups)

    feature = ot.FeatureRecord()
    feature.FeatureTag = "ccmp"
    feature.Feature = ot.Feature()
    feature.Feature.FeatureParams = None
    feature.Feature.LookupListIndex = list(range(len(lookups)))
    feature.Feature.LookupCount = len(lookups)
    table.FeatureList = ot.FeatureList()
    table.FeatureList.FeatureRecord = [feature]
    table.FeatureList.FeatureCount = 1

    language = ot.DefaultLangSys()
    language.LookupOrder = None
    language.ReqFeatureIndex = 0xFFFF
    language.FeatureIndex = [0]
    language.FeatureCount = 1
    script = ot.ScriptRecord()
    script.ScriptTag = "DFLT"
    script.Script = ot.Script()
    script.Script.DefaultLangSys = language
    script.Script.LangSysRecord = []
    script.Script.LangSysCount = 0
    table.ScriptList = ot.ScriptList()
    table.ScriptList.ScriptRecord = [script]
    table.ScriptList.ScriptCount = 1
    return table


def main() -> None:
    print("Downloading the font (37 MB)...")
    source = fetch(FONT_URL)
    if hashlib.sha256(source).hexdigest() != FONT_SHA256:
        raise SystemExit("The downloaded font isn't the expected file; nothing was written.")
    emoji = sequences(fetch(SEQUENCES_URL).decode("utf-8"))

    font = TTFont(io.BytesIO(source))
    names = font.getGlyphOrder()
    cmap = font.getBestCmap()
    apple = Shaper(source, list(names))

    # What each sequence becomes: one glyph, or two halves drawn over each
    # other (couples and handshakes of two skin tones), which go through a
    # stand-in glyph as a ligature can only give one
    ligatures: dict[tuple[str, ...], str] = {}
    stand_ins: dict[tuple[str, ...], str] = {}
    expected: dict[str, list[tuple[str, int, int]]] = {}
    for text in emoji:
        drawn = apple.shape(text)
        halves = tuple(name for name, _, _ in drawn)
        if ".notdef" in halves or any(ord(c) not in cmap for c in text):
            continue  # newer than the font
        joined = len(halves) == 1 or (len(halves) == 2 and drawn[1][1] == 0)
        if not joined:
            continue  # Apple draws these side by side too
        expected[text] = drawn
        if len(halves) == 2:
            halves_name = stand_ins.setdefault(halves, f"pair{len(stand_ins)}")
        else:
            halves_name = halves[0]
        ligatures[tuple(cmap[ord(c)] for c in text)] = halves_name

    for name in stand_ins.values():
        names.append(name)
        for metrics in ("hmtx", "vmtx"):
            font[metrics][name] = font[metrics]["u1F600"]
    font.setGlyphOrder(names)

    font["GSUB"] = newTable("GSUB")
    font["GSUB"].table = gsub(ligatures, {name: list(halves) for halves, name in stand_ins.items()})
    for tag in ("morx", "feat", "trak", "bgcl", "meta", "DSIG"):
        if tag in font:
            del font[tag]

    built = io.BytesIO()
    font.save(built)

    ours = Shaper(built.getvalue(), names)
    wrong = [text for text, drawn in expected.items() if ours.shape(text) != drawn]
    print(f"{len(expected) - len(wrong)} of {len(expected)} sequences drawn as Apple draws them")
    if wrong:
        raise SystemExit(f"These differ, so nothing was written: {' '.join(wrong[:20])}")

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_bytes(built.getvalue())
    print(f"Wrote {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()

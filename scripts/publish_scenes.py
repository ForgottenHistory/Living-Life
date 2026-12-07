"""
Copy the picked location art into the game.

    python scripts/publish_scenes.py

`art/scenes/chosen.json` says which candidate (`<location>_<phase>_<i>.png`,
from gen_scene.py) is used for each location and phase. Each is converted to
WebP at `static/scenes/<location>_<phase>.webp`, the path `sceneImage()` in
src/lib/game/city.ts serves. Run it again after changing a pick.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ART = ROOT / "art" / "scenes"
OUT = ROOT / "static" / "scenes"

# Wide enough for the city page's banner on a large screen; WebP keeps it light.
WIDTH = 1365
QUALITY = 82


def main() -> None:
    chosen = json.loads((ART / "chosen.json").read_text(encoding="utf-8"))
    OUT.mkdir(parents=True, exist_ok=True)
    for location, phases in chosen.items():
        for phase, index in phases.items():
            source = ART / f"{location}_{phase}_{index}.png"
            if not source.is_file():
                sys.exit(f"Missing {source.relative_to(ROOT)}")
            image = Image.open(source).convert("RGB")
            if image.width > WIDTH:
                image = image.resize((WIDTH, round(image.height * WIDTH / image.width)), Image.LANCZOS)
            out = OUT / f"{location}_{phase}.webp"
            image.save(out, "WEBP", quality=QUALITY, method=6)
            print(f"{source.name:28} -> {out.relative_to(ROOT)}  {out.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()

"""
Generate location art (one place at one phase of the day) through NanoGPT's
image API. Ported from Housemates' scripts/gen_furniture.py.

    python scripts/gen_scene.py cafe afternoon
    python scripts/gen_scene.py cafe evening --ref art/scenes/cafe_afternoon_1.png
    python scripts/gen_scene.py park night --model nano-banana-2.1 --n 2

The subject comes from the game itself: the location's `description` and its
`atPhase` line in src/lib/game/city.ts, so the picture shows what the text
says. Every prompt ends in the same STYLE suffix, and once a hero image exists
it is passed with `--ref` so the rest of the set copies its look.

Writes candidates to `art/scenes/<location>_<phase>_<i>.png` and appends one
line per image to `art/scenes/manifest.jsonl` (model, prompt, refs, seed,
cost), so any image can be traced and regenerated. Picking one for the game is
a separate step.

Reads NANOGPT_API_KEY from the environment or from `.env`.
"""

from __future__ import annotations

import argparse
import base64
import json
import mimetypes
import os
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "art" / "scenes"
MANIFEST = OUT_DIR / "manifest.jsonl"
CITY = ROOT / "src" / "lib" / "game" / "city.ts"

ENDPOINT = "https://nano-gpt.com/api/v1/images/generations"

DEFAULT_MODEL = "bytedance/seedream-v5.5"

PHASES = ("morning", "afternoon", "evening", "night")

STYLE = (
    "Background art for a narrative life-simulation game: a wide establishing view of the place "
    "at eye level, as if you had just walked in. Anime background art in the style of a "
    "slice-of-life anime film: hand-painted detailed backgrounds, clean linework, soft cel shading, "
    "rich atmospheric light that clearly reads as this time of day. "
    "If people are described they stay small, in the background and without detailed faces; "
    "otherwise nobody is there. "
    "No text, no lettering, no signs with words, no UI, no border, no watermark."
)


def api_key() -> str:
    key = os.environ.get("NANOGPT_API_KEY", "").strip()
    if key:
        return key
    env = ROOT / ".env"
    if env.is_file():
        for line in env.read_text(encoding="utf-8").splitlines():
            name, _, value = line.partition("=")
            if name.strip() == "NANOGPT_API_KEY" and value.strip():
                return value.strip().strip('"').strip("'")
    sys.exit("NANOGPT_API_KEY is not set (environment or .env).")


def location_text(location_id: str, phase: str) -> tuple[str, str, str]:
    """(name, description, atPhase line) for a location, read from city.ts."""
    source = CITY.read_text(encoding="utf-8")
    # Each location is an object literal in LOCATIONS; find the one with this id.
    ident = "HOME_LOCATION_ID" if location_id == "apartment" else f"'{location_id}'"
    start = source.find(f"id: {ident},")
    if start == -1:
        sys.exit(f"No location with id {location_id!r} in {CITY.relative_to(ROOT)}")
    block = source[start : source.find("\n\t}", start)]

    def field(pattern: str) -> str:
        match = re.search(pattern, block, re.S)
        if not match:
            sys.exit(f"Couldn't read {pattern!r} for {location_id}")
        return match.group(1)

    return (
        field(r"name: '([^']*)'"),
        field(r"description:\s*'([^']*)'"),
        field(rf"{phase}: '([^']*)'"),
    )


def data_url(path: Path) -> str:
    mime = mimetypes.guess_type(path.name)[0] or "image/png"
    return f"data:{mime};base64,{base64.b64encode(path.read_bytes()).decode()}"


def request(body: dict, key: str) -> dict:
    req = urllib.request.Request(
        ENDPOINT,
        data=json.dumps(body).encode(),
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=300) as response:
            return json.load(response)
    except urllib.error.HTTPError as exc:
        sys.exit(f"HTTP {exc.code}: {exc.read().decode(errors='replace')[:2000]}")


def image_bytes(item: dict) -> bytes:
    if item.get("b64_json"):
        return base64.b64decode(item["b64_json"])
    if item.get("url"):
        with urllib.request.urlopen(item["url"], timeout=120) as response:
            return response.read()
    sys.exit(f"Response item has neither b64_json nor url: {list(item)}")


def next_index(stem: str) -> int:
    taken = [
        int(p.stem.rsplit("_", 1)[1])
        for p in OUT_DIR.glob(f"{stem}_*.png")
        if p.stem.rsplit("_", 1)[1].isdigit()
    ]
    return max(taken, default=0) + 1


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("location", help="location id from city.ts, e.g. cafe")
    parser.add_argument("phase", choices=PHASES)
    parser.add_argument("--model", default=DEFAULT_MODEL)
    parser.add_argument("--ref", type=Path, action="append", default=[], help="reference image (repeatable)")
    parser.add_argument("--n", type=int, default=1)
    parser.add_argument("--resolution", default="1k")
    parser.add_argument("--aspect", default="16:9")
    parser.add_argument("--seed", type=int)
    parser.add_argument("--extra", default="", help="extra direction added before the style suffix")
    args = parser.parse_args()

    for ref in args.ref:
        if not ref.is_file():
            sys.exit(f"No such reference image: {ref}")

    name, description, moment = location_text(args.location, args.phase)
    subject = f"{name}, in the {args.phase}. {description} {moment}"
    # The closed phases describe an empty place, and the models fill rooms with people unless told not to.
    if moment.startswith("Closed"):
        subject += " The place is closed: nobody there except anyone this description mentions."
    if args.extra:
        subject += f" {args.extra.rstrip('.')}."
    if args.ref:
        subject += " Match the art style, palette and rendering of the attached reference image."
    prompt = f"{subject} {STYLE}"

    body: dict = {
        "model": args.model,
        "prompt": prompt,
        "n": args.n,
        "resolution": args.resolution,
        "aspect_ratio": args.aspect,
        "response_format": "b64_json",
    }
    if args.seed is not None:
        body["seed"] = args.seed
    if args.ref:
        body["imageDataUrls"] = [data_url(r) for r in args.ref]

    print(f"model      {args.model}  ({args.resolution}, {args.aspect}, n={args.n})")
    print(f"refs       {', '.join(str(r) for r in args.ref) or 'none'}")
    started = time.time()
    result = request(body, api_key())
    print(f"took       {time.time() - started:.1f}s   cost ${result.get('cost', '?')}   balance ${result.get('remainingBalance', '?')}")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    stem = f"{args.location}_{args.phase}"
    index = next_index(stem)
    with MANIFEST.open("a", encoding="utf-8") as manifest:
        for item in result.get("data", []):
            out = OUT_DIR / f"{stem}_{index}.png"
            out.write_bytes(image_bytes(item))
            print(f"wrote      {out.relative_to(ROOT)}")
            manifest.write(json.dumps({
                "file": out.name,
                "model": args.model,
                "location": args.location,
                "phase": args.phase,
                "prompt": prompt,
                "refs": [str(r) for r in args.ref],
                "resolution": args.resolution,
                "aspect": args.aspect,
                "seed": args.seed,
                "cost": result.get("cost"),
                "created": result.get("created"),
            }) + "\n")
            index += 1


if __name__ == "__main__":
    main()

# Codex image jobs: location art

Use Codex's built-in image generation tool (image_gen). Prompts are in
art/scenes/codex/prompts.json: for place P and phase X the prompt is
  places[P][X].subject + " " + style
plus the reference additions below. Use the widest landscape size available.

Save each image as PNG at art/scenes/codex/<place>_<phase>.png (copy it there
from wherever the tool saves it). Do not touch any other file in the repo.
If <place>_<phase>.png already exists, skip it.

Order per place:
1. The HERO phase first (named in your task), with the prompt as is.
2. Then each other phase, using the hero PNG as a reference / edit input
   (view it first, then generate from it). Append to the prompt, before the style:
   "The same room as the reference image, same camera angle, same layout and
   furniture, only the time of day has changed. Change the light and the people
   to fit this time of day exactly as described: if the place is closed, remove
   every person except anyone the description mentions, and change the lights to
   match. Match the art style, palette and rendering of the attached reference image."

Report per image: file, pixel size, OK/failed (with error).

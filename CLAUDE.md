# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Project Overview

**Living-Life** — a life simulator built around AI character chat. You have a
home, travel a city by clicking where to go, work, and meet characters imported
from character cards. An hour-and-minute clock runs everything: travelling,
working, sleeping and chatting all move it forward.

Built on the AI-Chat-Template (copied in, no git history). Systems so far: the
city and travel, needs (hunger, fatigue), careers and side hustles, housing,
skills and training, mini games, people from your routine, city life (events,
news, transport, wardrobe), money (stocks, bank, credit, orders, lottery,
casino, Hopium meme coins), businesses, drop shipping (Middleman), the underworld, the fight club, Spark and Lens, life
goals and seasons, email, the home computer, random encounters with encounter chat,
the arcade, hacking (Blackout) and its dark market (Undertow), a web to browse (Wander), and the phone (contacts, texting, photos, texts from strangers).

**Known baseline:** `npm run check` reports 14 errors / 59 warnings, all
inherited from the template and type-only. Anything above that is a regression.

## Rules

- Don't git commit without permission
- **Build only what was asked for.** No extra features or behaviour, however
  small. If something extra seems worth having, ask first.
- **Test it the way the user would use it**, with real data, before saying it's
  done.
- Don't hardcode in arbitrary limits
- Styling needs to be consistent. Check similar components first.
- **Go slowly.** One step at a time, working before the next.
- **Before writing new code, check how similar existing code does it** — here
  first, then in the sibling projects. Follow their patterns.
- You can use Python for tools

## Tech Stack

SvelteKit 2 + Svelte 5 (runes), TypeScript, Tailwind CSS 4 with custom
properties in `src/app.css`, SQLite + Drizzle, Socket.IO (custom Vite plugin).
LLMs: OpenRouter, Featherless, NanoGPT across four configs (Chat, Decision,
Content, Image). Chat images: Stable Diffusion via `sdService`. Location art:
NanoGPT (offline scripts).

## Theme

Monochrome: black backgrounds, white text, greys for hierarchy; the location
art carries the colour. **All colours go through custom properties in
`app.css`, never hex in components.** Check WCAG AA contrast.

- **The accent is white**, so text on an accent fill uses
  `text-[var(--on-accent)]`, **never `text-white`**.
- Colours that carry meaning keep their hue: status (`--success`, `--warning`,
  `--error`), phases (`--phase-<id>`), need levels (`--need-<tone>`). Class maps
  in `src/lib/components/game/tones.ts` (Tailwind needs whole class strings).
- Your texts in the phone are deep blue (`--user-bubble-from/to`).
- **The casino is the loud exception** (purple, gold, neon, animations),
  through `--casino-*` / `.casino-*` in `app.css`. Those classes are unlayered
  and beat Tailwind utilities on the same property. Glows stay faint; all
  animations stop with reduced motion.
- **The arcade** on the home computer is colourful too, but quieter than the
  casino: `--arcade-*` / `.arcade-*` in `app.css`. The game canvases read
  those colours through `arcadeColors()` (`computer/arcade/draw.ts`).
- **Blackout and Undertow** have their own looks too: a green terminal
  (`--hack-*` / `.hack-*`) and ink with violet (`--tide-*` / `.tide-*`), only
  used by those two apps and what's in `components/computer/hacking/`.
- **The web in Wander**: every site looks like somebody else made it. A dozen looks
  (`LOOKS` in `web.ts`), each a set of `--web-<look>-*` and a `.web-<look>` in
  `app.css`, all built from the same `.web-*` parts. Only `computer/web/` uses them.
- **Emoji are the iPhone's**, app-wide, through the web font `'Apple Color
  Emoji'` in `app.css`. The font is Apple's, so it's gitignored: fetch it with
  `python scripts/get_emoji_font.py`. **Never commit it** (the repo is public).
- `src/routes/hero/` is a standalone banner; ignore it for theming.

## Core rules of the game

### Clock (`src/lib/game/clock.ts`)

- Stored: day counter + `hour` + `minute` on the `games` row. Weekday (day 1 =
  Monday) and phase (Morning 06-12, Afternoon 12-18, Evening 18-22, Night 22-06)
  are **derived, never stored**.
- Rules about time of day (opening hours, shifts, arrival) are judged on the
  **hour**. Travel/wait keep the minute; work and sleep end on the hour.
- **Time moves only on the server.** The client never sends a time.
- **Everything that moves the clock goes through `spendTime(game, minutes,
  activity)`** (`needs.ts`) so needs advance, then `lifeService.catchUp()`.
  Chat and texting move needs but never pass you out.
- Time passing is shown with `TimePassing.svelte` on the city page.
- Helpers: `addHours`, `addMinutes`, `absMinutes`, `durationLabel`,
  `formatMoney()` (`money.ts`).

### The city (`src/lib/game/city.ts`)

- **Prebuilt, not generated.** `LOCATIONS`: id, name, `description` (what it
  is; no time-of-day detail), `atPhase` (one line per phase, closed phases
  too), opening hours (`close < open` = past midnight), `kind` (from
  `LOCATION_KINDS`), `isPublic`. The studio `apartment` is `HOME_LOCATION_ID`.
- **Location ids are stored** — renaming is free, changing an id strands
  saves (`getLocation()` falls back home). Same for job, meal, career ids.
- Travel is judged **on arrival** (`assertCanTravel`, 409 naming when it
  opens). `travelMinutes(game)` is how long a trip takes.
- A new location needs: a `kind`, four phase images, and (if public) a few
  `SITUATIONS`.
- **Private rooms** (`isPrivateRoom`: love hotel, karaoke box, screening room)
  are not public, so nobody turns up by chance and they need no situations, but
  you can bring someone, call them over or plan to meet there (`canMeetAt`).
  `roomPrice` is paid once on arrival (`moneyOnArrival`); `bedQuality` means you
  can sleep there, alone or with someone (`canSleepAt`).
- Known gap: nothing moves you out of a place when it closes around you.

### Life layer (`lifeService.ts`)

- **Catch-ups** (`registerCatchUp(name, fn)`, imported in
  `services/catchUps.ts`): settle what fell due since last run (rent, careers,
  finance, social, …). Idempotent, each with its own "done up to" column. Run
  after every clock-moving action and on loading `/city`.
- **Feed**: `lifeService.log(game, kind, text, tone)` → `life_events`.
- **Endpoints**: new game actions use `gameAction(what, run)` from
  `$lib/server/gameEndpoint.ts`. Rule violations are `GameActionError`s with
  their HTTP status (`gameActionError.ts`).
- **Profile** (`profileLines` in `profile.ts`): what people can tell about
  you; a system that makes you visibly different adds a line.
- **Skills**: `lifeService.gainSkill(game, id, xp)`; levels 0-10 from
  `games.skills` JSON.
- Computed-not-stored is the pattern for anything seedable: stock prices,
  meme coins, news, trending tags, seasons, account counts. Seed on game id.

### City page and the phone

- `/city` is one screen: the place's art as a stage, HUD on top, encounter
  card and place info on the left, **Do here** on the right with only what
  this place offers. Panels act through `getCityActions()` (`cityContext.ts`).
- **Anything not about the place you're standing in goes in the phone**
  (`Phone.svelte` / `PhoneBody.svelte`, data from `phoneView()` in
  `$lib/server/phoneData.ts`). A new system's status card becomes an app or
  joins a folder (`FOLDERS`); only its at-a-place actions go in Do here.
- Apps in `$lib/components/apps/` take an `embedded` prop, are shared by
  their page and the phone (and the home computer), and lay out by
  **container queries**, not viewport breakpoints. Fixed dialogs inside the
  phone must be moved to `document.body` (the phone is transformed).
- The left sidebar lists the active life's encounters only.

## Systems — where to look

Read the code for details; these are the entry points and the non-obvious bits.

- **Needs** (`needs.ts`, `meals.ts`): hunger and fatigue 0-100, higher is
  worse. Fatigue 100 passes you out at the end of an action. Meals only at
  places; cooking at home needs a kitchen and groceries.
- **Food delivery** (`delivery.ts`, `deliveryService.ts`, `DeliveryPanel.svelte`,
  the phone's Nosh): any meal in `MEALS` brought home for a service and delivery
  fee, one order at a time. The catch-up `delivery` brings it to the door; waiting
  for it and eating it are in Do here at home.
- **Careers** (`jobs.ts`, `employmentService.ts`, `careerService.ts`): career
  ladders; `jobFor(game)` is the job you hold. Paid by the minute, one go per
  shift, missed shifts cost performance (3 in a row = fired), promotion at
  shift end. Shifts stay inside one day. Side hustles in `hustles.ts`.
- **The office, played** (`office.ts`, `officePapers.ts`, `officeEvents.ts`,
  `officeService.ts`, `OfficeDesk.svelte`): an `office-clerk` shift an hour at
  a time, instead of one Work click ("Coast through" still is). The in-tray
  (expense claims against the day's rules, marked again on the server),
  projects over several days pitched to three people, events, drawers, gossip.
  The boss and the other five roles
  (`STAFF`) are played by library characters (`castStaff`, `officeCast.ts`), who
  become coworkers; texts name them by role id, `{voss}` and `{voss:she|he|they}`
  (`fillOffice`). The day lives in `office_life.today` and each hour goes through `spendTime`;
  the `worked_shifts` row is written at the start and filled in at the end. The
  catch-up `office` settles a day you walked out on and projects past due. What
  people like in a meeting is computed (`tasteOf`) and **only sent once
  learned**. The tip from upstairs is read off the real SPIR price. What you did
  reaches scenarios (`officeTalk.ts`). A new event, project, rule or find is
  only data; ids and flags are stored. Balance: `scripts/sim_office.ts`.
- **Housing** (`homes.ts`, `housingService.ts`): weekly rent each Monday,
  eviction after 2 missed. Only your own home is a destination.
- **Property** (`properties.ts`, `propertyService.ts`): places you buy at
  Keystone Realty and let out, separate from the homes you live in. Rent less
  upkeep each Monday (catch-up `property`), always let for now; the
  `properties` row is where a tenant would go. Phone app in the Money folder.
- **Training, courses, mini games** (`training.ts`, `courses.ts`,
  `minigames.ts`): mini games are optional and scored in the browser; the
  server only clamps the score.
- **People** (`people.ts`, `peopleService.ts`): coworkers, regulars,
  relationship points, favours. `tiedHere` picks routine people before the
  random roll; `scenarioLines` tells the LLM about them. Copes with an empty
  library. Chat and text points taper within each in-game day
  (`taperedChatPoints`), so many days together beat one long chat.
  Favours arrive as a text from them (`text_favour_ask.txt`, a notice if the
  LLM fails) and are answered on a card in their thread
  (`/api/phone/[id]/favour`), after which they text back; outcomes get a
  text too (`text_favour_after.txt`). Helping someone move is in Do here.
  The phone's People app (`everyone`, `PeoplePanel.svelte`) lists everyone
  you've met or work with and what you've found out: rivalry, friends and
  rivals, secrets read, memories. **Rivals and drama never go in Activity**
  (`QUIET_KINDS` in `lifeService.ts`).
- **City life** (`events.ts`, `news.ts`, `transport.ts`, `wardrobe.ts`,
  `cityLifeService.ts`).
- **Money** (`stocks.ts`, `finance.ts`, `lottery.ts`, `casino.ts`,
  `memecoins.ts` and their services): nothing in Markets/Hopium takes time.
  Casino outcomes are thrown on the server only (`crypto.randomInt`); each
  round goes through `spendTime`. Returns sim: `scripts/sim_money.ts`.
- **Drop shipping** (`dropship.ts`, `dropshipService.ts`, `apps/MiddlemanApp.svelte`,
  `apps/middleman/`): an online shop, opened on the computer, watched from the
  phone too. **Meant to be hard**: a careless shop loses money. What sells is
  hidden (a product's knack, its audience, each audience's angles, a supplier's
  real quality) and computed from the life; the view only gives the clues
  (visitors, orders, ad comments, samples), **never the answers**. The catch-up
  `dropship` settles each day once it's over; takings are held `PAYOUT_DAYS`.
  Shady suppliers are met in Undertow, paid in VEIL, and can get the held money
  seized. A new product, supplier or ticket is only data; ids are stored.
  Balance: `scripts/sim_dropship.ts`.
- **Business** (`business.ts`, `businessService.ts`), **underworld**
  (`underworld.ts`, `underworldService.ts`, `reputationService.ts`,
  `rivalService.ts`), **goals/seasons/home life** (`goals.ts`, `seasons.ts`,
  `homeLife.ts`), **computer** (`computer.ts`, `/computer`).
- **Fight club** (`fightclub.ts`, `fightService.ts`, `FightClubPanel.svelte`,
  `FightModal.svelte`): a ladder of ten authored fighters at `fightclub`, fought
  one exchange at a time. The `fights` row holds the state; **their next move
  never goes to the client**, only the tell. Built on the skills `strength`
  (weights, heavy bag), `fighting` (sparring, fights) and `fitness`. Bruises
  heal with time, worked out when read (`bruisesNow`). The fight's time is
  spent when it ends; one left hanging is a loss (catch-up `fights`). Balance:
  `scripts/sim_fights.ts`.
- **Holidays** (`holidays.ts`, `holidayService.ts`): one per season, on a fixed
  day of it (28-day seasons, so always the same weekday). Their events are
  `HOLIDAY_EVENTS` in `events.ts` (`holiday` instead of `weekdays`); the closest
  contact texts on the day (`text_holiday.txt`); listed in the phone's Calendar.
  A new one is only data.
- **Plot twists** (`twists.ts`, `twistService.ts`, `TwistModal.svelte`):
  things that happen to you, as authored stories of a few steps. The catch-up
  `twists` starts one every few days, brings follow-ups when due and you're
  where they fit, and settles unanswered ones (`timeout`). One open at a time,
  none during an encounter chat. **Characters don't hear about them** (the user's
  choice), except the contact a story is about, who may text you (`tell`,
  `text_twist.txt`). A new story is only data; story/step/choice ids are stored.
- **Characters among themselves** (`drama.ts`, `dramaService.ts`,
  `tieService.ts`): the catch-up `drama` has something happen between two
  characters every half day or so, people you know more often. Each pair has a
  score (`character_ties`) that makes them friends or rivals. Incidents are
  authored data (ids are stored); most become a Lens post with the other one
  answering. Shown in Lens (The tea), the People and News apps, as talk
  overheard at public places, and in scenarios. `tieService` is the read side.
- **Arcade** (`arcade.ts`, `arcadeService.ts`, `ArcadeApp.svelte`,
  `components/computer/arcade/`): five canvas games on the computer, scored in
  the browser (the server only checks for a whole number). Time passes as you
  play: `arcade/start` stamps `games.arcadeStartedAt`, and the real minutes
  until the score comes in go through `spendTime` (`arcadeMinutes`). Weekly boards against rivals
  computed from the life, week and game; topping one when the week ends pays
  `ARCADE_WEEKLY_PRIZE` (catch-up `arcade`, rows marked `settled`). Sounds
  are Web Audio (`arcade/sounds.svelte.ts`, like the casino's); sparks,
  pop-ups and shake through `Effects` in `arcade/draw.ts`.
- **Hacking and the dark market** (`hacking.ts`, `hackMarks.ts`, `undertow.ts`,
  `hackService.ts`, `undertowService.ts`, `HackApp.svelte`,
  `UndertowApp.svelte`): two computer-only apps. A hack is a network of locked
  machines (eight kinds of lock: three in `hacking.ts`, the rest in
  `hackLocks.ts`; dealt by turns from `LOCK_FAMILIES`, so software for one kind
  stays worth it) against a trace that runs in **real time on
  the server's clock**; the pure reducer `hackStep` moves the state in
  `hack_sessions`, and `hackView` is all the client gets (**never send the
  password or closed machines' contents**). Who you can go for is
  what Blackout's **scanner** finds (`hackOpenings.ts`, `hackOpeningService.ts`):
  3, 5 or 7 openings by the computer's `power`, however big the library, rows in
  `hack_openings` that close on the game's clock and are replaced when looked at.
  Each has a slip (wifi, bad link, leaked password, old router) that sets where
  you start (`enterAt` turns the network around), how long it lasts, the trace
  and the chance they notice. Most show as a handset; **who it is never goes to
  the client until you're in** (`HackState.alias`). Bait (`hackers.baitFor`)
  makes one for somebody you know, a few days later if they click; a contract
  has its own, computed. Each hack is dealt anew by
  `startHack` from the data in `hackLoot.ts` (private files, bulk data, papers,
  moments, surprises such as a machine off the map), passing over what you had
  lately; a mark's papers beyond its authored ones are written by
  `content_hack_paper.txt`. A new one is only data. As you open a machine somebody may hit back (`hackAttacks.ts`,
  `HitBack.svelte`): a few seconds' game over the whole app, played in the
  browser, never during a lock or with a watchdog. Each lock and the attacks have software
  in Undertow (`ToolId`). The practice box has every
  lock and attack. What you took is only yours if you
  disconnect before 100%; the in-game time is spent then. The computer's `power`
  sets the targets, trace, copy speed and leech slots (`RIG`). Stolen files are
  decrypted one at a time in game time (`hack_files.readyAt`). Stolen private
  files are written by the Content LLM (`content_hack_file.txt`) with an
  authored fallback, and are true: `hackTalk.ts` puts them in the character's
  scenarios. With **Stolen Photos** on (`users.hackImages`, off by default), some are photos
  (`PHOTO`, only of who has Image Tags): the text saved with it is written first, then
  the Image LLM picks tags from it (`image_hack_photo.txt`) for Stable Diffusion
  (`hackService.takePhoto`, `hack_files.image`). Someone who notices, or whose secret you leak, may post about it on
  Lens (`socialService.postHack`); who knows it was you is cold to you there. Money is VEIL (1 = $1) in `hackers.wallet`, washed into cash.
  Catch-ups: `hacking` (leeches, a line left open) and `undertow` (parcels,
  washes, jobs past due). Its Groups tab
  (`pumpGroups.ts`, `pumpGroupService.ts`): pump and dump groups, one more per
  hacker rank, that say when a real Hopium coin is going up and when it's
  dumping. Computed like the coins; better groups are earlier and more honest,
  which is **never sent to the client**. Keep it readable at a glance: big text,
  one line per coin. Balance: `scripts/sim_pumps.ts`. A new mark, listing or job is only data; ids are
  stored. Balance: `scripts/sim_hacks.ts`.
- **The web** (`web.ts`, `webService.ts`, `$lib/server/web/`, `WebApp.svelte`,
  `components/computer/web/`): a browser on the computer. Every page is text in one
  small line format (`parsePage`), the authored sites (`citySites.ts`, `oddSites.ts`,
  `zeroLine.ts`) and the LLM's alike; **a new site is only data**. The source is on
  View source, `//` notes included, and hides clues. An address nobody authored is
  written by the Content LLM the first time (`content_web_page.txt`) and kept in
  `web_pages`; so are characters' homepages (`homepages.city/~name`) and the further
  results of a search. Boards (`boards.ts`: The Stoop, Forkful, Missed Connections, The
  Booth, guestbooks) get posts by characters, **written only when the browser is
  opened** (`charactersPost`), so a life without a computer costs no tokens: never move
  that to a catch-up. Whether a missed connection is about you is **never sent to the
  client**; answering yours makes them a contact (`web:missed`). What characters wrote
  reaches scenarios (`webTalk.ts`). A page takes `WEB_PAGE_MINUTES`, going back none
  (`quiet`). What you did there is in `web_flags`. Two hunts run through it: Norbert's
  snails (`SNAIL`) and the Zero Line (`zeroLine.ts` tells how it goes).
- **Mail** (`mail.ts`, `mailService.ts`, `MailApp.svelte`, `MailJobsPanel.svelte`):
  email on the phone and the computer. The catch-up `mail` writes notices from
  the feed (`NOTICES`, matched on kind and text) and brings `MAILS_PER_DAY`
  others: jobs, brand deals, recruiters, surveys, windfalls, letters, ads and
  phishing. A new mail is only data; ids are stored. **A genuine mail uses your
  name, never asks for money and has an address ending in `.city`**; phishing
  breaks at least two of those, and **the client is never told which is which**.
  A row whose `sentAt` is still to come hasn't arrived: that's how answers,
  payments and skimmed cards come later (`effect`). Another system sends one
  with `mailService.send`. Jobs at a place are done in Do here.
- **Spark and Lens** (`apps.ts`, `spark.ts`, `lens.ts`, `datingService.ts`,
  `socialService.ts`): matches are contacts with a pseudo location
  (`'app:spark'`, `'app:lens'`; read through `metPlaceLabel`). Match chance is
  never shown to the player. Lens posts stay hidden until the Content LLM has
  written them; no phone badge for Lens. With **Lens Photos** on
  (`users.lensImages`, off by default), a photo post by a character with Image
  Tags shows them instead of the place (`takePhoto`, `image_lens_photo.txt`,
  `social_posts.image`); the place's art stands in when it can't be made. Contacts, followers and commenters
  know your posts of the last days in texts and encounters (`lensTalk.ts`).
  Bios (`bioService.ts`, `dating_bios`) are one per character for every life and
  both apps, edited in the character profile; without one, a trimmed description.

## Encounters and chat

### Encounters (`encounterService.ts`)

- You meet characters by running into them in public places. Arriving,
  waiting, eating, working etc. roll once (`roll()`); meetups and routine
  people come before the random pick.
- **Optional: never open a chat without the player choosing**, except the
  Pulled Into Conversation setting (default off).
- **An encounter belongs to a moment**: every clock-moving action clears it.
- Approach kinds (`games.encounterApproach`): `player`, `character`,
  `situation:<id>`, `called`, `planned`, `stayed`; each has its narrator
  prompt (`encounter_*_intro.txt`). Stored, not derived.
- Anonymous strangers setting: name and image are **not sent to the page**.

### Encounter chat (`sceneService.ts`, `/scene/[conversationId]`)

- **Keyed on the conversation, never the character.** Scene conversations have
  `gameId` set and stay out of the library (every library lookup filters
  `isNull(conversations.gameId)`). Text threads are `isTextThread` and are
  filtered out of encounter queries.
- Context is rebuilt into `conversations.scenario` on every message
  (`buildScenario`) and replaces the card's scenario. First meetings add a
  strangers line (no crush yet, they don't know your name).
- The narrator never speaks for either side. Narrator messages are role
  `narrator`; notices (number swaps, meetups) are role `system` and are not
  turns.
- Each message you send moves the clock 1-2 minutes before the reply; rerolls,
  intros, scene actions and impersonate take no time.
- Failures on the way in are returned as `problems` and shown, not swallowed.
- World panel and scene actions: `ChatWorldPanel.svelte`,
  `worldStateService.ts`, `action_*.txt` on the Content LLM.

### Memory (`memoryService.ts`)

Encounters are summarised once ended (fire and forget, retried at the next
end), text threads a stretch at a time into `text_summaries`. Recalled into
the scenario under "Earlier:", budgeted by `users.sceneRecallPercent` of the
context window, newest kept.

### Phone: contacts and texting (`contactService.ts`, `textService.ts`)

- Numbers are swapped in encounters **by the character's choice**: the reply
  gets `number_exchange.txt` for that reply only and ends with
  `[NUMBERS EXCHANGED]`. Prompt add-ons like this are never stored.
- One text thread per contact per life; **one row per text line**. A reply's
  versions live on its first row. Each text you send costs `TEXT_MINUTES`.
  No texting during a live encounter or someone right here.
- `text_system.txt` is the user's Cupid-AI prompt: short texts by default.
  The thread reaches the prompt as one timeline with TIME PASSED / IN PERSON
  markers (`textTimeLines.ts`).
- Decision engine (`decisionEngineService`, `text_decision.txt`): photo,
  reaction, thought, mood/goal/state, each with its cooldown setting. Only
  characters with Image Tags send photos.
- Texts out of the blue are paced by the game clock (`textPacing.ts`,
  `games.nextTextAt`), fired in the background after actions.
- Strangers texting (`unknownNumbers.ts`, `unknownNumberService.ts`): wrong
  numbers and scams. Blocked and silent numbers leave Messages (rows stay).
- Meetups (`meetups.ts`, `contactService.planMeetup`) and their place
  (`placeService.ts`, generated text-only, id `place:<row id>`).

## Prompts and LLMs

- Prompts are `data/prompts/<key>.txt`; `data/prompts/personal/<key>.txt`
  (gitignored) overrides one. **Every prompt read goes through `readPrompt()`**.
  **Never put NSFW into a tracked default; never commit `personal/`.**
- Chat sends one system message with the conversation as a transcript in
  `{{history}}` (`llm.ts`). Placeholders in card text are filled too. The
  card's own `system_prompt` is not appended.
- **Never use a card's `personality` field in a prompt**: on many cards it's the
  author's blurb, telling a story about "you". The description covers it.
- `stripMetaNotes` cuts "this is a roleplay between consenting adults" notes.
- LLM calls go through `callLlm` (`llmCallService.ts`) with a config's
  settings, or `llmService` for chat. NanoGPT's key is read via
  `$env/dynamic/private`. Reasoning is OpenRouter-only.
- **Request Timeout**: each config's `requestTimeout` (seconds, default 120)
  is read through `requestTimeoutMs()`. Presets don't store it.
- The template's default model is retired on OpenRouter; pick models in
  Settings.

## Location art (`scripts/gen_scene.py`, `static/scenes/`)

One image per location and phase, `bytedance/seedream-v5.5` on NanoGPT (the
user prefers it). `gen_scene.py <loc> <phase> [--ref img] [--extra "…"]` builds
the prompt from `city.ts`; candidates in `art/scenes/` with a
`manifest.jsonl`. Make one hero per place, then other phases with `--ref` and
spell out what differs. Pick in `art/scenes/chosen.json`, publish with
`scripts/publish_scenes.py` (WebP). `sceneImage(location, hour)` gives the
path; pages hide missing art.

Newer places were made with the user's ChatGPT instead, through Codex on their
PC (`codex exec` or the `codex:codex-rescue` agent): prompts and steps in
`art/scenes/codex/`, results converted by hand to 1365×768 WebP in
`static/scenes/`. **When the user says ChatGPT, this is the way.**

## Database

- **`PRAGMA foreign_keys = ON`** in `db/index.ts` — without it cascades do
  nothing. Don't remove it.
- New NOT NULL columns: back up `local.db`, add them by hand with
  `ALTER TABLE … ADD COLUMN … NOT NULL DEFAULT …`, then `npm run db:push`
  (without `--force`) until "No changes detected". `local.db` holds the user's
  characters.

## Testing in the browser

Auth is a `userId` cookie: log in via `POST /api/auth/login`. The top nav has
a logout submit button, so select buttons by role/name. Delete test users
afterwards. A new route folder can 404 until the dev server restarts.

## Sibling Projects

All in `D:\Stuff\Coding\AI\`, same stack. Read the real code before porting.

- **AI-Chat-Template** — the base. Prompts live in `data/prompts/`, which is
  gitignored there; copy by hand.
- **Tenants** — most mature; source of game-layer patterns (scenes per place,
  scenario building, memory, narrator). Its `CLAUDE.md` is worth reading.
- **DynamicTavern** — earlier attempt (LLM-generated locations); ideas only.
- **Housemates** — NanoGPT image pipeline (`scripts/gen_furniture.py`).
- **Cupid-AI** — the user's texting app; source of the phone's texting,
  decision engine and settings.

## Commands

First run: `npm install`, `npx drizzle-kit push`, copy `.env.example` to
`.env`, `npm run dev`. For iPhone emoji:
`pip install fonttools uharfbuzz`, `python scripts/get_emoji_font.py`.

```bash
npm run dev       # dev server
npm run build     # production build
npm run check     # svelte-check (baseline 14 errors / 59 warnings)
npm run lint      # ESLint
npm run db:push   # push schema to SQLite
npm run db:studio # Drizzle Studio
```

## Environment Variables

```
OPENROUTER_API_KEY=sk-or-v1-...
FEATHERLESS_API_KEY=...             # optional
SD_SERVER_URL=http://127.0.0.1:7860 # Stable Diffusion (chat images)
NANOGPT_API_KEY=...                 # optional: NanoGPT LLMs; location art scripts
```

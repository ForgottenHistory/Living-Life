# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Project Overview

**Living-Life** — a life simulator built around AI character chat. You have an
apartment, travel around a city by clicking where to go, work for money, and
meet characters imported from character cards. Time runs on an hour-based clock,
and everything you do — travelling, working, sleeping, chatting — moves it
forward.

**Status:** built on the AI-Chat-Template (copied in, no git history). Done so
far: monochrome theme, renamed to Living Life, **game setup** (city name,
starting money; multiple saves, one active), and **the city view** — prebuilt
locations, travel (1 hour), wait (1 hour), and **employment** — find a job by
asking at a workplace, work shifts for pay, quit; **sleep** at home until a
chosen hour; **needs** — hunger and fatigue, eating out at the café, bar and ramen shop;
**location art** (one image per place and phase of the day);
**random encounters** with library characters in public places
(shown, can be ignored), and **encounter chat** — engaging opens a scene with
a narrator intro, each message moves the clock 1–2 minutes, Leave ends it;
the **World panel** and **scene actions** in it (from Tenants), and
**swapping numbers** in encounters, a **Phone** view in the left sidebar,
**texting** them, and **photos in texts** (a Cupid-style decision engine).

**The life-sim layer** (December 2026, built in parallel and merged): the
**housing ladder** up to a penthouse with weekly rent and eviction,
**careers** with ranks, performance and promotions, **side hustles**,
**skills** and training (gym, night classes, cooking at home), **people from
your routine** (coworkers, regulars, relationship levels, favours), **city
life** (weekly events, daily news, transport, wardrobe, weekly recap),
**stocks, a casino (slots, roulette, blackjack, Mines, Rocket, VIP levels) and a lottery**, a **bank, credit score and trading orders** in the Markets app, **owning a business**, **the darker
side** (the fixer, heat and arrests, a heist, reputation, a rival), the
**Spark** dating app, **Lens** social feed and **Hopium** meme coins, **life
goals**, seasons, a roommate and house parties, and **the home computer** (a
desktop with windows, gigs, notes). Each has its section below. New places without
art yet: `realty`, the four homes above the studio, `market`, `college`,
`wheels`, `boutique`, `casino`, `station`, `electronics`. **Existing databases need
`npm run db:push`** for the new columns and tables (all defaulted).

**Known baseline:** `npm run check` reports 14 errors / 59 warnings, all
inherited from the template and type-only (Vite doesn't type-check, the app
runs). Compare against this count; anything above it is a regression.

## Rules

- Don't git commit without permission
- Don't add features that were not part of original request
- Don't hardcode in arbitrary limits
- Styling needs to be consistent. Check other similar components first before implementation.
- **Go slowly.** Build one step at a time and make sure it works before starting
  the next. A smaller working slice beats a larger untested one.
- **IMPORTANT: Before writing new code, check how similar existing code handles
  the same task** — here first, then in the sibling projects below. Follow their
  patterns; don't assume.
- You can use Python for tools

## Tech Stack

Same as every sibling project, which is what makes porting between them cheap:

- **Framework**: SvelteKit 2 with Svelte 5 (runes)
- **Language**: TypeScript
- **Styling**: Tailwind CSS 4 with CSS custom properties in `src/app.css`
- **Database**: SQLite with Drizzle ORM
- **LLM Providers**: OpenRouter, Featherless & NanoGPT (any of the four LLM configs)
- **Real-time**: Socket.IO (custom Vite plugin)
- **Images**: Stable Diffusion via `sdService` (chat images), NanoGPT (scene art, planned)

## Design Decisions

### Base: AI-Chat-Template, not a fork of Tenants

Start clean from the template and **port** pieces in, rather than forking
Tenants and stripping its house layer. Porting keeps only what's understood and
needed; stripping leaves dead columns and assumptions behind.

### Clock: hours and minutes

Not Tenants' 4-phase day. The clock is a day counter plus `hour:minute`;
**actions cost time**:

- travelling between locations
- a work shift
- sleeping
- **chatting with characters** — a conversation advances the clock too

**Phases** (Tenants' four: Morning 06-12, Afternoon 12-18, Evening 18-22,
Night 22-06) are *derived* from the hour (`PHASES`, `phaseAt()` in `clock.ts`),
never stored: the stored truth is the hour and minute. They're what makes a
time of day feel different: both headers label the time with its phase
("Evening" over 20:30), and each place reads differently per phase (see The
City). Weekday is derived
from the day counter, as in Tenants (day 1 = Monday), never stored separately.

**Minutes exist for things shorter than an hour** (conversation). Rules about
the time of day — opening hours, shifts, travel arrival — are judged on the
**hour** only. Travel, wait and applying for a job add whole hours and keep the
minute (09:37 → 10:37). Work and sleep end **on the hour** (shift end, wake
hour), so they take exact minutes: `addMinutes()`, `minutesLeftInShift()`,
`minutesUntilWake()`. Durations show as "9 hours 20 minutes"
(`durationLabel`); money as `formatMoney()` in `src/lib/game/money.ts` (cents
only when there are any).

### Image generation: two separate paths

- **Chat images keep `sdService`** (Stable Diffusion, from the template). Don't
  remove or replace it.
- **Location art** uses **NanoGPT**, following Housemates' approach (see
  Location art below).

### Theme: black and white

Monochrome: black backgrounds, white text, greys for hierarchy. No hue accent —
the location art carries the colour. All colours go through CSS custom
properties in `src/app.css`; **never hardcode hex colours in components.**
Check text/background pairs for WCAG AA contrast (lowest today:
`--text-muted` on `--bg-tertiary`, 5.18:1).

**The accent is white**, so text drawn on an accent fill (buttons, active tabs,
avatar placeholders, `group-hover:bg-[var(--accent-*)]`) must use
`text-[var(--on-accent)]` (black), **never `text-white`** — it would vanish.
The template used `text-white` there; all 58 were switched.

Status colours (`--success`, `--warning`, `--error`) keep their hue on purpose:
they carry meaning, not decoration. So do **phases** (`--phase-<id>`: the time
and its phase label are written in the phase's colour, both headers and the
time-passing screen) and **need levels** (`--need-<tone>`, fine → critical,
`NeedLevel.tone`). Tailwind needs whole class strings, so the class maps live in
`src/lib/components/game/tones.ts`.

**Your texts in the phone chat are deep blue** (`--user-bubble-from/to`): the
bubbles are the main thing to look at there, and the user chose colour over
white (too bright) and grey (blended in). Theirs stay dark grey.

**The casino app is the one loud exception** (the user asked for "flashy
colors, tons of bullshit everywhere"): purple/wine background, gold rims,
neon text, chasing marquee bulbs, poker chips, green felt, a red slot
cabinet, a flashing WINNER banner and a coin shower on wins. It still goes
through custom properties (`--casino-*`) and classes (`.casino-*`) in
`app.css`, used only under `.casino`; animations stop with reduced motion.
Those classes are unlayered CSS, so they beat Tailwind utilities on the same
property: don't set a colour in a `.casino-*` class that a component
overrides with a utility.

`src/routes/hero/` is the template's standalone GitHub banner and doesn't use
`app.css` — ignore it for theming.

### City: prebuilt, not generated

The city's locations are **authored and fixed** — a known set of places
(apartment, workplace, café, park, …) defined ahead of time. **Not**
DynamicTavern's approach of an LLM inventing locations on the fly. Setup does not
ask for locations; the city comes with them.

**The apartment is prebuilt too** — a small studio, and simply the first
location in the city. The player doesn't describe it. Setup is for the city, not
the home.

## Game Layer

### Lives (`games` table)

One row per save: `cityName`, `locationId`, `jobId` (null = unemployed),
`encounterCharacterId` (who you've run into, if anyone), `encounterApproach`
('player' | 'character' | 'called' | 'stayed' | 'planned', who made the move), `encounterActivity` (what you
were doing when it rolled),
`encounterConversationId` (the live chat with them, once engaged), `day`,
`hour` (0-23), `minute` (0-59),
`money`, `hunger`, `fatigue` (0-100), `isActive`. **One active game per user** — `createGame()` and
`setActiveGame()` deactivate the others in the same transaction
(`gameService.ts`, ported from Tenants' `houseService`).

A new life starts on day 1 (Monday) at `DEFAULT_START_HOUR` (08:00) with
`DEFAULT_STARTING_MONEY` unless the form overrides it. Clock helpers
(`weekday`, `hourLabel`, `clockLabel`) live in `src/lib/game/clock.ts`, shared by
client and server.

Routes: `/` (home: start screen, or the active life with **Continue** + other
saves to Play or Delete), `/game/new` (setup form → straight into `/city`, as
Tenants goes to `/house`), `/city` (the game view; redirects home without an
active life). API: `POST /api/games`, `POST /api/games/[gameId]/activate`,
`DELETE /api/games/[gameId]`, `POST /api/games/[gameId]/travel`
(`{ locationId }`), `POST /api/games/[gameId]/wait`,
`POST /api/games/[gameId]/job/apply` (`{ jobId }`),
`POST /api/games/[gameId]/job/quit`, `POST /api/games/[gameId]/work`,
`POST /api/games/[gameId]/sleep` (`{ wakeHour }`, default `WAKE_HOUR`),
`POST /api/games/[gameId]/eat` (`{ mealId }`),
`POST /api/games/[gameId]/call-over` (`{ characterId }`),
`POST /api/games/[gameId]/encounter/dismiss`,
`POST /api/games/[gameId]/encounter/engage` (→ `{ conversationId }`),
`POST /api/scenes/[conversationId]/send` (`{ message }`),
`POST /api/scenes/[conversationId]/impersonate` (`{ style }`),
`POST /api/scenes/[conversationId]/leave`,
`GET|POST /api/scenes/[conversationId]/world`,
`POST /api/scenes/[conversationId]/action` (`{ type, item? }`),
`POST /api/scenes/[conversationId]/move` (`{ locationId }`),
`POST /api/scenes/[conversationId]/pass-time` (`{ minutes }`),
`POST /api/scenes/[conversationId]/sleep` (`{ wakeHour }`). Pages:
`/scene/[conversationId]`, `/phone/[characterId]` (a text thread).
`POST /api/phone/[characterId]/send` (`{ message }`),
`POST /api/phone/[characterId]/regenerate`, `POST /api/phone/[characterId]/version`
(`{ index }`), `PATCH|DELETE /api/phone/[characterId]/messages/[messageId]`,
`POST /api/phone/[characterId]/impersonate` (`{ style }`), `GET /api/contacts`.

### The City (`src/lib/game/city.ts`)

`LOCATIONS` is the authored list: id, name, description, opening hours (null =
always open; `close` < `open` means past midnight, e.g. the bar 18:00–02:00).
Each location also has `atPhase`, one line per phase for what it's like right
now (the café's morning rush, the park emptying out at dusk); `placeAt(location,
hour)` picks it. `description` is what the place *is*, so keep time-of-day
detail out of it. Both go into the encounter scenario ("It is Monday evening,
20:30. <description> <atPhase line>") and the city page's "You are at" card.
Closed phases are written too, because of the known gap below.
The apartment is `HOME_LOCATION_ID`, where every life starts.

**Location ids are stored** in `games.locationId`. Renaming a location is free;
changing or removing an id strands saves standing there, so `getLocation()`
falls back to the apartment.

**Time moves only on the server**, through `gameService.travel()` / `wait()`;
`addHours()` in `clock.ts` handles the midnight rollover. The client never sends
a time.

**Travel is judged on arrival, not departure**: `TRAVEL_HOURS` pass, then the
destination must be open at the new hour, or it's refused with a 409 naming
when it opens. The city view mirrors that (cards greyed "Closed when you'd
arrive"). Rule violations are `GameActionError`s carrying their HTTP status.

**Time passing is shown, not just applied.** Travel, wait, eat, apply, work
and sleep cover the city page with `TimePassing.svelte` (`passTime()` in the
page): it shows the clock and needs as they were, then runs both to the
server's result (~1.6 s, instant with reduced motion). Afterwards the notice
adds what changed: "1 hour passed · Hunger 20 → 28 · Fatigue 10 → 16" (no
duration for work and sleep, whose notice already says it).

**Sleep with {name}** (`sceneService.sleepTogether()`): in the apartment while
someone's over (the live encounter is there, e.g. after going home together),
Do here offers it beside Sleep, with the same `SleepModal` (`title` prop). Sleep
as usual (on the hour, needs asleep); last night's encounter **ends** and
they're a **new encounter** in the morning, approach `'stayed'` (card "Stayed
the night / Mara is still here."). Last night is summarised before it returns
(`summariseEndedNow`, awaited), so the morning's scenario recalls it. Engaging
opens a new scene: "X spent the night at Y's place … just woken up", the
narrator's `encounter_stayed_intro.txt` (waking up, inventing nothing the
"Earlier:" lines don't say), then they open. Plain Sleep still ends the
encounter.

**The encounter card** says how they came to be here until you engage (run
into / comes over / here to meet you / still here), then "With you / Mara is
with you." once you're talking, since the first wording stops fitting after
going somewhere together.

**Sleep** is only possible in the apartment. **Sleep…** opens `SleepModal`
(`src/lib/components/game/SleepModal.svelte`): a grid of the next 24 hours,
ordered from the next hour so it reads forward in time, preselected to
`WAKE_HOUR` (08:00) each time it opens, with a "wake up tomorrow at … · N hours
of sleep" summary. You wake at `wakeHour`:00, so a nap from 22:40 to 08:00 is
9 hours 20 minutes. `hoursUntilWake(hour, wakeHour)` is never zero — picking the
current hour means this time tomorrow. The server validates `wakeHour` is an
integer 0-23.

**Known gap:** nothing moves you out of a place when it closes around you —
waiting in the café past 19:00 leaves you there. Undecided.

Layout is a **scene stage on one screen** (`xl` and up the page never
scrolls; below that the panel drops under the stage and the page scrolls):
the place's art fills the page, with the HUD over it (back, city, Day /
phase+time / Job with next shift / Home / Money / needs; it carries its own
shading so it stays readable when it wraps). Left: notices at the top (a
glass card, dismissable), and at the bottom the encounter card over the
place's name, phase line and description. Right: the **Do here** panel
(glass, scrolls inside itself): Go somewhere and the quick row (Wait, Call
over, Sleep) pinned at its top, then **only what this place offers** (Work,
Eat, the systems' panels). **Anything that isn't about the place you're
standing in goes in the phone, not on the page.**

**The phone** (`Phone.svelte` loads it, `PhoneBody.svelte` is the device;
mounted by `MainLayout` on every game page, `GAME_PATHS`). On the city page
its top edge peeks up from the bottom of the stage (`handle="peek"`, placed
by MainLayout's `phoneAnchor`); on other pages, which have things along the
bottom (a chat's input), it's out of sight with a tab on the right edge
(`'tab'`). Opening slides it over a dimmed page (Escape, the home bar or the
backdrop go back a step, then put it away). Home screen: the clock, an **Up
next** card (next shift, meetups, rent, soonest first), a grid of apps and a
dock (Messages, Activity, Calendar, Wallet). Apps are the existing cards
rendered inside the phone: **Messages** (contacts, and their threads),
**Activity** (`LifeFeed`), **Calendar**, **Wallet** (cash, rent owed via
`HousingPanel part="owed"`, `PortfolioCard`), **News** (`WhatsOnPanel`),
**Career** (`CareerPanel part="mine"`), **Skills**, **People** (favours,
coworkers, regulars), **Business**, **Reputation**, **Goals**, **Memories**
(Remembered), **Casino** (`CasinoApp`). **Folders** (`FOLDERS` in `PhoneBody.svelte`) keep the grid to two rows
without scrolling: Money (Markets, Hopium, Casino, Business), Social (Lens,
Spark), Life (Skills, Reputation, Goals, Memories); a folder sits where its
first app would be and shows its apps' badges summed. Opening one blurs the
home screen; a click outside, Escape or the home bar closes it. **A new app
either joins a folder or stays a tile of its own.** Badges: unread texts, feed lines since you last opened
Activity (`localStorage phoneFeedSeen:<gameId>`), meetups, open favours,
raise requests, rent owed; their sum shows on the closed phone.

- **Data:** `phoneView()` in `$lib/server/phoneData.ts`, served by
  `GET /api/phone-home`; `Phone.svelte` refetches whenever the page's data
  changes or `contactsUpdated` fires (cache in `$lib/stores/phone.ts`). The
  city page's own load only has what the stage and Do here need.
- **Actions:** on the city page the phone's panels act through the page
  (`getCityActions()`); elsewhere `PhoneBody` sets the same context with its
  own runner (no time-passing screen, notices inside the phone).
- **Markets, Spark, Lens, the casino and text threads open inside the phone too.** Each
  is a component in `$lib/components/apps/` (`MarketsApp`, `SparkApp`,
  `LensApp`, `CasinoApp`, `TextThread`) with an `embedded` prop, used by both its page
  (`/markets`, `/apps/dating`, `/apps/social`, `/casino`, `/phone/[characterId]`, now
  thin wrappers) and the phone, with the same data: `marketsData` /
  `sparkData` / `lensData` / `casinoData` / `threadData` in `phoneData.ts`, for the phone
  through `GET /api/phone-app/[app]` and
  `GET /api/phone-app/thread/[characterId]`. They lay out by **container
  queries** (`@container`, `@2xl:`), not viewport breakpoints, so they fit
  the phone's width. **Any link to `/phone/<id>` inside the phone opens that
  thread in the phone** (`onLink`). The embedded thread has no portrait or
  Remembered panel (the phone's header shows their face, name and how close
  you are; mood, state and a meetup sit as small chips over the texts), and moves its `MeetupModal`
  out to `document.body` (the phone is a transformed box, which would trap a
  fixed dialog).
- **A new system's status card becomes an app (or joins one) in
  `PhoneBody.svelte`; only its actions at a place go in Do here.**
  `CareerPanel` and `HousingPanel` take `part` to split the two.
- Sections below written before the phone say a card is "in the side
  column" or on the city page's Apps card: those are phone apps now.
- **The left sidebar has no Phone view any more** (it was Encounters |
  Phone, with Spark / Lens buttons): contacts and texting are in the phone.
  The sidebar is encounters only. `MainLayout` still loads contacts for the
  one thing it shows: the toast when someone texts you out of the blue
  (always shown now, not only with the sidebar collapsed), and it dispatches
  `contactsUpdated` then so the phone's badge updates. Sections below that
  mention the sidebar's Phone view, its badge or its rows mean the phone's
  Messages app.

**Go somewhere** is the button at the top of Do here ("N of M open when you'd arrive") that
opens `TravelModal.svelte`, since the city keeps growing: a grid of picture
cards (the destination's art at the *arrival* phase, greyed when closed on
arrival) in sections by **kind**, with chips (All, then each kind) to show
one. Each location has a `kind` from `LOCATION_KINDS` in `city.ts` (Home,
Food & drink, Nightlife, Outdoors, Fitness, Work; the list's order is the
sections' order). **A new location picks a kind**; a new kind goes in that
list. The same modal is the encounter's Go somewhere together.

### Location art (`scripts/gen_scene.py`, `static/scenes/`)

One image per location **and phase** (32 for 8 places), anime background
style, **`bytedance/seedream-v5.5`** on NanoGPT (~$0.02-0.03 each, ~35 s).
nano-banana-2.1 was tried and looked more anime and followed text more closely,
but the user preferred Seedream.

- `python scripts/gen_scene.py <locationId> <phase> [--ref img] [--extra "…"]`
  builds the prompt from the location's `description` + `atPhase` line in
  `city.ts`, plus one STYLE suffix. Candidates go to
  `art/scenes/<loc>_<phase>_<i>.png` (gitignored); `manifest.jsonl` logs
  model, prompt, refs and cost.
- **Workflow:** one hero per place in an open phase, then the other phases with
  `--ref <hero> --extra "The same room as the reference image, same layout and
  furniture, only the time of day has changed"`. Seedream keeps the room very
  consistent this way, but also keeps the hero's crowd and light: phases that
  differ a lot (empty mornings, closed nights) need the difference spelled out
  in `--extra` (who's there, lights off, cool early light).
- Closed phases (`atPhase` starting "Closed") get "nobody except anyone this
  description mentions" — without it the closed café filled with customers.
- `art/scenes/chosen.json` picks a candidate per location and phase;
  `python scripts/publish_scenes.py` writes them as WebP to
  `static/scenes/<loc>_<phase>.webp` (~100 KB each). `sceneImage(location,
  hour)` in `city.ts` gives the path. **A new location needs its four images.**
- Shown as the city page's stage (hides itself if the file is missing), as the
  travel picker's cards, behind the time-passing screen (fading from where
  you were to where you end up, under a 70% black scrim) and behind encounter
  chats when Scene Stage is on.

### Employment (`src/lib/game/jobs.ts`, `employmentService.ts`)

**One of the core gameplay systems.** Every life starts **unemployed**; finding
work means walking the city.

- **Jobs are prebuilt and belong to a location** (`JOBS`: barista at the café,
  office clerk, bartender). Each has `hourlyPay`, `workdays` (weekday ids) and a
  `shift`. Stored as `games.jobId`; same id caveat as locations — `getJob()`
  returns null for an unknown id, which reads as unemployed.
- **Found by asking where they are.** You must be at the job's location while
  it's open. **Hiring is instant** for now and costs `APPLY_HOURS` (1).
  Interviews can layer on later.
- **One job at a time.** Applying while employed is a 409 — quit first.
  **Quit** takes no time.
- **Work runs the rest of the current shift and pays on the spot.** You must be
  at the workplace, on a workday, inside the shift. **Paid by the minute**
  (`payFor`): arriving at 09:40 for a 09:00 shift = 40 minutes less pay.
  **You pick when to clock out** (`ShiftEndModal`: the hours from the next
  one to the shift's end, preselected to the end; `POST …/work`
  `{ endHour }`, default the end). Leaving early pays less and earns its
  share of the shift's performance ("left early" in the note). **One go per
  shift**: once there's a `worked_shifts` row for today at that career
  (`employmentService.workedToday`, also in the city page's data), Work reads
  "Clocked out for today" and the server 409s. The 409 for off-shift names the next shift.
- **Shifts stay inside one day** (`end` <= 24; the bartender's 18:00–24:00 ends
  at midnight and rolls the clock to the next day). Allowing past-midnight
  shifts would mean deciding which day a 01:00 hour belongs to. Each shift must
  also fit inside its location's opening hours.
- **Missed shifts** now cost performance and can get you fired (see Careers).

### Needs (`src/lib/game/needs.ts`, `meals.ts`)

**Hunger and fatigue**, ported from Housemates' `systems/needs.ts` for the
player. Stored on the life (`games.hunger`, `games.fatigue`, 0-100, **higher is
more pressing**). Rates are per in-game minute; the tuning is Housemates'.

- **Everything that moves the clock goes through `spendTime(game, minutes,
  activity)`** (`'awake' | 'asleep' | 'eating'`), which returns the new clock
  and needs to set. New clock-moving actions must use it too, or needs freeze.
- **Hunger** fills in 12 waking hours, at half rate asleep
  (`ASLEEP_HUNGER_FACTOR`), and empties during a meal. **At 100 you can't
  work** (409, "Too hungry to work" on the button).
- **Fatigue** fills in 16 waking hours (eating counts as awake) and empties
  over 8 hours of sleep. **At 100 you pass out**: you wake up at home once it's
  cleared (`minutesToRest`), the encounter is cleared instead of rolled, and the
  action returns `passedOut` (minutes) for the city page's notice. Judged at the
  **end** of an action, so a shift that exhausts you is still paid. **Not
  mid-chat**: chat moves needs but fatigue stops at 100, and the next action
  outside it passes you out.
- **Meals** (`MEALS`) belong to a location like jobs: café, bar and ramen shop. **No
  bought meals at home**, so hunger sends you out; homes with a kitchen can **cook**
  from groceries bought at the supermarket (see Skills and training), which still
  means a trip out. Eating needs the place open and
  the money, takes `MEAL_MINUTES` (30), and rolls an encounter like waiting.
- Clock-moving actions return `{ game, passedOut }` (work adds `minutes`,
  `earned`; sleep returns `{ game, minutes }`).
- Labels (`hungerLevel`, `fatigueLevel`, Housemates' thresholds) show in the
  city header as `NeedMeter`: the word in its tone's colour over a bar, since
  the word only changes at thresholds.
- Characters don't see your needs yet (not in the scenario).

### The life layer (`lifeService.ts`, `$lib/game/homes.ts`, `skills.ts`, `profile.ts`)

Shared plumbing for the life-sim systems (housing, careers, skills, …).

- **Catch-up** (`lifeService.catchUp(game, userId)`): handlers registered with
  `registerCatchUp(name, fn)` settle whatever fell due since they last ran
  (rent each Monday, …). **Idempotent**: each keeps its own "done up to" column
  on the game. Runs after every clock-moving action in `gameService` /
  `employmentService` / `housingService` / sleeping together (the returned game
  is the caught-up one) and on loading `/city` (chat and texts move the clock
  too). A module that registers one is imported in `services/catchUps.ts`.
- **Feed** (`life_events`, `lifeService.log(game, kind, text, tone)`): the city
  page's **Lately** list (`LifeFeed.svelte`), newest first. Anything worth
  telling the player goes here.
- **Panels**: the city page lends `act` / `passTime` / `busy` / `setNotice` to
  child components through `cityContext.ts` (`getCityActions()`), so a system
  adds its own panel (`HousingPanel.svelte`) with one line in Do here. Rows use
  `ActionRow.svelte` and the classes in `buttons.ts`.
- **Endpoints**: new game actions use `gameAction(what, run)` from
  `$lib/server/gameEndpoint.ts` instead of repeating the cookie/id/error code.
- **Profile** (`profileLines(game, userName)` in `profile.ts`): what people can
  tell about you (home, job, notable skills), in both the encounter and the text
  scenario as "About {user}: …". A system that makes you visibly different adds
  a line there.
- **Skills** (`skills.ts`): experience per skill in `games.skills` (JSON);
  levels 0-10 derived (`levelFor`), each level costing more.
  `lifeService.gainSkill(game, id, xp)` returns the column to set and logs a
  level-up.

### Housing (`homes.ts`, `housingService.ts`, `HousingPanel.svelte`)

The ladder: Studio (the `apartment`) → One-Bedroom Flat → Riverside Loft →
Townhouse → Skyline Penthouse. Each is a `kind: 'home'` location in `city.ts`
(no art yet beyond the studio) with rent, sleep quality and perks (kitchen,
host, gym, study, party) in `HOMES`.

- `games.homeId` (null = evicted). Only your own home is a destination
  (`destinations()`, and `assertCanTravel` refuses the others).
- **Renting** at **Keystone Realty** (`realty`, kind `services`, 09-18): deposit
  plus the first week (`moveInCost`), `SIGN_LEASE_HOURS`; not with rent owed.
- **Rent** is taken each Monday by the `rent` catch-up (`rentDueDay`, first due
  day 8). Short → `rentOwed` and `missedRent`; `EVICTION_AFTER` (2) in a row
  and you're evicted: `homeId` null, the debt stays, sleep on the park bench
  (`ROUGH_SLEEP_QUALITY`). Owed rent can be paid from anywhere (no time).
- **Sleep quality** scales fatigue relief (`advanceNeeds(…, sleepQuality)`).
  Passing out wakes you at home, or on the park bench.

### Careers (`jobs.ts`, `hustles.ts`, `employmentService.ts`, `careerService.ts`, `CareerPanel.svelte`)

Jobs are now **career ladders** (`CAREERS`): barista (café), office clerk →
executive, bartender, trainer (gym), chef (Noodle Lantern), promoter (The
Brass Monkey, door staff → club manager), realtor (Keystone Realty). Each rank
sets title, `hourlyPay`, `shift`, `workdays` and what it takes to get there
(`requires`: performance, shifts at the rank below, skill levels). Only the
Executive ($3,800/week) and Partner ($3,400) clear the penthouse's rent; that
takes ~60+ shifts and high skills. This supersedes Employment's "missed
shifts have no consequence".

- **Stored:** `games.jobId` is the career id (old saves keep working),
  `jobRank` (0 = entry), `jobPerformance` (0-100), `jobMisses` (in a row),
  `rankShifts`, `jobSince` / `careerCheckedTo` (`absMinutes()`, minutes since
  day 1). `getJob(id)` is the entry rank; **`jobFor(game)` is the job you hold**
  (the city page, HUD, profile and `work` use it); `jobsAt(place, game)` shows
  your own career at your rank. `NO_CAREER` (careerService) clears it all
  (quit, fired); rank is lost on quitting.
- **Performance** (constants in `jobs.ts`): a full shift on time
  (`LATE_GRACE_MINUTES`) +6; a shorter one (late, or clocking out early) its
  share of 6, and late −3 on top; ravenous / exhausted
  at the start −3 each. **Missed shifts** −12: the `careers` catch-up walks
  every shift that ended since `careerCheckedTo` (and started after
  `jobSince`, so the shift you were hired during isn't yours to miss) with no
  `worked_shifts` row for its day. `FIRED_AFTER_MISSES` (3) in a row and you're
  fired (feed). A worked shift resets the count.
- **Promotion** at the end of a shift once `promotionNeeds()` are all met:
  next rank, performance back to 50, logged and in the work notice
  (`careerNote`). Shifts grant the career's `skillXp` per hour worked.
- **Side hustles** (`hustles.ts`, `POST /api/games/[gameId]/hustle`
  `{ hustleId }`): **courier** (at Noodle Lantern while open, 10-23, 1 hour, $12 + a
  random tip, fitness) and **busking** (City Park, 08-22, 2 hours, tips from
  creativity/charisma × crowd by phase × luck). Clock-moving like wait: roll an
  encounter (`hustled:<id>` activity, `activityLine` says what you were doing).
- **UI:** `CareerPanel` in Do here: your rank, pay, a performance bar
  (need tones), misses, the next rank's needs (✓/○), the ladder; ladders of
  the careers where you stand; side hustles here. Work/Apply stay in the page's
  Work rows.

### Skills and training (`training.ts`, `courses.ts`, `trainingService.ts`)

The ways to grant skill experience (`lifeService.gainSkill`). Every training
action moves the clock through `spendTime` and rolls the encounter (activity
`waited`) like waiting; panels: `TrainingPanel.svelte` in Do here (only what's
available where you are) and `SkillsPanel.svelte` in the right column (level
and a bar per skill, and your classes). A level-up shows in the notice and the
Lately feed.

- **Training** (`TRAININGS`, `POST …/train` `{ trainingId, minutes }`, minutes one
  of its `durations`): **Work out** at City Gym (`GYM_DAY_FEE` per visit, or a
  `GYM_MEMBERSHIP_PRICE` membership for `GYM_MEMBERSHIP_DAYS`, `games.gymMemberUntilDay`,
  `POST …/gym/membership`, no time), **Go for a run** in City Park (free), **Home
  gym** (the `gym` perk), **Study** (logic) and **Practise creativity** at home
  (the `study` perk gives `STUDY_PERK_FACTOR`). Exercise works needs harder:
  `extraFatigue` / `extraHunger` are added before `spendTime`, so passing out is
  still judged at the end and the experience is still granted.
- **Selling work**: from creativity `SELL_MIN_LEVEL`, practice fills
  `games.artProgress`; each `PIECE_MINUTES` finishes a piece (`artPieces`).
  **Sell one** from anywhere (online, no time, `POST …/art/sell`) for a random
  price around `PIECE_VALUE_PER_LEVEL` × level.
- **Cooking**: **FreshWay Supermarket** (`market`, kind `food`, 07-23, under the
  gym) sells groceries (`GROCERY_PRICE` a meal, `games.groceries`, `POST
  …/groceries` `{ count }`, `GROCERY_SHOP_MINUTES`). **Cook** at home with a
  `kitchen` (`POST …/cook`): `cookMinutes` awake (shorter with cooking level),
  then `MEAL_MINUTES` of `'eating'`, one grocery, `COOK_XP`. Pass out while
  cooking and you keep the grocery.
- **Night classes** at **Riverside Community College** (`college`, kind
  `learning`, 12-22): `COURSES`, one per logic / creativity / charisma /
  cooking, each on fixed weekdays and hours. **Enrol** (`POST …/course/enroll`
  `{ courseId }`, fee up front, no time, once per course) signs you up for the
  next `weeks × weekdays` sessions (`course_enrollments`, `endDay` = the last).
  **Attend** (`POST …/course/attend`) at the college during a session, once a
  day, runs to its end like a shift, experience by the minute. The `courses`
  catch-up ends a course once its last session is over: a bonus of
  `completionXp` × the share attended and a feed line. Missing a session just
  loses it.
- **Charisma from talking**: `CHAT_CHARISMA_XP` per line you say in an
  encounter (`sceneService.send`), `TEXT_CHARISMA_XP` per text you send
  (`textService.send`); empty sends (Generate) give none.
- New locations `market` and `college` have **no art yet**.

### Mini games (`$lib/game/minigames.ts`, `MiniGameModal.svelte`, `components/game/minigames/`)

A short round before a **work shift**, a **training session** or a **night
class**, themed on what you're doing. **Optional**: the modal opens on
Work / a training duration / Attend with Skip and Play (and "Stop and skip"
mid-round); skipping keeps the old result. The action runs after it either way.

- Three kinds, each themed per career / training / course (`CAREER_GAMES`,
  `TRAINING_GAMES`, `COURSE_GAMES`): **orders** (`OrdersGame`: memorise an
  order, make it in the same order; barista, bartender, chef, promoter,
  creativity practice, drawing, speaking and cooking classes), **timing**
  (`TimingGame`: stop the marker in a shrinking zone, Space or the button;
  trainer, gym, home gym, run), **figures** (`FiguresGame`: sums, multiplying
  or number sequences against the clock, keys 1-4; clerk, realtor, study,
  the logic class). A career or training with no entry just has no game.
- Score 0-1, played and scored in the browser; the server only clamps it
  (`parseMiniGameScore`). Sent as `miniGame` to `/work`, `/train` and
  `/course/attend`. A shift gets `miniGamePerformance` (up to
  `MINIGAME_PERFORMANCE_BONUS`, +4, shown as "+4 for a sharp shift" in the
  performance note); a session `miniGameXp` (up to `MINIGAME_XP_BONUS`, +50%).
- The city page owns the modal and lends `playMiniGame` through
  `cityContext` (optional: the phone's runner has none, so no game there).
  Cooking at home has no game yet.

### People from your routine (`$lib/game/people.ts`, `peopleService.ts`)

Characters come from your life, not only from chance. Tunables and pure
helpers in `people.ts`; tables `coworkers`, `regulars`, `place_visits`,
`people_state`, `favours`, plus `contacts.relationship`. All of it copes with
an empty library (nobody is assigned, nobody turns up).

- **Coworkers** (`peopleService.hire`, called from `employmentService.apply`):
  1 to `MAX_COWORKERS` library characters on your job's staff, people not yet
  tied to you first. **Quitting keeps them as former coworkers** (`leftDay`
  set; the scenario says "used to work with"), and taking the same job again
  brings the same people back.
- **Regulars**: each public place gets one library character the first time
  it's rolled or shown, with usual hours (`pickRegularHours`: `REGULAR_HOURS`
  inside opening hours). Arriving, waiting and eating there count as visits
  (`place_visits`, counted in `roll`); at `REGULAR_AFTER_VISITS` you're a
  regular too (a Lately line).
- **The roll** (`encounterService.roll`): your meetup first, as before; then
  `peopleService.tiedHere`: after a shift a coworker (`COWORKER_CHANCE`),
  else the place's regular in their hours (`REGULAR_CHANCE`); otherwise the
  random library pick at `ENCOUNTER_CHANCE`. Approach 50/50 as usual.
- **Scenario** (`scenarioLines`, in both `sceneService.buildScenario` and the
  text scenario): coworkers (worded as knowing each other by sight on a first
  meeting), the regular (at the encounter's place; any place for texts, and
  "seen each other around" once you're a regular too), how close you are, and
  any open favour.
- **Relationship** (`contacts.relationship`, points; `relationshipLevel`:
  Strained < 0, Acquaintance, Friend 25, Close Friend 70, Best Friend 150; no
  romance track): every encounter line and text from either side counts
  (`credit`, a "done up to" message id in `people_state`, compare-and-set; run
  by the `people` catch-up, `GET /api/contacts` and the thread page). Kept
  meetups up, stood up (`textService.missedMeetups` → `stoodUp`) down, favours
  a lot either way. Shown small in the phone rows and as a pill in the thread
  header.
- **Favours** (`favours`, the `people` catch-up): `FAVOUR_CHANCE_PER_HOUR`
  for each hour since the last check, one open favour per contact, not while
  you're with someone. Kinds: **move** (be at a public place at a time, Do =
  `MOVE_HOURS` through `spendTime`, from the hour for `MOVE_WINDOW_HOURS`),
  **event** (saying yes plans a meetup with `contactService.planMeetup`; the
  meetup kept/stood up settles it), **loan** (money handed over on yes; paid
  back after `LOAN_REPAY_DAYS`, `LOAN_REPAY_CHANCE`). Fixed templates, no LLM:
  a `role: 'system'` notice in their thread and a Lately line for each ask and
  outcome. Unanswered by `answerBy` = ignored; yes but not done = missed;
  backing out counts as missed. `FavoursPanel.svelte` (Say yes / Lend / Say
  no / Back out / Help) and `PeoplePanel.svelte` (coworkers, this place's
  regular, your visits; names hidden for strangers) in the city page's side
  column. `POST /api/games/[gameId]/favours/accept|decline|do`
  (`{ favourId }`).
- **Known gap:** replacing an event favour's meetup with another plan leaves
  the favour to lapse as missed.

### City life (`events.ts`, `news.ts`, `transport.ts`, `wardrobe.ts`, `cityLifeService.ts`)

Things going on in the city, so walking around isn't only dice rolls.
`CityLifePanel.svelte` in Do here, `WhatsOnPanel.svelte` in the side column.

- **Weekly calendar** (`CITY_EVENTS`): club night (Fri/Sat 22-04, the club),
  happy hour, quiz night (Wed), open mic (Sun) at The Low Light, run club
  (Tue/Thu mornings), the Saturday farmers' market and a street festival every
  fourth Sunday in the park. Each has weekdays, `start`/`end` (end up to 48:
  past midnight is still the day it started, `occurrenceDay`), a `scene` line
  and a `crowd` factor. `encounterChanceMultiplier(gameId, locationId, day,
  hour)` (busiest event × today's weather there) is the one use in
  `encounterService.roll`. `cityLifeLine()` puts what's on and the weather in
  `sceneService.buildScenario`. An event's hours must fit its place's
  (`eventFitsPlace`). **What's on** lists each event's next time, on-now first.
- **Taking part** (`action`): perform at the open mic (tips by creativity),
  play the quiz (entry fee, win chance by logic, `QUIZ_PRIZE`), join the run
  (fitness). `POST /api/games/[gameId]/event` (`{ eventId }`): there, while
  it's on, **once per occurrence** (`games.eventDone` = `eventId:day`); spends
  its minutes, grants XP, rolls an encounter like waiting (`'waited'`).
- **Daily news** (`news.ts`): one headline per day, **computed, never stored**,
  seeded on game id + day (`seeded()`; flavour lines go round in a per-life
  shuffled order). A few days change things: **heatwave** (fatigue builds
  `HEATWAVE_FATIGUE_FACTOR` faster: `spendTime`/`spendTimeAwake` read
  `needsRiseFactor` from the game's id and day), **transit strike**
  (`STRIKE_EXTRA_MINUTES` on travel without your own wheels), **rainstorm**
  (outdoor encounters × `RAIN_OUTDOOR_ENCOUNTER_FACTOR`). The `news`
  catch-up logs each day's headline to the feed once at `NEWS_HOUR`
  (`games.newsLoggedDay`); the side column shows today's paper.
- **Transport** (`transport.ts`): bike, moped, car at **Wheels & Deals**
  (`wheels`, services, 09-18), `BUY_VEHICLE_HOURS`, the old one traded in at
  `TRADE_IN_SHARE`. **`travelMinutes(game)` is how long a trip takes** (your
  wheels, else `TRAVEL_HOURS`, plus a strike): travelling alone, going
  somewhere together, `assertCanTravel`/`assertInvited` (arrival from
  `addMinutes`, judged on its hour), the city page and `TravelModal`
  (`minute`, `travelMinutes` props). Calling someone over still takes them
  `TRAVEL_HOURS`. A car's `weeklyCost` is taken by the `vehicle` catch-up
  (`vehicleCostDueDay`); short, it's towed and sold (trade-in less the bill).
- **Wardrobe** (`wardrobe.ts`): outfits in four tiers at **Thread & Needle**
  (`boutique`, 10-20), `SHOPPING_HOURS`; bought ones are kept
  (`games.wardrobe`) and the one on is `games.outfitId` (start: `basics`).
  Changing is free, at home (or the bench). The profile says "dressed in …".
  The club's bouncer refuses anyone below `CLUB_DRESS_TIER`
  (`bouncerProblem`, in `assertCanTravel`, so going together too).
- **Weekly recap**: on each new week the `weekly-recap` catch-up moves
  `games.recapWeek` on and, in the background, the Content LLM writes "your
  week" (`content_weekly_recap.txt`) from that week's feed and memories into
  `weekly_recaps`. A failure is only logged and not retried; a week with
  nothing in the feed is skipped. Shown folded under **Your week**.
- Endpoints: `POST /api/games/[gameId]/vehicle/buy` (`{ vehicleId }`),
  `/outfit/buy` (`{ outfitId }`), `/outfit/wear` (`{ outfitId }`), `/event`.
- The two new places have no art yet.

### Money: stocks, the lottery, the casino (`stocks.ts`, `lottery.ts`, `casino.ts`, `marketService.ts`, `casinoService.ts`)

Ways to grow (or lose) money besides work. The city page has **Investments**
(`PortfolioCard.svelte`, beside Lately: portfolio value, P/L per holding,
tickets waiting on a draw, a link to Markets) and `MoneyPanel.svelte` in Do
here (lottery tickets at FreshWay Supermarket's till; at the casino, Play at the tables).

- **Stock market** (`$lib/game/stocks.ts`, `/markets`): seven authored
  companies (`STOCKS`: the café chain, the office-tower tech firm, the ramen
  group, the estate agents, the casino's owner, a biotech gamble, and HypeCoin)
  with drift, volatility and news jumps. **Prices are computed, never stored**:
  a seeded random walk per life, the move in each hour a hash of (game id,
  ticker, hour index) (`priceHistory`), so any game time's price can be worked
  out again and reloads never change history. The walk starts
  `MARKET_HISTORY_DAYS` (14) before day 1, so a new life has history. Stocks move
  and trade weekdays `MARKET_OPEN`–`MARKET_CLOSE` (09–17); crypto (`allHours`)
  every hour. Judged on the hour, like everything else.
- **Trading** from anywhere, no time, only while the market's open (409 naming
  when it opens), whole shares, `tradeFee` = `TRADE_FEE` + `TRADE_FEE_RATE` of
  the value. `stock_holdings` (one row per ticker; `avgCost` includes fees;
  sold out = row gone). A sale with `TRADE_FEED_THRESHOLD`+ profit or loss goes
  to the feed. `POST /api/games/[gameId]/market/buy|sell` (`{ ticker, shares }`).
- **Market news** (catch-up `market-news`): jumps in stocks you hold since
  `newsUpTo` (set to the buying hour) are logged with their headline, stamped
  at the hour they happened.
- **Markets page**: each ticker's price, change since the start of today, an
  inline-SVG `Sparkline` of its last `SPARK_POINTS` trading hours (status
  colours up/down), your shares and P/L, quantity with Max/All, Buy/Sell.
  `MoneyHeader.svelte` (back, title, cash, clock) is shared with the casino.
- **Lottery** (`lottery.ts`): quick picks of `LOTTERY_PICKS` from
  `LOTTERY_POOL` (6 of 40), `LOTTERY_TICKET_PRICE` each, bought at FreshWay
  Supermarket while it's open (`LOTTERY_LOCATION_ID`, no time); `POST /api/games/[gameId]/lottery` (`{ count }`). Drawn each
  Sunday at `LOTTERY_DRAW_HOUR` (20:00); the winning numbers are seeded from the
  life and draw day (`winningNumbers`). Catch-up `lottery` settles tickets
  (`lottery_tickets.matches/prize`), pays, one feed line per draw.
  `LOTTERY_PRIZES`: 3 → $5 … 6 → $1,000,000 (about 45% returned; jackpot 1 in
  3.8 million).
- **The casino**: **The Gilded Ace** (`casino`, nightlife, 20:00–06:00,
  public; no art yet). `/casino` only while you're there (redirects to the city
  otherwise; says so when it's closed). Outcomes are thrown on the server only
  (`crypto.randomInt`). Bets are whole dollars within `BET_LIMITS`
  (`betProblem`). Not during a live encounter (409, as texting). Every round
  goes through `spendTime` (`SLOT_SPIN_MINUTES` 1, `ROULETTE_SPIN_MINUTES` 2,
  `BLACKJACK_HAND_MINUTES` 3, charged on the deal), so a night at the tables
  burns the clock and fatigue and you can pass out there (`passedOut`, the page
  sends you back to the city). **The encounter isn't cleared per spin**: only
  a round that crosses into a new hour counts as time passing, clears whoever
  was there and rolls (`EncounterActivity` `'gambled'`: "has been playing at
  the tables here for a while"). Then the usual `summariseEnded`,
  `missedMeetups`, `maybeTextFirst`, `catchUp`.
  - **Slots**: three reels weighted by `REEL`, `SLOT_TRIPLES` / two stars / one
    star (bet back). **Roulette**: European, one bet per spin: red/black,
    odd/even, a dozen (2:1), a number (35:1). The app's wheel
    (`RouletteWheel.svelte`) is a real one: 37 numbered pockets in
    `WHEEL_ORDER` with the green zero; the server throws the number first,
    then the wheel turns one way and the ball the other and drops into that
    pocket (`spinTo`). The round is played with `hold` (`play(…, true)`,
    then `release`), so the cash and history wait for the ball. **Blackjack**: a fresh
    `BLACKJACK_DECKS` shoe per hand, kept with both hands in `blackjack_hands`
    (one row per life; the dealer's hole card isn't sent until it's over,
    `blackjackView`). Deal / hit / stand / double (first two cards, takes the
    extra stake); dealer stands on all 17s; a natural pays 3:2 and the dealer
    peeks; no split or insurance.
  - Returns (`scripts/sim_money.ts`, `npx esbuild scripts/sim_money.ts --bundle
    --platform=node --outfile=/tmp/sim.cjs && node /tmp/sim.cjs`): slots
    94.2%, roulette 97.3%, blackjack ~99% with a simple strategy.
  - `games.casinoNet` tallies wins minus losses; past ±2000 it's a profile
    line (a lucky streak / losing a lot at the Gilded Ace). Rounds of
    `CASINO_FEED_THRESHOLD`+ either way, and the top slot lines, go to the feed.
  - `POST /api/games/[gameId]/casino/slots` (`{ bet }`), `…/casino/roulette`
    (`{ bet, pick: { kind, dozen?, number? } }`), `…/casino/blackjack/deal`
    (`{ bet }`), `…/blackjack/hit|stand|double`, `…/casino/history`
    (`{ before }`, a round id: the next page of history).
  - **Mines** (`mines_rounds`, one board per life like `blackjack_hands`):
    a 5×5 board (`MINES_TILES`) with 1-24 mines you pick; each gem raises
    the payout to the fair odds × `MINES_RTP` (`minesMultiplier`). The
    stake and `MINES_ROUND_MINUTES` are taken on start; turning tiles and
    cashing out take no time. Cashing out needs one gem at least (else it
    would be free wagering for VIP). Clearing every gem cashes out by
    itself. The mines' places aren't sent until it's over (`minesView`).
    `…/casino/mines/start` (`{ bet, mines }`), `/reveal` (`{ tile }`),
    `/cashout`.
  - **Rocket**, a crash game (`crash_rounds`, one per life): the
    multiplier climbs in **real time** (`crashMultiplierAt`, doubling every
    `CRASH_DOUBLE_MS`) until it blows up at `crashPointFor(u)` (the chance
    of passing x is `CRASH_RTP` / x, so ~3% blow on the pad). The server's
    clock decides (`startedAt`, ms): cashing out pays the multiplier at the
    moment the request lands. An optional auto cash-out. The page keeps a
    **watch** request open (`watchRocket`, answers when the flight ends by
    itself, or after `WATCH_MAX_MS` and the page asks again); a flight left
    unwatched is settled lazily (`rocketNow`, from `casinoData` and the
    next launch). Pay-outs settled late use an increment (`payOut`).
    `CRASH_ROUND_MINUTES` on launch. `…/casino/crash/launch`
    (`{ bet, auto? }`), `/watch`, `/cashout`. **After you cash out the
    rocket flies on** (client only: the settled round already carries
    `crashAt`) with a "You" marker where you got off, until it blows at
    its crash point; launching again skips the rest. The Launch / Cash out
    button has a fixed width, so the climbing amount doesn't resize it.
  - **The games' settings stay on screen during a round** (bet chips,
    Mines' mine count, Rocket's auto cash-out; disabled), never hidden:
    hiding them shrank the page and threw the player's scroll position.
  - **VIP levels** (`VIP_LEVELS`, `vipStatus`): by the money staked in
    `casino_rounds` (every game, win or lose): Guest, then VIP 1 Bronze
    ($1k) up to VIP 6 Diamond Platinum ($1M). Badge only, no perks (not
    asked for). Reaching one logs a feed line (`record`) and, in the app, a
    Level up! overlay with a fanfare. Colours `--casino-vip-<tier>` and
    `.casino-vip` in `app.css`.
- **The casino app** (`CasinoApp.svelte`, `$lib/components/apps/casino/`):
  **no tab bar** (the user wanted icons): the Lobby (where you're playing,
  this session and all time, your VIP badge) shows every game as an icon
  tile (`GameIcon.svelte`, one SVG per game), a VIP tile and a History row;
  a game screen has a Lobby button (off while a rocket flies) beside its
  icon and name. Screens: Slots, Roulette, Blackjack, Mines, Rocket, VIP &
  stats (`StatsTab`: your level and progress, the ladder, totals and each
  game's rounds / share returned / net), History (every round, newest
  first, `HISTORY_PAGE` at a time with Show more). **The `/casino` page is the same
  component** at the tables (shows you out once it closes, unless a hand is
  on the table); **the phone's Casino app plays online from anywhere at any
  hour** (`ONLINE_CASINO_NAME`, Gilded Ace Online). The server decides which:
  `atTables(game)` (at the casino while it's open), so the only differences
  are the feed wording ("at The Gilded Ace" / "on Gilded Ace Online") and the
  hourly encounter's activity (`'gambled:online'`: "playing casino games on
  their phone"). Same limits, payouts and minutes either way, still not
  during a live encounter. Data: `casinoData` in `phoneData.ts` (hand,
  `atTables`, first page of history, `casinoService.stats`). The app keeps
  its own copy of the life from the first load (each round returns it), and
  in the phone calls `invalidateAll()` after each round so the phone's clock
  and the page behind catch up without resetting it.
  - **History** (`casino_rounds`, one row per finished round: kind, stake,
    returned, a short `detail` line, `online`, the game time it ended),
    written by `casinoService.record` from slots, roulette and blackjack's
    `settle`; each result carries its `round` so the app adds it at once.
    Rounds before the table existed aren't in it (the all-time figure is
    `games.casinoNet`, which they are in).
  - **Look:** see Theme (the casino exception). `WinBanner` (Winner! /
    Big win!! at 4× the stake / Jackpot!!! at 20×) and `CoinShower` show each
    round's result; `BetPicker` is poker chips coloured by value. Glows
    are kept short and faint (the user found the first version
    eye-straining): soft halos at under half strength, no stacked ones.
  - **Sounds** (`casino/sounds.svelte.ts`): made with the Web Audio API,
    no files. Chips, the lever, reels rattling and stopping one by one,
    the roulette ball ticking and dropping, cards, a win arpeggio and
    coins scaled to the win (as `WinBanner`), a loss and a push
    (`result(net, stake)`), gems climbing in pitch and a boom in Mines, the
    rocket's engine rising with the multiplier (`engine()`), a VIP fanfare.
    The speaker button on the sign mutes them
    (`localStorage casinoMuted`).
  - Built to drop into another host (the home computer): it only needs
    `data` and `embedded`, and lays out by container queries.

### The money app: banking, credit, orders (`finance.ts`, `financeService.ts`, `MarketsApp.svelte`)

Markets grew into the whole money app: four tabs, all in
`$lib/components/apps/markets/` and shared by `/markets` and the phone.
**Nothing in it takes time**, and it works from anywhere.

- **Home** (`HomeTab`): net worth (cash + savings + shares − credit line,
  rent owed and business debts; `financeService.netWorth`) with a chart of
  `net_worth_snapshots` (one per day, the `net-worth` catch-up,
  `games.netWorthDay`), where it sits, **Coming up** (rent, car costs, the
  credit payment, interest, dividends, lottery draws; worked out on the
  client), your shares, today's movers and the **statement** (feed lines of
  the `MONEY_KINDS`).
- **Trade** (`TradeTab`, `StockDetail`): tickers as rows with sector chips,
  open and recent orders. A ticker opens its detail: `PriceChart` (crosshair,
  1D/1W/1M/All of trading hours, a "you paid" line), the ticket, your
  position, stats (`riskLabel`, dividend yield) and its news (the walk's
  jumps). **The detail computes the history on the client** from the same
  `priceHistory`, so it needs no endpoint.
- **Orders** (`market_orders`): limit buy (at or under), limit sell (at or
  over), stop-loss (sell at or under), stop buy (at or over). Placed any
  time, even with the market shut; nothing is reserved. The `market-orders`
  catch-up walks each open order hour by hour from `checkedTo` and fills at
  the first trading hour its price is reached, at that hour's price; if you
  can't cover it then it's cancelled with the reason. Fills and cancels go to
  the feed. Catch-ups return `{ money }`, so the fill helpers
  (`addShares`/`removeShares`) write only the holding.
  `POST …/market/order` (`{ ticker, side, kind, shares, price }`),
  `…/market/cancel-order` (`{ orderId }`).
- **Dividends**: `Stock.dividendYield` (yearly), paid each Monday on the
  price going into it (`weeklyDividend`; a game year is `WEEKS_PER_YEAR`,
  four seasons). Two new tickers: **CITY** (an index fund) and **BOND** (a
  bond fund), low risk, dividend payers.
- **Bank** (`BankTab`): `games.savings`, `SAVINGS_APY` paid each Monday.
  **Rent and credit payments dip into savings when cash runs short** (the
  rent catch-up in `lifeService`); fines and the casino only see cash.
  `POST …/bank/deposit|withdraw` (`{ amount }`).
- **Credit** (`CreditTab`): `creditReport(game)` is pure: a score 300-850
  from a base plus history length, on-time payments (`games.creditOnTime`:
  rent paid on its due day, credit payments), missed ones
  (`games.creditMissed`), a job and its rank, rent owed, no home, a record,
  and how much of the line you use. Its tier (`CREDIT_TIERS`) sets the APR
  and the limit (base + weeks of `weeklyPay`; utilisation doesn't shrink
  the line). `games.loanBalance`; each Monday interest is added and
  `minimumPayment` taken from cash then savings. Missed: `LATE_FEE`,
  `games.loanMissed`; `COLLECTIONS_AFTER` in a row and collections take
  savings then cash, with a standing bump. No borrowing while a payment is
  missed. `POST …/credit/borrow|repay` (`{ amount }`).
- **The `finance` catch-up** settles every Monday since `games.financeWeek`
  (interest, dividends, the credit payment); 0 means a life from before it,
  which starts from the current week instead of paying back weeks. It's
  imported last in `catchUps.ts`, so Monday's income has arrived first.
- The phone's Wallet shows savings and credit owed, linking to Markets.

### Hopium: meme coins (`$lib/game/memecoins.ts`, `memecoinService.ts`, `HopiumApp.svelte`)

A pump.fun-style launchpad as a phone app (grid, after Markets) and
`/apps/hopium`. Coins launch every few minutes; most rug or fizzle, a few
pump, some ascend off the bonding curve, and rare ones go 1000x+. **Nothing
in it takes time**; prices move by the **game minute**, so the board shifts as
the clock does (texts, chat, waiting).

- **Coins are computed, never stored**, like stocks. Time is the Hopium minute
  (`hopiumMinute`: minutes since `HOPIUM_HISTORY_DAYS` before day 1). Every
  `LAUNCH_SLOT_MINUTES` slot launches a coin at `LAUNCH_CHANCE`; the slot index
  is the coin id (`coinAt(gameId, id, cityName)`). Name, ticker, emoji, blurb,
  dev handle and dev share come from seeds; so does its **fate**
  (`FATE_WEIGHTS`: rug, fizzle, pump, ascend, legend), which sets keypoints
  for its chart (`shapeFor`, log multiples of the launch cap). `mcapAt` = shape
  + value noise (`OCTAVES`), so any minute is O(1), no walk. Rugs keep a big
  dev share (a tell); `rugAge` is the one-minute dump. Ascension
  (`ASCEND_MCAP`, $100K) is worked out from the shape.
- **Trading** (`POST /api/games/[gameId]/hopium/buy` `{ coinId, amount }`
  dollars, `/sell` `{ coinId, percent }`): any launched coin, any time,
  `HOPIUM_FEE_RATE` each way, filled against a constant-product pool of
  `LIQUIDITY_SHARE` × market cap (`buyQuote`/`sellQuote`), so a big order in a
  tiny coin fills far worse: that's what caps the gains, not a limit. Your
  trade doesn't move the chart. `memecoin_bags` (one row per coin, kept at 0
  tokens after selling out: `invested`/`returned` give each bag's P/L).
  Selling out with `HOPIUM_FEED_THRESHOLD`+ either way logs a `hopium` line
  (a `MONEY_KINDS` kind, so it's on the statement).
- **Catch-up `hopium`**: a held coin rugging or ascending since the bag's
  `checkedTo` gets a feed line stamped when it happened.
- Bags count in net worth's investments at their sell-now value.
- **The app** works the board out on the client (`boardCoins`); `hopiumData`
  only sends your bags. Tabs New / Hot (last hour, not rugged) / Ascended /
  Bags; a coin's page (`hopium/CoinDetail.svelte`): chart by market cap
  (30m/2h/12h/All), curve progress, the ticket with price impact shown first,
  your bag, stats (ATH, liquidity, made-up holders, dev share), and the
  trades and replies under it (`recentTrades`/`recentReplies`, seeded
  chatter by the coin's mood; the dev's dump shows as a trade).
- Returns sim: `npx esbuild` a script importing `memecoins.ts` (perfect-timing
  best exits on $100 in: fizzle ~1.3x, rug ~3x, pump ~8x, ascend ~80x,
  legend ~8,700x).

### Candlestick charts (`CandleChart.svelte`, `$lib/game/candles.ts`)

Markets' stock pages and Hopium's coin pages have a **Candles** chip beside
the ranges: one choice for both apps, kept in `localStorage chartStyle`
(`chartStyle.svelte.ts`). `toCandles(points, size)` cuts the same points the
line chart uses into buckets (each opening at the last close), `bucketFor`
aims at ~40 candles. Hourly stock prices only get wicks once a bucket holds
several hours (1M, All); Hopium samples by the minute, so its candles have
them at every range. Green/red are the status colours, as in `PriceChart`.

### Owning a business (`business.ts`, `businessService.ts`, `businessStaff.ts`, `BusinessPanel.svelte`)

The late-game money engine. Four places can be bought outright (`BUSINESSES`,
keyed by their location id): Corner Café $85k, Noodle Lantern $110k, The Low
Light $160k, The Brass Monkey $400k. Each has weekly revenue, a goods rate,
overheads, `staffNeeded`, a base wage, the owner's skill (cooking or
charisma) and how the day's news moves it. Tables `businesses` (one row per
owned place; sold = gone) and `business_staff`; `games.ownedBusinesses`
(JSON ids, kept in step) lets the pure profile say "owns The Low Light".

- **Buying and selling** at Keystone Realty or the place itself, while open,
  `BUY_BUSINESS_HOURS` (clock-moving, encounter cleared like signing a lease).
  No cap on how many. Selling settles what's due first, then pays `saleValue`
  (`SALE_SHARE` of the price scaled by reputation, `UPGRADE_RESALE` of the
  upgrades, less what it owes); the staff are let go.
- **The week** (`weekResult`, pure, shared by the settlement and the panel's
  projection): customers (price level × reputation × upgrades) × staffing
  (`STAFF_FLOOR` with nobody, 1 when fully staffed) × events at the place that
  week (`eventFactor`, crowd-hours from `CITY_EVENTS`) × the daily news
  (`newsFactor`); takings add price, staff performance, your skill level and
  the manage boost. Costs: goods, overheads, wages (a part week is prorated).
- **Settled each Monday** by the `business` catch-up (`nextSettleDay` per row,
  claimed compare-and-set): profit pays the business's debts first, then into
  your money; a loss you can't cover becomes `owed` and every unpaid staff
  member walks out. A feed line per week; last week's figures stay on the row.
  Reputation moves by price level (cheap builds it, premium costs it unless
  renovated), staff performance, understaffing and your managing.
- **Levers at the place** (no time): price level (`PRICE_LEVELS`), upgrades
  (`UPGRADES`, once each, a share of the price), staff. **Manage a shift**
  (2/4/6 h, must stay open through it): `spendTime`, `MANAGE_XP_PER_HOUR` of
  the business's skill, adds `managedMinutes` toward this week's boost (up to
  `MANAGE_BOOST_MAX`), rolls the encounter as `'managed:<id>'`.
- **Staff** are library characters: `APPLICANTS_PER_WEEK` answer the notice
  each week (`applicantsFor`, seeded per life/business/week, each with a
  performance and asking wage), not anyone already working for you. Hire and
  let go take no time. Weekly: performance drifts `STAFF_DRIFT`; below
  `STAFF_QUIT_PERFORMANCE` they may quit; `RAISE_ASK_CHANCE` they ask for a
  raise (feed line; answer in the panel or the side card from anywhere; yes =
  wage up and happier, no or unanswered by the next Monday = less happy, maybe
  gone).
- **Staff in the world:** `peopleService.tiedHere` checks `staffOnDuty` (your
  place, open) before the regular, at `STAFF_ENCOUNTER_CHANCE`; `scenarioLines`
  adds `staffLine` ("X works for Y at Z, which Y owns"), so encounters and
  texts both know. `businessStaff.ts` holds these so peopleService doesn't
  import businessService.
- **UI:** `BusinessPanel` in Do here (listings at the realty; Buy at a place
  for sale; at yours: the week's projection, Manage, Prices, upgrades, staff,
  applicants, Sell) and `BusinessCard` (Your businesses: last week's P/L, the
  projection, staff, reputation, debts, raise requests) in the side column.
- `POST /api/games/[gameId]/business/buy|sell` (`{ businessId }`), `/price`
  (`{ businessId, level }`), `/upgrade` (`{ businessId, upgradeId }`), `/hire`
  (`{ businessId, characterId }`), `/fire` (`{ staffId }`), `/raise`
  (`{ staffId, give }`), `/manage` (`{ businessId, hours }`).
- **Known gap:** a business deep in debt is never repossessed; it just keeps
  owing until profits or a sale clear it.

### The darker side (`$lib/game/underworld.ts`, `underworldService.ts`, `reputationService.ts`, `rivalService.ts`)

Shady money, police heat, a heist, reputation and a rival. Tunables and pure
helpers in `underworld.ts`; `UnderworldPanel.svelte` in Do here,
`UnderworldCard.svelte` (titled Reputation) in the side column,
`HeistModal.svelte` for planning.

- **The fixer** is at The Low Light and The Brass Monkey from
  `FIXER_FROM_HOUR` (22) to `FIXER_UNTIL_HOUR` (04), while the place is open
  (`fixerHere`); always available, no unlock. Not during a live encounter
  (409, as the casino). Before your first job the panel shows "someone in the
  corner booth" and their hours.
- **Jobs** (`SHADY_JOBS`: deliver a package, collect a debt after 2 jobs,
  drive a van after 4): pay, minutes (a delivery is a round trip, twice
  `travelMinutes(game)` on top), risk, heat, fine. `catchChance` = risk +
  heat × `RISK_PER_HEAT` − skill levels × `RISK_PER_SKILL_LEVEL`, clamped.
  The fixer refuses you from `HEAT_TOO_HOT` (80). Clock-moving like waiting
  (`spendTime`, roll `'waited'`); a little skill XP either way.
  `games.shadyJobs` counts them. `POST …/underworld/job` (`{ jobId }`).
- **Back-room cards** at the fixer: a `CARD_STAKES` stake, `CARD_MINUTES`,
  even money at `cardWinChance` (charisma + logic), a small raid chance
  (`cardRaidChance`, up with heat) that loses the stake and arrests you.
  `POST …/underworld/cards` (`{ stake }`).
- **Caught** (`arrest()`): no pay, `criminalRecord` +1, `ARREST_HEAT`, a
  stored standing bump. A first offence you can pay for: fined, booked for
  `BOOKING_MINUTES`, out. Otherwise the fine (what you have) and a night in
  the cells until `CELL_RELEASE_HOUR`, at least `CELL_MIN_MINUTES`, asleep
  at `CELL_SLEEP_QUALITY` (`spendTime(…, 'asleep')`, so no pass-out). You
  walk out of **Central Precinct** (`station`, services, always open,
  public; **no art yet**). The encounter is cleared, no text-first.
- **Heat** (`games.heat` 0-100): the `heat` catch-up takes
  `HEAT_DECAY_PER_DAY` each day (`games.heatDay` = done up to); each day at
  `HEAT_WATCHED`+ a `POLICE_STOP_CHANCE` stop (feed, standing). Shown as a
  bar in need tones (`heatLevel`).
- **The heist** (`heists`, one per life): the fixer pitches it once
  `shadyJobs` reaches `HEIST_PITCH_AFTER` (5) (feed line). Steps: **case**
  the Gilded Ace at night (`canCaseAt`, `CASE_MINUTES`, logic XP; each time
  half the last bonus, `caseBonus`), **gear** from the fixer (`HEIST_GEAR`,
  no time), **plan** crew and night in the modal (contacts at
  `CREW_MIN_RELATIONSHIP` (Friend) or better, up to `HEIST_MAX_CREW`; a night
  in the coming week; no time; replanning replaces it), then **Go in** at the
  casino in the window (`inHeistWindow`: `HEIST_START_HOUR` 23:00 to 04:00
  next morning). `heistChance`: base + casing + gear + crew (closer friends
  more) + logic/fitness − heat, clamped. Success: the take
  (`HEIST_TAKE`) less `HEIST_CREW_SHARE` per crew member, heat, notoriety,
  crew +`CREW_WIN_POINTS`. Busted: `HEIST_JAIL_DAYS` inside (asleep through
  `spendTime`, needs then set to `JAIL_RELEASE_NEEDS`: you were fed),
  released at the station, record +3, crew `CREW_BUST_POINTS` (they turn
  Strained). Rent and the rest fall due meanwhile. A planned night missed:
  the `heist` catch-up clears it and the crew lose a few points. A short
  story of the night (`content_heist_story.txt`, Content LLM) goes to the
  feed **in the background**; without an LLM it's only logged.
  `POST …/underworld/gear` (`{ tier }`), `/case`, `/plan` (`{ crew, nightDay }`),
  `/pull`.
- **Reputation**, two axes (`standingOf`, `notorietyOf`): the stored bumps
  (`games.standing`, `games.notoriety`) plus what shows by itself: home tier,
  job rank, homeless, casino tally past ±`CASINO_TALK` (losses cost standing,
  wins add notoriety), arrests × `NOTORIETY_PER_ARREST`. Tiers:
  `STANDING_TIERS` (Looked down on, Nobody, Known, Respected, Admired, Pillar
  of the city), `NOTORIETY_TIERS` (Clean, Dodgy, Connected, Notorious,
  Underworld legend). `reputationService.bump(game, axis, amount, reason)`
  is an increment on the row (db-only imports, so anything can call it).
  Called from: arrests, police stops, the heist, **the rent catch-up on
  eviction** (`EVICTION_STANDING`) and **the open mic** (`PERFORM_STANDING`,
  `cityLifeService.joinEvent`). The `reputation` catch-up logs tier changes
  (`games.repTiers`; the first look records silently). `profile.ts` says
  the tiers, a record and being watched.
- **The rival** (`rivals`, one per life): the `rival` catch-up picks them
  from `RIVAL_AFTER_DAY`: a current coworker if you have a job (kind
  `'promotion'`), else someone you've met in an encounter who isn't a friend
  (`'standing'`); nobody yet → waits. Feed line. Each day a
  `RIVAL_JAB_CHANCE` one-up (`RIVAL_JABS`; at work, −`RIVAL_JAB_PERFORMANCE`).
  Beaten: promoted at that job, or standing Respected / notoriety Notorious
  (`resolvedHow`, feed). Leaving the job makes a work rival a town one.
  `rivalService` (db-only, so peopleService can use it): **`peopleService.tiedHere`
  checks `rivalService.here` (`RIVAL_SHOW_CHANCE`) after the coworker and
  before the regular**, and **`scenarioLines` appends `rivalService.lines`**
  ("X and Y can't stand each other: …"). Names follow anonymous strangers.
- **Known gaps:** police stops can be logged for days you spent inside;
  the heist is once per life.

### Phone apps: Spark and Lens (`$lib/game/apps.ts`, `datingService.ts`, `socialService.ts`)

Two apps on the phone, reachable from the **Spark / Lens buttons at the top of
the sidebar's Phone view** (`MainLayout`; `/apps/*` pages open the sidebar on
Phone) and the city page's **Apps** card (`PhoneAppsCard.svelte`, side column).
Both pages use `MoneyHeader`. **Nothing in either takes time.** Tunables and
pure helpers are in `apps.ts`.

- **Spark** (`/apps/dating`, `datingService`): a deck of library characters you
  haven't met in this life (no contact, no conversation of any kind, not
  swiped, not your encounter), one card at a time in a fixed per-life order
  (`seeded`). Pass / Like (buttons or ←/→), `POST /api/games/[gameId]/dating/swipe`
  (`{ characterId, like, superLike? }`), one swipe per profile (`dating_swipes`).
  Daily swipe limit on the free plan (see Spark premium). A like matches at `matchChance(game)`: `MATCH_BASE_CHANCE` plus
  charisma, outfit tier, home tier and job rank (`matchFactors`; the chance is
  never shown to the player, by the user's choice),
  capped at `MATCH_MAX_CHANCE`.
- **Spark premium** (`$lib/game/spark.ts`, all in `datingService`; the user
  asked for "all the bullshit real dating apps got"). **Free**: `dailySwipes`
  (20, likes and passes alike; the user asked to limit swipes, not likes) a
  game day, reset at midnight (`minutesUntilSwipesReset`), then a paywall
  card (passes count too; a Super Like still works); 1 Super Like a week;
  an ad card every `AD_EVERY` swipes (dismissal in `localStorage
  sparkAdSeen:<gameId>`); Likes You as a count and blurred "?" cards (names and
  faces **not sent**, as anonymous strangers). **Plus / Gold / Platinum**
  (`SPARK_TIERS`, $15/$30/$50 a week): unlimited swipes, Rewind, more weekly
  Super Likes, no ads; Gold adds Likes You and a Boost a week; Platinum adds
  `PRIORITY_BONUS`. Plans of 1 or 4 weeks (`SPARK_PLANS`, 4 = 25% off), the
  first payment ever `INTRO_DISCOUNT` off (`games.sparkIntroUsed`). **They
  renew by themselves**: the `spark` catch-up charges on `sparkRenewDay`; too
  little money = "payment declined", back to free; cancelling
  (`sparkAutoRenew` false, behind an "Are you sure?") runs to the end.
  Switching starts a new period with no refund. Columns `games.spark*`.
  - **Super Like** (↑): +`SUPER_LIKE_BONUS`, the week's allowance first
    (counted from `dating_swipes.superLike` in the Monday-Sunday week), then
    bought ones (`sparkSuperLikes`). **Rewind**: only the last swipe, only a
    pass (undoing a missed like would be a free reroll). **Boost**
    (`sparkBoosts`, `sparkBoostUntil`): `BOOST_MATCH_BONUS` for
    `BOOST_MINUTES` of game time, and starting one makes each deck person like
    you at match chance × `BOOST_ADMIRER_SHARE`. Packs (`SPARK_PACKS`) sell
    both. Bonuses cap at `BOOSTED_MAX_CHANCE`.
  - **Likes You** (`dating_admirers`): the `spark` catch-up rolls each deck
    person each hour at match chance × `ADMIRER_DAILY_RATE` / 24 (first run
    only starts `sparkCheckedTo`), one Lately line per run ("See who with
    Spark Gold" on lower plans). **Liking an admirer always matches.** Only
    admirers still in the deck count; passing one loses them.
  - Endpoints (no time): `POST /api/games/[gameId]/dating/rewind`, `/boost`,
    `/subscribe` (`{ tier, weeks }`), `/auto-renew` (`{ on }`), `/buy`
    (`{ packId }`). `sparkData` adds `status` (`SparkStatus`) and `likesYou`.
  - The app has tabs: Discover, Likes You, Matches, Premium.
- **Bios**: a trimmed description (`trimBio`, `BIO_CHARS`) until the Content LLM
  has written one (`content_dating_bio.txt`, in the background for the next
  `BIO_PREFETCH` cards, cached per character in `dating_bios`). A failure is
  logged once per run and the trimmed bio stays.
- **A match is a contact** (`contactService.addMatch`): `conversationId` null,
  `locationId` **`APP_LOCATION_ID`** (`'app:spark'`, not a city location, so
  read it through `metPlaceLabel` / `isAppMatch`). `ContactListItem.fromApp`;
  the phone rows and Call over read "Matched on Spark". The thread gets a
  notice "[Albin and Mara matched on Spark]" and Lately a line. The text
  scenario says they matched on the app and haven't met in person (or have
  since: `matchScenario.metInPerson`, any non-thread conversation) instead of
  "met in person and swapped numbers".
- **First date**: Plan a meetup from the thread as with anyone.
  `sceneService.buildScenario` adds `firstDateLine` (`matchScenario.ts`): for
  a match never met in person, "This is their first date…" when the encounter
  is the planned meetup, else "matched on Spark … first time they've met in
  person". (The stranger line doesn't fire: the text thread counts for `hasMet`.)
- **Lens** (`/apps/social`, `socialService`, `$lib/game/lens.ts`; tables
  `social_posts`, `social_comments`, `social_follows`, `social_likes`): a
  social app between a photo feed and a timeline. `LensApp.svelte` with its
  parts in `$lib/components/apps/lens/` (`shared.ts` lends `run`,
  `openProfile`, `openTag`, `openPost` and `account` through context), four
  tabs: **Home** (stories, the composer, the feed), **Explore** (search,
  trending, suggested accounts, a photo grid), **Activity** (likes and comments
  on your posts, replies under posts you commented on, follow-backs; new ones
  counted from `localStorage lensSeen:<gameId>`) and **Profile**. A name opens
  that profile, a hashtag its posts, a grid tile its post (a stack with Back).
  `socialService.view()` builds all of it in one go (`lensData`).
- **Who posts**: the `social` catch-up posts for **every character in the
  library** in each hour passed since `games.feedCheckedTo` (inside
  `POSTING_HOURS`, each at `POSTS_PER_CONTACT_PER_DAY` (1); the first run only
  starts the clock), from a random public place open then. A **templated
  line** (`TEMPLATE_POSTS` per phase) at once, rewritten in the background by
  the Content LLM (`content_social_post.txt`, told whether it's a photo and
  which tag to use), saved hidden. **A post (and a templated
  comment) stays hidden while the LLM writes it** (`pending`, `WRITE_TRIES`
  tries, then it's **dropped**: the templated lines are shared by everyone,
  so showing them read as copy-paste); the `social` catch-up restarts any
  left pending (`retryPending`). The feed is empty without a Content LLM. Before this, posts still being written (a
  reasoning model takes ~20 s each, many at once after a wait) showed their
  templates, which repeat. **Each post has a kind**
  (`POST_KINDS` in `lens.ts`, `pickPostKind` by weight; the user found the
  posts boring): life update, hot take, rant, joke, vague-post, thirst trap,
  question, brag, overshare, reacting to the city today, what's happening
  here, and **beef** aimed at another library character by name (a
  non-mutual first). The writer also gets the day's headline, weather,
  events on and season, and their last `RECENT_POSTS_SHOWN` posts so they
  don't repeat. A personal copy of the prompt won't have the new
  variables (`kind`, `other`, `city_today`, `recent`). `PHOTO_POST_CHANCE` (0.2) of posts
  have a **photo: the place's art at that hour** (`postPhoto`, stored as
  `social_posts.photo`, so no image generation); `TAG_IN_POST_CHANCE` pick up
  a trending tag. **Home shows everyone's recent posts** (the last
  `PUBLIC_POST_DAYS`): yours, your contacts' and people you follow
  (`FeedPost.inFeed`) as usual, everyone else's marked **Suggested** with a
  Follow button in the header. (Home used to filter to `inFeed`, so a new
  life with no contacts never saw a character post.) **No phone badge for
  Lens** (the user found it annoying); its Activity tab still counts what's
  new inside the app.
- **Characters among themselves**: two characters follow each other at
  `NPC_MUTUAL_CHANCE` (`areMutuals`, seeded per life and pair, never
  stored). When one posts (`mutualsReact`), each mutual likes it at
  `NPC_FRIEND_LIKE_CHANCE` and comments at `NPC_FRIEND_COMMENT_CHANCE`
  (templated, rewritten in the commenter's voice with
  `content_social_comment.txt`), stamped `reactionDelay` after the post.
  Their anonymous likes (`NPC_POST_LIKES`) grow like yours (`grow` covers
  every post). Activity's "reply" is only the poster answering under a post
  you commented on, not their friends.
- **Accounts**: every library character has one. Handle (`handleFor`) and
  follower/following counts (`accountCounts`, seeded per life) are computed,
  never stored; bios reuse Spark's `dating_bios`, else `trimBio`. Contacts and
  you follow each other without a row ("Friend" etc. on the button).
- **Following strangers** (`/social/follow` `{ characterId }`, a toggle; not
  for contacts): `social_follows` (`youFollow`, `followsYou` + when). A new
  follow is returned at `followBackChance` (base + influencer tier +
  charisma), stamped a while later (`reactionDelay`); each post of yours gives the rest another roll at
  `FOLLOW_BACK_ON_POST` of it. Explore suggests `SUGGESTED_ACCOUNTS`, a fresh
  seeded set each day. **Message** someone who follows you back
  (`/social/message`): they become a contact with `locationId`
  **`LENS_LOCATION_ID`** (`'app:lens'`, `contactService.addMatch(…, via)`), a
  notice in the new thread, a Lately line. Lists say "Met on Lens"
  (`metLabel`, `ContactListItem.met`); the text scenario says they follow each
  other and got talking there; their first meeting in person gets a line from
  `matchScenario.firstDateLine` (not a date, unlike Spark).
- **Trending** (`trendingTags`, computed, seeded per life and day): the day's
  news effect, events on that day, the season, the weekday and two evergreen
  tags, `TRENDING_SHOWN` of them. Clicking a tag lists the feed's posts with it.
- **Like** (toggle; also a double click on a photo, and in stories) and
  **comment** (`/social/like` `{ postId }`, `/social/comment`
  `{ postId, text }`). A comment on someone's post is worth
  `COMMENT_RELATIONSHIP_POINTS` (contacts) and they reply at
  `COMMENT_REPLY_CHANCE` (`content_social_reply.txt`, awaited; a
  `TEMPLATE_REPLIES` line without it). On your own post a comment is a reply.
- **Your posts** (`/social/post` `{ caption, photo? }`, up to `CAPTION_MAX`;
  the photo only where `postPhoto` has art; delete with `/social/delete`, the
  followers stay): followers = `postReach` (base, home/outfit/job rank tiers,
  charisma + creativity, an event on here, a night out, **a photo**
  `PHOTO_REACH`, **a trending tag** `TREND_REACH`, `POST_NETWORK_SHARE` of your
  followers) × luck 0.5-1.5 × `SAME_DAY_FALLOFF` per earlier post today.
  **That's where it ends up, not what you get at once**: stored as
  `likesTarget` / `followersTarget`, and the `social` catch-up (`grow`)
  brings `likes`, `followersGained` and `games.followers` up to
  `growthShare` of it (half in `POST_GROWTH_HALF_LIFE`, 3 game hours, then
  tailing off; tier crossings are logged there). Then **the people who know you react**
  (`react`): each contact (`friendLikeChance`, up with relationship) and each
  account following you back may like it (`social_likes`, "Liked by Mara and
  23 others"), `FRIEND_COMMENT_CHANCE` of those comment (`TEMPLATE_COMMENTS`,
  rewritten in the background with `content_social_comment.txt`). These
  likes, comments and follow-backs are stamped `reactionDelay` minutes
  ahead on the same curve, and nothing shows (or counts, e.g. for Message)
  until the clock reaches its stamp (`due`, `followsYouBy`). Not your
  encounter: they're right there. `games.followers`; your bio is
  `games.lensBio` (`/social/bio`, `BIO_MAX`).
- **Stories**: anyone's posts from the last `STORY_HOURS`, as rings at the top
  of Home (white until watched, `localStorage lensStoriesSeen:<gameId>`), played
  full screen in `StoryViewer` (`STORY_SECONDS` each, tap left/right, hold to
  pause, Escape). Inside the phone it fills the phone.
- **Influencer income** (`INFLUENCER_TIERS`, 250 → 20,000 followers, $60 →
  $2,500): the `social` catch-up pays each finished week at the tier your
  followers are at then (`games.influencerPaidWeek`), with a Lately line;
  crossing into a tier when posting is logged too. A tier is a profile line.
  Your profile shows how far the next one is.
- `--like` in `app.css` is the one red heart.
- **Known gaps:** the first out-of-the-blue text from a match still says "swapped
  numbers" (`text_proactive_first.txt`); comments don't make anyone text you.

### Life goals, seasons and home life (`goals.ts`, `seasons.ts`, `homeLife.ts`, `goalsService.ts`, `homeLifeService.ts`)

Something to live for, a year that turns, and a home that isn't only for
sleeping. `GoalsPanel.svelte` in the side column (season, life goal),
`HomeLifePanel.svelte` in Do here (roommate, party), and `/life` ("Your
story": chapters and every milestone reached).

- **Aspirations** (`ASPIRATIONS`): Tycoon, Romantic, Socialite, Self-made,
  Free Spirit, 5-6 milestones each, checked as pure functions of a
  `GoalContext` (`goalsService.context`: money, net worth with shares, home
  tier, job and rank, skills, contacts by relationship level, someone stayed
  over, places you're a regular, parties, casino tally, days without a job).
  Picked on the setup form (`POST /api/games` `aspiration`, optional) or from
  the panel (`POST /api/games/[gameId]/aspiration` `{ aspirationId }`, no
  time; changing keeps what's reached). `games.aspiration` (null = none).
- **The `goals` catch-up** records each newly reached milestone once
  (`life_milestones`, key `<aspiration>:<id>`, stays reached) with a feed
  line, and a last line when they're all done. It also keeps the facts no
  other table has: `stayed:<characterId>` (a `'stayed'` encounter seen) and
  `games.freeSinceDay` (Free Spirit's days without a job).
- **Life chapters**: at each milestone and every `CHAPTER_EVERY_WEEKS`
  (`games.chapterWeek`), the Content LLM writes the next chapter
  (`content_life_chapter.txt`: the feed since the last chapter minus
  headlines, memories, the last chapter, milestones just reached; "Title:"
  line) into `life_chapters`. Background, as the weekly recap: a failure is
  logged and not retried; nothing new in the feed, no chapter.
- **Seasons** (`seasons.ts`, derived from the day, never stored):
  `SEASON_DAYS` (28) each from spring on day 1. `seasonEncounterFactor`
  (outdoors busier in summer, quieter in winter) is folded into
  `encounterChanceMultiplier`; `seasonLine` goes into the encounter and text
  scenarios. Winter hunger is not done: `riseFactor` only scales fatigue.
- **Roommate** (`games.roommateCharacterId`, `roommateSinceDay`): ask someone
  in your phone at Friend or better (`ROOMMATE_MIN_RELATIONSHIP`), at home,
  in a home with a spare room (`ROOMMATE_MIN_TIER`: the flat and up; the
  studio has none, so setup doesn't offer one). No time. They pay
  `ROOMMATE_RENT_SHARE` of the rent (the `rent` catch-up in `lifeService`
  takes the rest and says so). **The one encounter at home**:
  `roommateService.atHome`, first in `encounterService.roll`, makes them the
  encounter `ROOMMATE_HOME_CHANCE` of the time you arrive or spend time at
  home. Ask them to move out from anywhere (`ROOMMATE_MOVE_OUT_POINTS`); the
  `roommate` catch-up moves them out if you lose the home or move somewhere
  without room. `POST …/roommate/invite` (`{ characterId }`), `…/roommate/leave`.
- **House parties** (`POST …/party` `{ guestIds }`): at home with the `host`
  or `party` perk (loft and up), starting in the evening or at night, guests
  from your phone. `partyCost` up front, `PARTY_HOURS` through `spendTime`,
  each guest `partyPoints` closer (more with the `party` perk); then
  `PARTY_STAY_CHANCE` that one guest stays behind as the encounter (approach
  50/50, activity `waited`). Kept in `house_parties`. Counts for Socialite.
- **Scenario** (`homeLifeService.scenarioLines`, one call each in
  `sceneService.buildScenario` and the text scenario): the season, "X is
  Y's roommate…", and a party of yours they came to in the last
  `PARTY_REMEMBER_DAYS` (or "stayed behind" right after it). The profile
  says you share your flat with a roommate.

### The home computer (`$lib/game/computer.ts`, `computerService.ts`, `/computer`)

A computer you buy, set up at home and sit down at: a desktop on the big
screen, with some of the phone's apps laid out for it and a few only it has.
A foundation: light on content, built to grow.

- **Buying**: **Circuit & Byte** (`electronics`, services, 10-20; **no art
  yet**) sells `COMPUTERS` (laptop $650, desktop $1,800, workstation
  $4,800), each with a `power` 1-3. `BUY_COMPUTER_HOURS`, clock-moving like
  buying a vehicle; one at a time, the old one traded in at
  `COMPUTER_TRADE_IN_SHARE`. `ComputerPanel.svelte` in Do here (the shelf at
  the store; at home Set up / Use computer). `games.computerId`.
- **Set up where you live**: `games.computerHomeId` is the home it's set up
  in; `computerReady(game)` is true only there, so moving or losing your
  home leaves it boxed until set up again (`SETUP_MINUTES` through
  `spendTime`, rolls at home like waiting, so the roommate can turn up;
  passing out leaves it boxed).
- **The desktop** (`/computer`, only at home with it ready; elsewhere it
  redirects to the city; not in `GAME_PATHS`, so no phone over it): the
  wallpaper (`games.computerWallpaper`, a place whose art it shows at the
  current hour, from `WALLPAPER_PLACES`, or null for `.desktop-plain` in
  `app.css`), icons down the left (double-click), windows
  (`components/computer/Window.svelte`: drag by the title bar, resize from
  the corner, minimise, maximise, stacking; placed with left/top, never a
  transform, so the apps' fixed dialogs aren't trapped), and a taskbar
  (Start menu with Shut down = back to the city, open windows, cash, the
  clock in its phase colour). Notices and errors show bottom right; so does
  someone at home with you. Window layout isn't kept between visits.
- **The page lends `cityContext`** (`act`, `passTime` with `TimePassing`
  over the home's art, `setNotice`), so apps act the way Do here panels do.
- **Phone apps on the big screen**: **Messages** (`MessagesApp`: contacts
  on the left, the open `TextThread embedded` on the right), **Markets**
  (`MarketsApp wide` once its window is 900px or maximised: the tabs become
  a sidebar with net worth and cash, the tab gets the width), **Lens**,
  **Spark** (their phone layouts in a window, same `/api/phone-app/[app]`
  data, refetched when the page's data changes) and **Activity** (`LifeFeed`).
- **Only on the computer**: **Gigs** (`GIGS`, freelance work: a skill and
  level to get picked, a `minPower`, minutes like a shift through
  `spendTime`, pay `expectedGigPay` = (base + per level) × `POWER_PAY` ×
  `GIG_LUCK`, skill XP; refused when starving; rolls at home like waiting;
  `POST …/computer/gig` `{ gigId }`), **Notes** (`computer_notes`, saves
  itself 0.8 s after typing, stamped in game time; `POST …/computer/notes`
  `{ noteId?, title, body }`, `…/notes/delete` `{ noteId }`), **Terminal**
  (reads your life back: `help`, `whoami`, `date`, `money`, `skills`,
  `news`, `gigs`, `neofetch`, `clear`, `exit`; changes nothing) and
  **System** (specs, the wallpaper picker, `POST …/computer/wallpaper`
  `{ wallpaper }`, what an upgrade costs after trade-in).
- Other endpoints: `POST …/computer/buy` (`{ computerId }`), `…/computer/setup`.

### Encounters (`encounterService.ts`)

**How you meet characters: by running into them in public places.** There is no
character placement or schedule — the city is quiet until chance brings
someone.

**Optional by default. The player is never forced into a chat unless they
opt in.** An encounter is shown as a card ("Mara is here.") with **Engage** and
**Ignore**; Ignore costs no time. Nothing may open a conversation without the
player choosing it, except the setting below.

- **Pulled Into Conversation** (General settings → Encounters,
  `users.approachStartsChat`, **default off**): when someone comes over
  (`'character'` approach), the city page engages at once instead of showing
  Engage/Ignore. The page load sets `pulledIntoChat` (approach is
  `'character'` and the encounter isn't engaged yet); the page tries once per
  encounter, so a failed engage leaves the normal card. Leave still works in
  the scene.
- **Loading screen:** engaging waits on the narrator (and the opener), so the
  city page covers itself with a full-screen overlay ("Mara comes over to
  you…", place and time) until the scene page is up.

- **Where:** only at locations with `isPublic: true` (everything but the
  apartment).
- **What rolls:** arriving (travel), waiting, eating and finishing a work shift
  each roll once at `ENCOUNTER_CHANCE` (0.33).
- **What you were doing** is stored with the encounter (`games.encounterActivity`,
  `EncounterActivity`: `'arrived' | 'waited' | 'ate:<mealId>' | 'worked:<jobId>'`;
  ids, so renaming a meal or job doesn't strand it) and `activityLine()` puts it
  in the scenario: "Albin has just finished eating here (sandwich and coffee)."
  The narrator, the character and the World panel all read it. Null (older
  encounters) adds nothing.
- **Who:** people from your routine first (coworkers, regulars: see People
  from your routine), else anyone in the user's character library, at
  random. Importing a card is all it takes.
- **An encounter belongs to a moment.** Every action that moves the clock
  clears it (they've moved on) — travel/wait/work then roll a fresh one; sleep
  and job applications just clear. Quit (no time) leaves it.
- **Three kinds**, rolled with who it is (`rollApproach`) and stored in
  `games.encounterApproach`. Where the place has situations, `SITUATION_CHANCE`
  (0.4) of them are a situation; the rest split 50/50
  (`CHARACTER_APPROACH_CHANCE`):
  - **Thrown together** (`'situation:<id>'`, `$lib/game/situations.ts`):
    nobody walks up; the place puts you side by side (stuck in the café queue,
    one machine left at the gym, the lift stopping, the wrong ramen bowl).
    Authored per location (`SITUATIONS`, optional `phases`), a few each. Card
    is the situation's `label` / `title`; the scenario says neither came looking
    for the other and gives the situation's `line` (it replaces the activity
    line); the narrator uses `encounter_situation_intro.txt` (attention on the
    situation, nothing that reads as interest). Either of you speaks first,
    50/50 (`SITUATION_THEY_OPEN_CHANCE`). **A new public location gets a few
    situations.**
  - **You spot them** (`'player'`): card "Mara is here."; the narrator
    (`encounter_intro.txt`) sets the scene and you speak first.
  - **They come over** (`'character'`): card "Mara comes over to you."; the
    narrator (`encounter_approach_intro.txt`) describes them coming over, then
    the character opens with a normal chat reply. **The opener takes no time**,
    like the intro; if it fails, you speak first.
  Either way it's optional (unless Pulled Into Conversation is on, for
  `'character'`): Engage and Ignore are the same. A null approach
  (encounters from before it existed) reads as `'player'`. `NO_ENCOUNTER` in
  `encounterService` is the all-cleared set of columns; `roll()` returns the
  columns to set.
- **Anonymous strangers** (General settings → Encounters,
  `users.anonymousStrangers`, **default off**): until you've engaged someone
  once in this life, their card shows no name and no picture ("Someone is
  here.", a "?" placeholder). `encounterService.isStranger()` counts any
  encounter conversation with them in this game as met, so a new life starts
  with everyone a stranger. The name and image are **not sent to the page** at
  all while hidden. The library sidebar still lists your characters, since it's
  the library and not the city.
- **Stored, not derived** (`games.encounterCharacterId`), so reloading the page
  can't re-roll it. `ON DELETE SET NULL` to `characters` clears it if the
  character is deleted.
- `GameActionError` lives in `gameActionError.ts` so `gameService` (which rolls)
  and `encounterService` don't import each other; `gameService` re-exports it.

### Encounter chat (`sceneService.ts`, `/scene/[conversationId]`)

Ported from Tenants' scene flow, on the template's chat engine.

- **Keyed on the conversation, never the character.** One character can have
  many encounters; each is its own `conversations` row with `gameId` set.
- **Scene conversations stay out of the library.** `conversations.gameId` is
  null for library chats, and every `/api/chat/[characterId]` lookup filters
  `isNull(conversations.gameId)` — the template's "find any conversation and
  make it active" fallback would otherwise hijack a scene. Scenes are also
  `isActive: false`, as in Tenants. Deleting a life cascades to its scenes.
- **Engage** creates the conversation (takes no time) and the **narrator** sets
  the scene: `data/prompts/encounter_intro.txt`, run on the **Content** LLM
  settings via `callLlm`, saved as a `role: 'narrator'` message. If narration
  fails the scene still opens, just without an intro. The player speaks first.
  **Failures on the way in are said, not swallowed:** engage returns
  `{ conversationId, problems }` (intro failed; their opener failed, "You speak
  first"); the city page leaves them in `sessionStorage` (`sceneProblems:<id>`)
  and the scene page shows them once in its error box. Before, a failed opener
  (e.g. NanoGPT's MiniMax 503ing on one card's prompt) looked like the character
  just taking their time.
  **The narrator never speaks for the character**: the prompt forbids any
  dialogue or inner thoughts, so reactions show in what they do. Narrator
  messages render with a book icon and the "Narrator" label (Tenants' styling),
  never the character's name or avatar.
  Engaging again while it's live resumes it (city card: "Continue talking").
- **Context in `conversations.scenario`** (Tenants' `buildHouseContext`): who
  ("X has run into Y", or "Y came over to X" for `'character'`), where, city,
  weekday and `HH:MM`, the place description and phase line, and what you were
  doing. Rebuilt on
  every message and passed to `generateChatCompletion(…, scenarioOverride)`,
  replacing the card's own scenario. Regenerate/swipe endpoints pass
  `conversation.scenario` too.
- **First meetings are between strangers.** Cards are often written as if the
  player were already a friend or partner, and the chat prompt names the
  player. So when `encounterService.hasMet()` finds no earlier encounter with
  them in this life, `buildScenario` adds a line: first meeting, strangers,
  they don't know your name unless you say it, and their background's history
  with you doesn't apply. It also says they **have no crush yet**: no opening
  as if smitten or with pet names ("handsome"; Kimi had every stranger do
  that), but personality comes first, so a flirty character flirts and can
  be drawn to you from early on (a first version made everyone neutral and
  killed flirting). `chat_system.txt` has the same "Strangers start from
  scratch" paragraph, `writing_style.txt`'s "Going for it" covers strangers,
  and `encounter_approach_intro.txt` gives strangers varied reasons to come
  over, liking your look among them for flirty characters. Both
  prompts also say to **take the hint**: a question you skip or dodge isn't
  asked again (Kimi kept repeating "when are you selling?"). Both intro prompts have a matching rule (no
  recognition; a stranger comes over for an ordinary reason). Later
  encounters drop the line and rely on memory.
- **Narration in the history** appears in the transcript as `Narrator: …`
  (see Chat prompts).
- **Time:** each message you send moves the clock `CHAT_MINUTES` (random 1–2)
  *before* the reply, so the character answers at the new time. Regenerating
  is a reroll of the same moment and costs nothing. **Send with an empty
  input** (the button reads Generate) has the character go on without a line
  from you: `send` with an empty message saves nothing of yours and costs the
  same time, since the conversation moves forward. Texting works the same.
- **A scene is live while it's the game's `encounterConversationId`.** Leave
  clears it (no time); so does every action that clears or re-rolls the
  encounter (travel, wait, work, sleep, apply, Ignore). After that the page
  shows the transcript read-only and send is a 409. Leaving the page with the
  back arrow doesn't end it.
- **Scene Stage** (General settings → Encounters, `users.sceneStageChat`,
  **default on**): the encounter page shows the place's art (`sceneImage` of the
  encounter's `encounterLocationId` at the *current* clock hour, so it changes
  phase as the chat moves time) behind everything: the header shaded over it,
  portrait | conversation | open space as three grid columns, so the conversation
  (a dark glass panel up to 64rem) sits in the middle of the screen with the
  room showing on both sides and the centred `ChatInput translucent` under it. Off is the plain chat,
  kept because it has its own charm.
- **Chat settings** come from `llmSettingsService.getUserSettings()` (defaults
  when unsaved), not a raw select like the template's send endpoint. A failed
  reply is a 502 naming the reason; your line stays, as in the library chat.
- `ChatInput`'s `onGenerate`, `onImpersonate`, `onGenerateImage` are optional;
  their buttons hide when absent. Scenes don't have images yet.
- **Impersonate** (ported from Tenants): the person button opens Serious /
  Sarcastic / Flirty / Impersonate (`ImpersonateStyle`, `$lib/types/chat.ts`).
  Plain Impersonate uses `chat_impersonate`; the tones use
  `impersonate_<style>.txt` (Prompts page → Impersonate tab; Tenants' text minus
  `{{world}}`). The line fills the input for review: never sent, and it takes
  no time. In encounters it's `POST /api/scenes/[conversationId]/impersonate`
  (`{ style }`, 409 once the scene has ended) with the encounter's scenario, so
  it knows the place, time and memories. Library chat passes its style too.
- **The template's default model (`anthropic/claude-3.5-sonnet`) is retired on
  OpenRouter** — pick models in Settings (Chat and Content) before chatting.

### World panel and scene actions (ported from Tenants)

**World panel** (`ChatWorldPanel.svelte`; General settings → World Panel,
`users.worldSidebarEnabled`, **off by default**, as in Tenants): how the
character is right now (mood, thinking, position, clothes, body) and where you
are. A card in the encounter page's third column (glass on the stage, solid in
the plain chat), collapsible; hidden below `lg`. That column gets the
portrait's 20rem minimum (a fixed card in a `minmax(0,1fr)` column spilled over
the chat), and below `2xl` the portrait steps aside so it's chat | World rather
than two fixed side columns crushing the chat.

- Stored as JSON in `conversations.worldInfo` (`worldInfoService`: get, update,
  `formatForPrompt`). Entities are keyed by **name**, `user` for you. Tenants'
  panel and prompts looked for a `character` key that its generator never
  wrote, so its "expanded by default" and `{{char_mood}}` blocks were dead; here
  sections start open and prompts use `{{world}}`.
- Written by `worldStateService.generate()` on the **Content** LLM with
  `data/prompts/world_generation.txt` (Tenants' single-character prompt, reworded
  for places in a city, plus your position and `{{previous_state}}`, which
  Tenants passed but its prompt never used). Tenants' parser: `Name:` opens a
  section, `key: value` is text, `key:` opens a list that takes every
  `item: description` until the next header (so lists go last in the format).
  Unlike Tenants, a failed call or empty parse **throws** (502) instead of
  storing an invented "casual shirt" state.
- `sceneService.refreshWorld()`: last 20 messages, the scenario, previous state
  as baseline. **Live encounters only** (409 once ended); takes no time.
- The page shows the stored state, then refreshes on open (the clock has usually
  moved). **Refresh Automatically** (`autoWorldStateEnabled`, off) refreshes
  again after a random `autoWorldStateMinMessages`–`MaxMessages` (5–12) replies.
- `{{world}}` goes to the impersonate tones (restored from Tenants, wrapped in
  `{{#if world}}`) and to scene actions. The chat prompt does **not** use it,
  as in Tenants.

**Scene actions** (`sceneService.sceneAction()`): the ⚡ menu in `ChatInput`
(`onSceneAction`, `characterName`): Look at {name}, Look at Scene, Explore
Scene, Narrate Scene; and `look_item` from the eye beside each item in the World
panel (`onLookAtItem` gets the entity key; the page turns `user` into your
name). Types in `$lib/types/chat.ts` (`SCENE_ACTIONS`, `ItemContext`).

- Saved as a `narrator` message and emitted over the socket. **Take no time**,
  like the intro. Live encounters only.
- Content LLM (our narrator's, not Tenants' chat model), prompts
  `data/prompts/action_<type>.txt`: Tenants' text plus `{{scenario}}` in every
  one (the place and time, or "look at scene" invents the surroundings),
  `{{#if world}}`, and the intro's rule that the narrator never speaks for
  either side. Variables: `{{char}} {{user}} {{description}} {{scenario}}
  {{world}} {{writing_style}} {{history}}`, and `{{item_owner}} {{item_name}}
  {{item_description}}` for `look_item`.
- Not ported: Tenants' random narration (actions fired by themselves every few
  messages).

### Location actions in encounters (`sceneService.moveTogether()`)

The 📍 menu in `ChatInput` (`onGoSomewhere`), beside ⚡: things to do with
where you are: **Go somewhere together** and **Pass time**.

- `TravelModal.svelte` (the city page's travel picker, titled "Go somewhere
  together") lists the city's places.
- **You agree in the chat; the button just goes.** The character doesn't get
  a say (the user's call). Costs `TRAVEL_HOURS`, checked by the same
  `assertCanTravel()` as travelling alone (judged on arrival). Needs move
  awake the whole way: no pass-out mid-walk (not `spendTime`, whose pass-out
  sends you home). No encounter roll: you're with someone.
- `games.locationId` changes; the encounter goes on. `encounterLocationId`
  stays where it **began** (memory and the sidebar date and place it by that).
  `buildScenario` then says "met at X and came to Y together" and drops the
  activity line, which belonged to the first place.
- The narrator (`action_move.txt`, `{{from}}` `{{to}}`, Content LLM via the
  shared `narrate()`) describes the way over and the arrival; a failure is
  returned in `problems`, the move stands.
- The page runs `TimePassing` as the city does, then switches its place and
  stage art. Live scenes show where you are now; ended ones where they began.

**Pass time** (`sceneService.passTime()`): `PassTimeModal.svelte`, a grid
like SleepModal's: 15 / 30 / 45 minutes, then 1 to 24 hours, each greyed when
the place would close before it's up (`openThrough()` in `city.ts`: open at
every hour touched, the end included). You stay put and the encounter goes
on; needs move awake (no pass-out), nothing rolls, as with going somewhere.
The narrator (`action_pass_time.txt`, `{{duration}}`) covers the time between
at the new time, without resolving anything between you. Both actions share
the page's `spendTogether()`.

### Calling someone over (`gameService.callOver()`)

How you meet someone you know on purpose (a night at the bar you agreed by
text): **Call someone over** in the city page's Do here (public places only,
like every encounter) opens `CallOverModal` with the people in your phone.

- **Here and now.** For a time agreed ahead, see Meetups below. They don't
  get a say, as with going somewhere together.
- You wait `TRAVEL_HOURS` while they get here (`spendTime`, so you can pass
  out, and then nobody is there). The place must still be open when they
  arrive (409). Then they're the encounter with approach **`'called'`**
  (activity `waited`): card "You asked them over / Mara is here to meet
  you.", optional like any encounter (Pulled Into Conversation only acts on
  `'character'`).
- Engaging: the scenario says you asked them to meet you here and they've just
  arrived; the narrator uses `encounter_called_intro.txt` (them arriving and
  finding you), and they open, as for `'character'`.

### Meetups (`$lib/game/meetups.ts`, `contactService.planMeetup()`)

Meeting someone at a time you agreed by text: **Plan a meetup** in the
thread's 📍 menu (`ChatInput`'s `onPlanMeetup`) opens `MeetupModal`: day
chips (this week, from today), an hour grid like SleepModal's, and the
public places as `PlacePicker` shows them at that hour (closed ones greyed).
As with going somewhere together, **you agree in the texts and the button
records it**; the character doesn't get a say.

- **One plan per contact**, on the contact row (`contacts.meetupLocationId`,
  `meetupDay`, `meetupHour`, null together; `meetupOf()`). A new plan
  replaces it; the modal's Call it off clears it. Takes no time.
  `POST|DELETE /api/phone/[characterId]/meetup`. `meetupProblem()`: a public
  place, open at that hour, later than now (409 otherwise).
- **Shown** in the thread header ("Meetup / Corner Café, tomorrow at 18:00",
  click to change) and the city page's **Meetups** list above Remembered,
  each linking to its thread. The reply's text scenario says it's planned
  (and, once it's started, that they're there waiting).
- **A notice in the thread** for each plan and call-off
  (`textService.meetupNotice`, the endpoint returns the thread): a
  `role: 'system'` row stamped at the game's time, "[Albin and Mara planned
  to meet at Corner Café, Tuesday (day 2) at 18:00]" / "[Albin called off
  meeting Mara at Corner Café]", shown as a centred pill like the
  encounter's number swap, and read as it is in the timeline and summaries.
  **Notices aren't texts:** the last reply (reroll, versions, on the server
  and the page), your latest texts (reactions, `timePassedNote`) and the
  sidebar's latest text all skip system rows. A reroll's new reply lands
  after the notice.
- **They wait `MEETUP_WAIT_HOURS` (1)** from the hour. `encounterService.roll()`
  takes the game and the action's end time, and checks first for a meetup
  at that place that's on then (`meetupHere`): it beats the random roll.
  So arriving in the window, or waiting, eating or finishing a shift there
  into it, makes them the encounter, approach **`'planned'`**, and the plan
  is done. Card "Your meetup / Mara is here to meet you."; the scenario says
  you arranged it and who got there first (activity `arrived`: they were
  waiting; else they've just arrived); the narrator uses
  `encounter_planned_intro.txt`; they open, as for `'called'`.
- **Not showing up:** once the hour is over (`meetupOver`),
  `textService.missedMeetups()` (fire and forget, next to
  `summariseEnded` after every clock-moving action, and after sleeping
  together) clears the plan (`clearMeetupIf`, so only once) and they text
  you about it: `text_stood_up.txt` on the reply only, like the
  out-of-the-blue texts (decision engine, mood, maybe a photo; the sidebar
  hears `text-received`). Not during a live encounter (no texts while you're
  with someone): the next action after it does it. Someone right here as
  your encounter doesn't text; the plan just goes.
- Rolls happen only on actions: texting or chatting past the hour doesn't
  bring them, and the meetup is judged at your next action.

### Their place (`placeService.ts`, `character_places` table)

Meeting someone at their own home: **Meet at their place** in the thread's
📍 menu (`ChatInput`'s `onMeetAtTheirPlace`) opens `MeetupModal` with
`theirPlace` (day and hour, no place grid). It's a meetup like any other
(same plan columns, notice, one-hour window, stood-up text), at a place
**generated for them in this life**.

- **Generated on first plan**, text only (no art, by the user's choice):
  `contentLlmService.generatePlace` on the Content LLM,
  `content_character_place.txt` (`Name:`, `Description:`, one line per
  phase; a missing line throws, a 502 naming it). One row per game and
  character (cascades with both), reused for later plans.
  `POST /api/phone/[characterId]/meetup` with `{ theirPlace: true, day,
  hour }` makes it if needed and returns it as `place`.
- **A location like the city's**, id `place:<row id>`, `kind: 'home'`,
  `isPublic: false`, always "open", `ownerCharacterId` set. `getLocation()`
  finds them through a registry in `city.ts` (`registerPlaces`): the server
  loads every row in `hooks.server.ts` (once) and adds each new one; the
  client gets the active life's from the root `+layout.server.ts`.
  `sceneImage()` is **null** for them, and the stage, `TimePassing` and
  `PlacePicker` (a blank card, "By invitation") cope with that.
- **Only by plan:** the travel picker lists it only while a meetup's planned
  there (`invited`), and `gameService.travel` (`assertInvited`) allows it
  only arriving inside the meetup's window: earlier is a 409 ("You'd be
  early…"). Never a destination for going somewhere together
  (`assertCanTravel` refuses it without `invited`).
- **Nobody turns up by chance** there: `encounterService.roll` only checks
  the meetup. Arriving makes them the encounter (`'planned'`): card "Your
  visit / Mara is at the door.", the scenario says they invited you over and
  you're at the door, and the narrator uses `encounter_visit_intro.txt`
  (them opening the door). Text scenarios say they've invited you over.
- Once you've arrived the plan is done, so leaving takes it out of Go
  somewhere again.

### Contacts: swapping numbers (`contactService.ts`, `contacts` table)

First step of phone texting (inspired by the user's Cupid-AI,
`D:\Stuff\Coding\AI\Cupid-AI`). **Numbers are swapped in encounters, by the
character's choice**, and kept per life: `contacts` (game, character, the
encounter's conversation, place, day/hour/minute), one per character per life,
mutual (giving yours or getting theirs both count).

- **The chat model decides, in character.** No button and no Decision LLM call:
  swapping is rare, and the reply already knows what happened. While you don't
  have their number, `send` appends `data/prompts/number_exchange.txt` to the
  scenario *for that reply only* (never stored, so impersonate, the World panel
  and rerolls don't see it): it's their call, most people don't give it to
  someone they just met, and a reply that gives theirs or takes yours ends with
  `[NUMBERS EXCHANGED]`. `contactService.takeTag()` always strips the tag,
  then the contact is saved. You ask in your own words. Tested: a warm
  character said yes after some talk, a guarded one refused a cold ask.
- `send` returns `newContact` and saves a `role: 'system'` message after the
  reply, `[Albin and Mara swapped numbers]` (Cupid-AI's system messages, as
  for its background changes). `ChatMessages` shows it as a centred pill,
  brackets off; every transcript (chat, memory, World panel, scene actions)
  reads it as it is, so they know it happened. It isn't a turn: swipe
  controls stay on the reply above it, and regenerating that reply leaves it.
  The place line reads "· In your phone". The sidebar shows a phone icon
  on the encounter where you got it (`EncounterListItem.gotNumber`).
- **Known gap:** rerolling the reply that swapped keeps the contact even if the
  new version says no.
- **Remove and block** (`contactService.remove` / `block` / `unblock`, no
  time): the thread's **+** menu (`TextComposer` `onRemove`, `onBlock` with
  `blockLabel`) asks once more in a card over the composer, then
  `POST /api/phone/[characterId]/remove|block|unblock` (`contactAction` in
  `$lib/server/contactEndpoint.ts`) and the host closes the thread
  (`TextThread`'s `onRemoved`; the page goes to the city). Removing deletes
  the contact row (relationship and any meetup go with it; a favour still
  asked lapses as ignored); the text thread is kept out of sight and carries
  on if you swap again. Not your roommate (409: ask them to move out).
  **Block** also adds a `blocked_contacts` row: `add`/`addMatch` do nothing
  for them, the encounter reply isn't given `number_exchange.txt`, the Spark
  deck and wrong-number picks leave them out, and Lens' Message is a 409.
  You still run into them. The phone's Messages lists them under
  **Blocked** with Unblock (`/api/contacts` returns `blocked`).
- **Phone: the left sidebar's second view** (Encounters | Phone; the user
  didn't want a page of its own in the top bar). `GET /api/contacts` →
  `contactService.list`: latest texts first, then the untexted by name. Each
  row: portrait, name, the last text (with "You: ", and its time in phase
  colour, weekday when not today) or "Met at <place>"; it opens the thread.
  A thread page opens the sidebar on Phone with its contact highlighted;
  elsewhere the last choice is kept (`localStorage.sidebarView`). Sending a
  text dispatches `contactsUpdated`, which the sidebar refetches on.

### Texting (`textService.ts`, `/phone/[characterId]`)

- **One thread per contact per life**: a `conversations` row with
  `isTextThread` (made the first time the thread is opened). Every
  encounter query filters it out: the sidebar list (`listEncounters`), and
  memory (`summariseEndedNow`, `getMemories`), since a thread never "ends".
  `hasMet` still counts it, harmlessly (you've met anyone in your phone).
- **Each text you send takes `TEXT_MINUTES` (1)** through `spendTime` (needs
  move; like encounter chat you don't pass out mid-thread); the reply is
  written at the new time. **Not during a live encounter** (409). A pending,
  unengaged encounter is left alone. **Not to someone who's right here**:
  your encounter (engaged or not) can't be texted (`assertCanText`, 409);
  their thread redirects to the scene (or the city if not engaged) and their
  sidebar row (`ContactListItem.nearby`) is unlinked, "Here with you". An empty send (Generate) has them text
  again, for the same minute.
- **Prompt:** `data/prompts/text_system.txt`, the user's own Cupid-AI
  texting prompt (its "Explicit" preset, `Cupid-AI/backend/config/users/2/
  presets/`) nearly whole: **short by default** (most messages one or two
  lines, multi-paragraph rare, "when in doubt, go SHORTER"), current
  activity, checklist, be real, be curious, surroundings, boundaries, graded
  time gaps. Minus its NSFW sections, "dating app", "you'll never meet" and
  schedules (the activity comes from the thread or the model). Cupid's
  *default* prompt asks for 2-4 paragraphs and made walls of text here. Via
  `generateChatCompletion(…, promptKey)`. The NSFW version is a personal
  prompt.
  No asterisks or actions; each line is its own bubble.
- **Scenario:** you're texting, when and where you swapped numbers, the time
  now, where you are; where *they* are is left to the model (no schedules),
  kept consistent with the thread. Their encounter memories are **not** in
  the scenario: they go into the thread (below).
- **Memory, shared with encounters:** a thread never ends, so it's summarised
  a stretch at a time into `text_summaries` (one row per stretch, up to
  `lastMessageId`, dated by its first text). `memoryService.summariseEndedNow`
  does it alongside encounters, i.e. after any clock-moving action other than
  texting, so a batch of texts is remembered once you've gone and done
  something else. Needs a back-and-forth (an unanswered text waits).
  `content_text_summary.txt` on the Content LLM, transcript with its time
  lines (`textTimeLines.ts`, shared with the reply prompt). `getMemories`
  merges both kinds newest-first (`Memory.kind`, `key`); text memories read
  "…, by text" and link to the thread from the city's Remembered list.
  Encounters recall them under "Earlier:". **Engage summarises their thread's new
  texts first** (`memoryService.summariseThread`, awaited, waiting out one
  already in flight), since Engage moves no clock: texts sent just before
  meeting would otherwise be missing. A failure goes into engage's
  `problems`.
- **Compaction** (Cupid-AI's, `textService.compact`, **prompt only**: no
  text is deleted, unlike Cupid). Room = context window − max tokens − the
  rest of the prompt (estimated). Once the thread passes
  `COMPACT_THRESHOLD_PERCENT` (90) of it, its oldest `text_summaries`
  stretches replace their texts as "[EARLIER TEXTS, SUMMARISED - from …]"
  until under `COMPACT_TARGET_PERCENT` (70); the latest `KEEP_UNCOMPACTED`
  (30) texts are never touched. Older texts not summarised yet are
  summarised then (`summariseThreadUpTo`). Encounter chats aren't compacted.
- **Time:** messages store the in-game time sent (`messages.sentDay/Hour/
  Minute`). The prompts get the thread as **one timeline**
  (`textTimeLines.buildTimeline`, Cupid-AI's TIME GAP markers in game time):
  "[TIME PASSED - 13 hours 3 minutes later, now Tuesday (day 2), 08:15]"
  before a text `TEXT_GAP_MINUTES` (30) or more after what came before, and
  each encounter they remember as "[IN PERSON - Monday (day 1), 18:00, City
  Park]" + its summary where it happened (`recallMemoriesFor`, same budget as
  encounter recall; a reroll leaves out meetings after its reply). When your
  latest texts follow a gap or a meeting, `timePassedNote` closes the
  transcript saying so (Cupid's closing TIME GAP reminder). **Gaps are normal**: the note and
  `text_system.txt`'s TIME AWARENESS say to answer for the time it is now but
  not to remark on how long a reply took or expect you to be online, unless
  the gap matters (a promised reply, something urgent, a plan in between). Markers are role
  `system`, which `formatHistory` prints without a name. The summary prompt
  uses the same markers without meetings (`withTimeLines`). The page shows a
  time line in the thread at the same gaps. Tested: after a meeting in the
  park between texts, the reply brought up the walk in the park.
- **Looks like Cupid-AI's chat**, minus its own features (status, mood,
  memories, menu): a portrait panel on the left (hideable, `lg` and
  up, remembered in `localStorage`), bubbles with the in-game time on each
  text's last line. Cupid's banner header was tried and was too much; the
  header is the encounter page's (back, name, clock). The phone sidebar's
  rows match Cupid's. On the right (`2xl` only, so the thread isn't
  squeezed), **Remembered**: their encounter memories with you in this life
  (`getMemories(game, character)`, encounters only: the thread's own stretches
  are on the page), each with a link to its transcript.
- **One row per text, as Cupid-AI stores them.** Your text and their reply
  are split by line on save (`splitLines`), so each bubble is its own message
  and can be edited or deleted on its own. A reply is the run of their rows
  after your last text (`lastReply`). Texts from before this keep several
  lines in one row: still a bubble per line, edited and deleted together.
  Consecutive texts sent in the same minute show the time once, on the last.
  **They don't start typing at once** (the user found the instant dots
  unreal): after you send, the dots wait `PICK_UP_MS` (0.5-1 s, as if
  they hadn't picked up their phone), and the reply stays behind them for at
  least `MIN_TYPING_MS` once they show. Rerolls show the dots at once.
  **Their texts arrive one at a time** (`showThread` on the page, after a
  send or a reroll): the first as soon as the reply is in, the rest 0.5-1.5 s
  apart (Cupid-AI's spacing, which it does server-side over the socket) with
  "typing" between, each sliding in (`.animate-slide-up` in `app.css`, off
  with reduced motion). Edits, deletes and version switches are instant.
- **Message tools; none take time.** Hover a text for Edit (Enter saves,
  Escape cancels) and Delete (that text and everything after it, as in
  encounters; the clock stays). Text-specific endpoints
  (`/api/phone/[characterId]/messages/[messageId]` PATCH/DELETE,
  `/version`), not the generic chat ones: **a reply's versions live on its
  first row** (`swipes` = whole replies, `currentSwipe`), which the generic
  edit would overwrite with one line. After an edit or delete,
  `syncVersions` writes the shown version back from the rows. **Regenerate**
  (input button, or › past the newest version) is `textService.reroll`: the
  reply that ends the thread, written on `text_system` at the time it was
  sent, rows replaced, added as a version; ‹ n/m › (`showVersion`) swaps the
  rows to another. **Impersonate** writes texts, not roleplay:
  `text_impersonate.txt` and `text_impersonate_<style>.txt`
  (`generateImpersonation(…, texting)`); like `text_system` they're not on
  the Prompts page. Edits and deletes don't touch memory: a stretch already
  summarised keeps its summary.
- **Decision engine and photos** (Cupid-AI's, `decisionEngineService`,
  `textService.decide`): before a reply (send and reroll), the
  **Decision** LLM reads the thread (`text_decision.txt`, Cupid's prompt,
  `Key: value` lines parsed by prefix) and decides `Send Image`. Yes → the
  **Image** LLM picks Danbooru tags in one call, Cupid's way
  (`imageTagGenerationService.generateTextPhotoTags`, `text_image_tags.txt`:
  Cupid's tag prompt sections in its order, with your tag library
  `data/tags_<userId>.txt` from the Tags page, the base appearance, the
  scenario and the thread). Earlier photos in the timeline are listed so the
  **outfit stays the same**, unless a TIME PASSED or IN PERSON marker came
  since the last one (Cupid's time-gap rule: new clothes). Library chat keeps
  the template's three-call tagging → `sdService` renders them on the
  character's base `imageTags` → saved to `data/images/`, served by
  `/api/images/[filename]` (was missing from the copy). The photo is a row of
  its own, first in the reply, in the template's `[SD_IMAGE]url|tags[/SD_IMAGE]`
  form (`$lib/sdImage.ts`), but holding **what's in the picture** (base +
  chosen tags), not the full SD prompt. Transcripts read it as `[Photo: …]`
  (`buildTimeline`), the sidebar as "Photo". The reply gets `text_photo.txt`
  (caption it) or, without a photo, `text_no_photo.txt` (models faked "*sends a
  pic*" otherwise), both for that reply only, like `number_exchange`.
  - **Only characters with Image Tags** send photos (as Cupid's `hasImage`).
    No decision call at all without them or inside the cooldown
    (`users.textImageCooldown`, General settings → Phone, default 3 of their
    replies since the last photo, 0 = none). "Photos lately" (last 5 replies)
    goes in the decision prompt.
  - **Failures are said:** decision, tag or SD failures return `problems`, shown
    in the page's error box; the reply still comes, without a photo.
  - A photo row can be deleted, not edited. Rerolls decide again.
  - `sdService` sends `hr_additional_modules` (Cupid's fix): Forge 500s on a
    hires-fix request without it.
  - **Reaction** (same call): an emoji on your latest texts, stored on your
    last row (`messages.reaction`), not on the reply (its rows are rewritten
    by versions). Emitted over the socket (`text-reaction`, the thread's
    conversation room) before the reply is written, Cupid's early reaction;
    the page shows it as a badge on your bubble. Nothing new from you
    (Generate) = no reaction; a reroll decides it again. **Spaced out**: not
    within `users.textReactionCooldown` (default 4) of your texts since the
    last one; the prompt's Reaction part is left out then (`{{#if react}}`).
    With neither a reaction nor a photo possible there's no decision call.
  - **Your personal `text_decision.txt` and `text_image_tags.txt`** are your
    Cupid wording (Explicit preset, `imageTagPrompts.json`); the tracked
    defaults are Cupid's clean built-ins, toned down. Your tag library is
    Cupid's `danbooru_tags.txt`.
  - **Thought** (same call, Cupid's): every `users.textThoughtFrequency`
    replies of theirs (default 5; Cupid counted 10 messages from both sides,
    but rows here are one per line), their private inner monologue. Emitted
    over the socket (`text-thought`), shown 8 s at the top left of the
    portrait, **never saved**. Hidden with the portrait (below `lg`).
  - **Character Mood / Goal / State** (same call, Cupid's): stored on the
    thread (`conversations.characterMood/Goal/State`), decided again when
    none is set, when time passed before your latest texts (the closing TIME
    PASSED note; the old ones aren't shown to the decision then), or every
    `users.textMoodFrequency` replies (default 5). Goal and state are set or
    cleared each time; mood stays when none comes back. States come from
    `character_states.txt` (`$lib/server/characterStates.ts`, `id | Name |
    description`; a prompt file, so your personal copy is your Cupid list and
    the tracked default a clean subset); an id not in the list is dropped. The
    reply gets them as Cupid's "Current Mood/Goal" and "[Right now: …]" lines
    (reply only, never stored); the photo tags get mood and state. The page
    shows mood and state as pills in the header (goal on hover), updated over
    the socket (`text-character`). Cupid's edit modals not ported.
  - The parser strips `*` and backticks but not `_` (state ids have them).
  - Not ported from Cupid: voice, unmatch, background "Mood" effects.
- **Texts out of the blue** (Cupid-AI's proactive messages,
  `textService.textFirst`): a random contact texts you. **Paced by the game
  clock, not per action** (`$lib/game/textPacing.ts`; a chance per action
  sent several a day): about `users.textsPerDay` a game day (General
  settings → Phone, default 1.5, 0 = never), contacts and strangers
  together, `users.strangerTextShare` percent (default 25) from strangers
  (below). The next one is scheduled on the life (`games.nextTextAt`,
  `absMinutes`; the gap is the average ± half, `nextTextGap`; a life's
  first look only starts the clock) and claimed compare-and-set by
  `gameService.maybeTextFirst` after travel, wait, eat, a shift and the
  other clock-moving actions that turn up no encounter (not if you passed
  out; not Call over, someone's coming). If the kind picked has nobody to
  send it, the other kind gets the turn. (`db:push` asks if `texts_per_day`
  and `stranger_text_share` are renames of the old percent columns: pick
  create; the old ones are dropped.) **Background, never awaited**
  (`gameService.maybeTextFirst`): costs no time, stamped at the action's end
  time, failures only logged. The first text since swapping numbers is an
  icebreaker (`text_proactive_first.txt`, always sent); later ones ask the
  Decision LLM first (`text_proactive_decision.txt`, Cupid's: yes unless a
  timing expectation in the thread is still open), then write a fresh opener
  (`text_proactive.txt` + a random style from `text_openers.txt`, `Name |
  description | examples; … | instruction` per line, and Cupid's gap line).
  The note goes on the reply's scenario only, like `number_exchange`. The
  thread carries the [IN PERSON] meetings, so they bring up last night. The
  usual decision call runs with `proactive` (mood/goal/state decided fresh;
  a photo possible). No cap on unanswered texts in a row (Cupid had one).
- **Unread:** `conversations.lastReadMessageId`; their texts after it are
  unread (`ContactListItem.unread`). `textService.seen()` marks the thread
  read: the thread page's load and every thread action's returned messages
  (rewritten rows get new ids). The sidebar shows a count on each row, a
  total on the Phone tab, and the total on the collapsed sidebar's toggle.
  With the sidebar collapsed, a text out of the blue also shows as a toast
  at the top right (portrait, "Mara texted you", the line; 8 s, click opens
  the thread; not while you're on that thread). It
  refetches on `text-received`, emitted to the user's socket room
  (`user-<id>`, joined from the `userId` cookie on connect; `MainLayout`
  inits the socket).
- **Not yet:** characters texting first on their own schedule (only after
  your actions).

- **Looks like a messaging app** (the user found the old bar "a whole bunch
  of elements"): texts in a run sit close together with a tail corner on the
  last one, the time goes under the run instead of inside the bubble,
  "typing" is three dots in a bubble (`.typing-dot`, `app.css`), and the
  input is **`TextComposer.svelte`**, not `ChatInput`: one **+** (Plan a
  meetup, Meet at their place, Write it for me in four tones, Rewrite
  their reply), a rounded field, and a round button inside it that sends
  (blue, like your bubbles) or, with nothing typed, has them text again
  (Generate). Every menu item is an optional prop. `ChatInput` stays the
  encounters' bar, with its roleplay colouring.

### Texts from strangers (`$lib/game/unknownNumbers.ts`, `unknownNumberService.ts`)

Numbers you don't have text you now and then: someone who got the wrong
number, or a scammer after your money. They open alike on purpose (the
crypto "mentor" starts with a wrong-number text) and both show as a bare
number, so you can't tell at a glance.

- **When**: `users.strangerTextShare` percent of the texts out of the blue
  (paced as above, `unknownNumberService.textNow`). A wrong number at `WRONG_NUMBER_SHARE` when
  someone in the library is unmet (no contact, conversation or unknown
  thread in this life); only one con at a time.
- **Tables**: `unknown_threads` (kind `wrong_number` with `characterId` and
  `intended`, or `scam` with `scamId`; a fake `number`; `state` open /
  blocked / gone / quiet; the ask on the table `asking`/`askPretext`,
  `asksPaid`, `paid`, `skimDay`, `followUps`, `lastReadId`) and
  `unknown_texts` (user / assistant / system rows, game time).
- **Wrong number**: the character's text to someone in their own life
  (`text_wrong_number.txt` on `text_system`, a "To: Name (who)" first line
  parsed off into `intended`). Your replies get answers in their voice with
  `text_wrong_number_reply.txt`. After `WRONG_NUMBER_SAVE_AFTER` (3) replies
  they go in your phone (`contactService.addMatch(…,
  WRONG_NUMBER_LOCATION_ID, at)`, dated when they first texted), the texts
  move into a normal thread with a "[Albin saved Jun's number]" notice, the
  unknown thread is deleted, and the phone opens their thread. Lists say
  "Texted the wrong number"; the text scenario says so; their first meeting
  in person gets a line from `matchScenario.firstDateLine`.
- **Scams** (`SCAMS`): new phone ("it's me"), a parcel fee, a crypto mentor,
  a giveaway, a task-job offer, a police fine (only with a record or heat,
  `when`). Each has a persona, a script, a templated opener, `askAfter` (your
  replies before the ask; 0 = the opener asks), a list of `asks`, templated
  chatter, nudges and a farewell. Replies are the chat model on
  `unknown_scam.txt` with one instruction line (build trust / make the ask /
  keep pressing / thank and come back for more / say goodbye); a templated
  line when the LLM fails (said in `problems`). An ask sets `asking` and
  adds an "Asked for $X" notice.
- **Pay** (no time, cash only): the money goes, a feed line, and they come
  back with the next ask; after the last they say goodbye and the number goes
  `gone`. Texting it then: "Not delivered" and a feed line saying it was a
  scam (`revealed`). Scams with `skims` (the link ones) drain your card the
  next day (`skimAmount`: `SKIM_SHARE` of cash, at least `SKIM_MIN`), the
  `unknown-numbers` catch-up, with a feed line. `scam` is a `MONEY_KINDS`
  kind. **Block** (no time) ends it.
- **Left on read**, a scammer nudges after `FOLLOW_UP_HOURS`, up to
  `MAX_FOLLOW_UPS`, then goes `quiet` (templated, checked at the same
  moments as new texts). Wrong numbers never chase you.
- **Logic `SCAM_SENSE_LEVEL`+** shows a hunch under the thread ("Something
  about this feels off." / "Seems like an honest mistake.").
- **UI**: the phone's Messages lists **Unknown numbers** above Contacts
  (`/api/contacts` returns `unknown`; unread counts in the badge).
  `UnknownThread.svelte` is the thread (bubbles as `TextThread`, the ask as a
  card with Send $X / Block over the `TextComposer`, whose + has Block). The
  toast for one (`text-received` with `unknownId`) opens it in the phone
  (`phoneOpenUnknown` window event). Endpoints: `GET
  /api/phone/unknown/[threadId]`, `POST …/send` (`{ message }`, takes
  `TEXT_MINUTES`, not during a live encounter), `…/pay`, `…/block`
  (`unknownAction` in `$lib/server/unknownEndpoint.ts`).
- **Known gaps**: the home computer's Messages doesn't list unknown numbers
  yet; a wrong-number character can still turn up on Spark or as an
  encounter before they're saved (they're a stranger, which is true).

### Left sidebar: encounters (ported from Tenants' scene list) and Phone

Encounters only (its Phone view moved into the phone).

The sidebar (`MainLayout.svelte`) lists the **active life's encounters**, not the
template's characters (those live on the Library page). Grouped by day, newest
first ("Today" for the life's current day, else the weekday; "Earlier" for
encounters from before time and place were recorded). Each row: who, the time in
its phase colour, the place (· "Still talking" for the live one), the summary
once written; links to `/scene/[conversationId]`, highlighted when you're on it
(the scene page passes its own path as `currentPath`). Search matches name or
place.

- `sceneService.listEncounters()` via `GET /api/encounters` →
  `{ day, encounters }` (`day` null with no active life). Leaves out encounters
  where you never said anything (Tenants filtered intro-only scenes the same
  way), except the live one.
- `$lib/stores/encounters.ts` keeps the last list so it shows at once, but
  unlike Tenants it **refetches on every page**: the clock moves on many pages
  (ending encounters, writing summaries) without an event the layout hears.
- No row limit (Tenants capped at 60).

### Scene memory (`memoryService.ts`, ported from Tenants)

**Characters remember earlier encounters with you, within one life.** Ported
from Tenants' `summariseFinishedScenes` / `recallFor`, without threads,
rumours or satisfaction.

- **Where and when** an encounter began is fixed on its conversation at Engage
  (`encounterLocationId`, `encounterDay`, `encounterHour`, `encounterMinute`):
  that's what its memory is dated and placed by.
- **Summarised once it has ended**: unlike Tenants' rooms, an encounter has a
  definite end (Leave, Ignore, or any clock-moving action). Each of those calls
  `memoryService.summariseEnded()`, **not awaited**, which summarises every
  ended, unsummarised encounter in the life. A failure leaves `summary` null
  and is retried at the next end. No back-and-forth (no line from both sides)
  is skipped. An in-flight set stops overlapping calls paying twice.
- Content LLM, `data/prompts/content_scene_summary.txt`: one plain paragraph,
  nothing invented. The rule against answering an unanswered question was
  added after gpt-4o-mini made up a reply for the player.
- **Recall** goes into the scenario under **"Earlier:"** (`buildScenario`, now
  async), one line per encounter, `- Monday (day 1), 10:05, Corner Café: …`,
  oldest first. Only that character's encounters in this game. An encounter
  never recalls itself.
- **Budgeted in tokens**: `users.sceneRecallPercent` (default 15, clamped 0-90,
  0 = off) of the chat settings' `contextWindow`. Walked newest-first, so the
  oldest drops off; the most recent is always kept. `estimateTokens()` is ~4
  chars a token. Set in General settings → Scene Memory.
- **Readable**: the city page's **Remembered** section lists every summary in
  the life, newest first, folded, with a link to the transcript. It's the same
  text the characters recall, so a bad summary is visible rather than mysterious.

### Chat prompts (`llm.ts`, ported from Tenants)

Chat and impersonation send **one system message**: `chat_system.txt` /
`chat_impersonate.txt` with the conversation inside it as a `Name: line`
transcript via `{{history}}`, not as separate chat messages.

- Variables: `{{char}}`, `{{user}}`, `{{user_description}}` (persona or profile
  bio), `{{description}}`, `{{personality}}`, `{{scenario}}`,
  `{{example_dialogue}}`, `{{history}}`, `{{writing_style}}`; conditionals
  `{{#if x}}…{{/if}}` and `{{#unless x}}…{{/unless}}`. A prompt missing
  `{{history}}` or `{{example_dialogue}}` gets the block appended rather than
  dropped.
- **Placeholders inside the card and persona text are filled too**
  (`{{char}}`/`{{user}}`, any case) before that text goes into the prompt; in
  the template and Tenants they reached the model as literal braces. All values
  are inserted with function replacements, so `$&` in a card stays literal.
- `writing_style.txt` is Tenants' guide, reworded for meeting people around a
  city, edited on the Prompts page (Chat tab).
  Its "Sound like a person, not a script" section (and a line each in
  `chat_system.txt`'s checklist and `text_system.txt`) is against the
  sitcom register Kimi fell into: a zinger every line, clever metaphors, the
  same nickname and running gag every reply, ending on deals, speeches.
  They also say most replies have no question and never two in a row
  ending on one (Kimi asked something every reply; `text_system`'s BE
  CURIOUS used to say "most of the time, ask something back").
- **Default prompts carry no NSFW content** — the user's call. Tenants' NSFW
  writing-style section and the description prompt's KINKS section were left out
  of the defaults, and live in the user's **personal prompts** instead.
- **Personal prompts** (`src/lib/server/prompts.ts`): `data/prompts/<key>.txt`
  are the tracked defaults; `data/prompts/personal/<key>.txt` (gitignored)
  overrides one when present. **Every prompt read goes through `readPrompt()`**:
  chat, impersonate, writing style, content, decision, image, encounter intros.
  The Prompts page saves to the personal copy; saving text identical to the
  default deletes the copy, so Reset to default + save goes back to the default.
  Never put NSFW into a tracked default; never commit `personal/`.
- **Notes to the reader are cut** (`stripMetaNotes`, `src/lib/server/metaNotes.ts`):
  GLM sometimes ends a reply with "This is a private roleplay between
  consenting adults…". Every chat reply and impersonation drops a paragraph
  that mentions the roleplay/fiction *and* consent, ages, boundaries or rules,
  and has no quotes or asterisks. `chat_system.txt` also asks for no notes.
- The card's own `system_prompt` is not appended (as in Tenants): it came after
  the length and formatting rules and overrode them.
- The template's `system.txt` / `impersonate.txt` are gone; the Prompts page
  always edited the `chat_*` files, which chat never read.

### Message formatting (`ChatMessage.svelte`, ported from Tenants)

`*actions*` render as muted italics, `"speech"` brighter, `*emphasis*` inside
either as bold. Two per-user toggles in General settings → Text Processing
(`users.textCleanupEnabled`, default on; `users.autoWrapActions`, default off):

- **Text Cleanup** — straight quotes, dashes to `-`, a space between
  `*action*"speech"`, and odd asterisks balanced per line.
- **Auto-wrap Plain Text** (only with cleanup) — bare text outside quotes and
  asterisks becomes an action. Applies to your own messages too.

Display only: the stored message is never changed. Tenants' name highlighting
was not ported.

### LLM providers

Picked per config (Chat, Decision, Content, Image) in `LLMSettingsForm`:
OpenRouter, Featherless, NanoGPT. NanoGPT was ported from Tenants
(`https://nano-gpt.com/api/v1`, OpenAI-compatible): a case in both
`llmService` and `llmCallService`, queue concurrency 50, the model list in
`/api/llm/models`, and it shares Featherless' extended sampling parameters
(top-k, min-p, repetition penalty). **Its key is read via
`$env/dynamic/private`**, not `static` like the other two — a static import
fails the build when the variable is missing from `.env`, and NanoGPT is
optional. Reasoning stays OpenRouter-only.

### Character profile (library → click a character)

Ported from Tenants. `CharacterProfile.svelte` with Overview / Messages /
Edit Image tabs, built on shared field components in
`src/lib/components/character-profile/`: `EditableTextField` (edit, copy,
rewrite, generate, reset, token count), `GreetingsList`, `TagTextField`,
`CopyButton`.

- **Reset to original:** `characters.originalCardData` is the card as
  imported — written once by the upload endpoint, never by the update endpoint
  (it whitelists fields). Each field shows Reset when it differs. Characters
  imported before the column existed were backfilled from their card at that
  time.
- **Generate personality** from the description (`POST
  /api/characters/[id]/personality`, `contentLlmService.generatePersonality`,
  `data/prompts/content_personality_generate.txt`, Content LLM). Returned into
  the editor for review; saving is the normal field save.
- **No Scenario field** in the Overview: encounters replace the card's scenario
  with the place and time, so it's only used by the library chat.
- **The description is saved to `characters.description`**, not into the card
  JSON, so prompts read `character.description || card.description`
  (`llm.ts`, `sceneService`).
- Escape closes the profile (listened on the window — focus stays on the
  library card that opened it); Enter/Space opens a library card.
- Not ported: Tenants' Activities tab (house phases); `overviewState.svelte.ts`
  (unused in Tenants).

### Database

**`PRAGMA foreign_keys = ON`** is set in `db/index.ts`. SQLite disables
enforcement per connection by default — without it every `onDelete: 'cascade'`
is silently ignored. The template didn't set it. Don't remove it.

New columns on existing tables: `drizzle-kit push` may warn about data loss for
NOT NULL columns. Add them with `ALTER TABLE … ADD COLUMN … NOT NULL DEFAULT …`
first, as in Tenants. Run `push` without `--force` so it asks before anything
destructive — `local.db` holds the user's imported characters.

### Testing in the browser

Auth is just a `userId` cookie, so a Playwright check can log in via
`POST /api/auth/login` and set the cookie rather than driving the form. **The top
nav has a logout `type=submit` button** — select form buttons by role/name, not
`button[type=submit]`, or the test logs itself out. Delete test users afterwards
(their games cascade).

**A brand-new route folder can 404 until the dev server restarts** — Vite's
watcher sometimes misses directories created mid-session. If a new endpoint
404s while the file exists, restart `npm run dev` before debugging the code.

## V1 Scope (draft)

1. **City map** — location cards (apartment, workplace, café, park, …). Click to
   travel; travel costs time.
2. **Hour clock** — day, weekday, hour shown everywhere; actions advance it.
3. **Apartment** — home base. Sleep (to morning), wait.
4. **Work** — go to the workplace during its hours, work a shift, time passes,
   money goes up. No minigame.
5. **Characters** — imported cards are placed at locations by time of day.
   Clicking someone where you are opens a chat; the chat advances the clock.
6. **Scene backgrounds** — optional, later in v1.

Order and details get settled step by step, not all up front.

## Sibling Projects

All in `D:\Stuff\Coding\AI\`. Same stack, so components and services port over
with little change. **Read the real code before porting** — these notes are a
map, not a spec.

### AI-Chat-Template — the base

`D:\Stuff\Coding\AI\AI-Chat-Template`

Plain character chat app: character cards (v1/v2, PNG metadata), chat with
swipes, branching, lorebooks, personas, prompt presets, LLM settings, SD image
generation. No game layer.

- Four LLM configs: Chat, Decision, Content, Image
  (`src/lib/server/services/*SettingsService.ts`)
- `src/lib/server/llm.ts` — prompt building, `{{char}}`/`{{user}}`/… templates
- `services/sdService.ts`, `imageTagGenerationService.ts` — SD + Danbooru tags
- `services/queueService.ts`, `llmService.ts` (retry), `llmLogService.ts`
- Cookie auth (`src/lib/server/auth.ts`)

**Gotcha when copying it:** prompts live in `data/prompts/*.txt`, and `data/` is
gitignored in the template (it also holds user images and tag files). A copy
from git won't have the prompts. Copy `data/prompts/` by hand, and in this repo
ignore only the user-data parts of `data/` so the prompts are tracked.

### Tenants — most mature; source of game-layer patterns

`D:\Stuff\Coding\AI\Tenants`

Landlord sim built on the template (via DynamicTavern). Its `CLAUDE.md` is
long and worth reading before porting anything. Useful patterns:

| Pattern | Where | Use here |
|---|---|---|
| Click-a-place navigation | `src/routes/house/+page.svelte` (room cards → `enter()` → `goto('/scene/[id]')`) | City map → locations |
| Scene per place + time | `houseSceneService.resolveScene()`, `scenes` join table | Conversations at a location; keyed on conversation id, never character id |
| Context in `conversations.scenario` | `buildHouseContext` | Location, hour, who's present rebuilt into `{{scenario}}` every message |
| Placement by time of day | `occupancyService`, `PHASE_PLACEMENT_WEIGHTS` in `$lib/house/phases.ts` | Where characters are each hour/phase |
| Weekday from day counter | `$lib/house/phases.ts` | Same |
| Scene memory | `summariseScene()`, `recallFor()`, recall budget in tokens | Characters remember earlier chats |
| Money balance | `houses` table, `DEFAULT_STARTING_BALANCE` | Player money |
| Activity pools | `$lib/house/activities.ts`, `characters.activityPools` | What characters are doing where |
| Multi-character scenes, narrator | `sceneService.ts`, message roles | Several characters at one location |
| `PRAGMA foreign_keys = ON` | `db/index.ts` | Keep it, or cascades silently do nothing |
| Theme notes, contrast checks | `src/app.css`, CLAUDE.md Styling | Process, not colours |

Not wanted: leases, applicants, satisfaction, threads, upgrades, the 4-phase
clock.

### DynamicTavern — earlier attempt at this idea

`D:\Stuff\Coding\AI\DynamicTavern`

Template + a sandbox mode where a Game Master LLM generates locations and moves
characters (`sandboxService.ts`, `gameMasterService.ts`, `sandboxNarration.ts`,
`SandboxImageSidebar.svelte`). Tenants superseded its approach; look here for
ideas (LLM-generated locations, GM-driven scene images), not as a base.

### Housemates — NanoGPT image generation

`D:\Stuff\Coding\AI\Housemates`

Top-down Phaser rebuild of Tenants. The game engine doesn't fit a click-based
UI, but its art pipeline does:

- `scripts/gen_furniture.py` — NanoGPT image API
  (`https://nano-gpt.com/api/v1/images/generations`, default model
  `nano-banana-2`, key `NANOGPT_API_KEY` in `.env`)
- Approach: **one asset per request**, the **same style suffix** on every prompt,
  **reference images** for consistency, and a `manifest.jsonl` logging model,
  prompt, refs, seed and cost so any image can be traced and regenerated
- `src/lib/server/llm/client.ts` — NanoGPT also used as an LLM provider there

## Commands

First run: `npm install`, `npx drizzle-kit push` (creates `local.db`), copy
`.env.example` to `.env`, `npm run dev`.

```bash
npm run dev           # Start dev server
npm run build         # Production build
npm run check         # Type check with svelte-check
npm run lint          # Run ESLint
npm run db:push       # Push schema changes to SQLite
npm run db:studio     # Open Drizzle Studio
```

## Environment Variables

```
OPENROUTER_API_KEY=sk-or-v1-...
FEATHERLESS_API_KEY=...             # optional
SD_SERVER_URL=http://127.0.0.1:7860 # Stable Diffusion (chat images)
NANOGPT_API_KEY=...                 # optional: NanoGPT LLM provider; location art scripts
```

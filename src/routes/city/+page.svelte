<script lang="ts">
	import type { PageData } from './$types';
	import { goto, invalidateAll } from '$app/navigation';
	import MainLayout from '$lib/components/MainLayout.svelte';
	import SleepModal from '$lib/components/game/SleepModal.svelte';
	import CallOverModal from '$lib/components/game/CallOverModal.svelte';
	import TravelModal from '$lib/components/game/TravelModal.svelte';
	import NeedMeter from '$lib/components/game/NeedMeter.svelte';
	import TimePassing, { type TimeSnapshot } from '$lib/components/game/TimePassing.svelte';
	import HousingPanel from '$lib/components/game/HousingPanel.svelte';
	import LifeFeed from '$lib/components/game/LifeFeed.svelte';
	import { setCityActions } from '$lib/components/game/cityContext';
	import { getHome, sleepPlaceId } from '$lib/game/homes';

	// ── careers imports ──
	import CareerPanel from '$lib/components/game/CareerPanel.svelte';
	import { jobFor } from '$lib/game/jobs';
	// (end careers imports)

	// ── skills imports ──
	import TrainingPanel from '$lib/components/game/TrainingPanel.svelte';
	import SkillsPanel from '$lib/components/game/SkillsPanel.svelte';
	// (end skills imports)

	// ── people imports ──
	import PeoplePanel from '$lib/components/game/PeoplePanel.svelte';
	import FavoursPanel from '$lib/components/game/FavoursPanel.svelte';
	// (end people imports)

	// ── city life imports ──
	import CityLifePanel from '$lib/components/game/CityLifePanel.svelte';
	import WhatsOnPanel from '$lib/components/game/WhatsOnPanel.svelte';
	import { travelMinutes } from '$lib/game/transport';
	import { addMinutes } from '$lib/game/clock';
	// (end city life imports)

	// ── money imports ──
	import MoneyPanel from '$lib/components/game/MoneyPanel.svelte';
	import PortfolioCard from '$lib/components/game/PortfolioCard.svelte';
	// (end money imports)

	// ── business imports ──
	import BusinessPanel from '$lib/components/game/BusinessPanel.svelte';
	import BusinessCard from '$lib/components/game/BusinessCard.svelte';
	// (end business imports)

	// ── underworld imports ──
	import UnderworldPanel from '$lib/components/game/UnderworldPanel.svelte';
	import UnderworldCard from '$lib/components/game/UnderworldCard.svelte';
	// (end underworld imports)

	// ── apps imports ──
	import PhoneAppsCard from '$lib/components/game/PhoneAppsCard.svelte';
	// (end apps imports)

	// ── goals imports ──
	import GoalsPanel from '$lib/components/game/GoalsPanel.svelte';
	import HomeLifePanel from '$lib/components/game/HomeLifePanel.svelte';
	// (end goals imports)


	import { PHASE_TEXT } from '$lib/components/game/tones';
	import {
		addHours,
		durationLabel,
		hourLabel,
		timeLabel,
		weekdayLabel,
		isWeekend,
		WAIT_HOURS,
		MINUTES_PER_DAY,
		MINUTES_PER_HOUR,
		phaseAt
	} from '$lib/game/clock';
	import {
		TRAVEL_HOURS,
		destinations,
		getLocation,
		isOpenAt,
		placeAt,
		sceneImage
	} from '$lib/game/city';
	import {
		APPLY_HOURS,
		getJob,
		jobsAt,
		isDuringShift,
		minutesLeftInShift,
		payFor,
		nextShift,
		shiftLabel,
		workdaysLabel
	} from '$lib/game/jobs';
	import { formatMoney } from '$lib/game/money';
	import { meetupLabel } from '$lib/game/meetups';
	import { MEAL_MINUTES, mealsAt } from '$lib/game/meals';
	import { STARVING_AT, fatigueLevel, hungerLevel } from '$lib/game/needs';

	let { data }: { data: PageData } = $props();

	let game = $derived(data.game);
	let here = $derived(getLocation(game.locationId));
	// Someone's own place, while a meetup's planned there: only then can you go
	let invitedTo = $derived(
		data.meetups.map((plan) => getLocation(plan.meetup.locationId)).filter((l) => l.ownerCharacterId !== undefined)
	);
	// Homes you don't live in are listings, not places to go
	let elsewhere = $derived(destinations(here.id, game.homeId, invitedTo));

	let encounter = $derived(data.encounter);
	// No name until you've engaged them once in this life (anonymous strangers)
	let encounterName = $derived(encounter?.name ?? 'Someone');
	let memories = $derived(data.memories);
	// What the card says: once you're talking it's simply who's with you (after
	// going somewhere together, "here to meet you" no longer fits); before that,
	// how they came to be here.
	let encounterCard = $derived.by(() => {
		if (game.encounterConversationId !== null) {
			return { label: 'With you', title: `${encounterName} is with you.` };
		}
		switch (encounter?.approach) {
			case 'stayed':
				return { label: 'Stayed the night', title: `${encounterName} is still here.` };
			case 'called':
				return { label: 'You asked them over', title: `${encounterName} is here to meet you.` };
			case 'planned':
				// At their own place: you're the one arriving
				return here.ownerCharacterId !== undefined
					? { label: 'Your visit', title: `${encounterName} is at the door.` }
					: { label: 'Your meetup', title: `${encounterName} is here to meet you.` };
			case 'character':
				return { label: 'Someone comes over', title: `${encounterName} comes over to you.` };
			default:
				return { label: 'You run into someone', title: `${encounterName} is here.` };
		}
	});

	// Summaries are paragraphs, so they stay folded until asked for; clicking a
	// row opens that one (as in Tenants' Remembered panel).
	let openMemoryId = $state<string | null>(null);

	let myJob = $derived(jobFor(game));
	let jobsHere = $derived(jobsAt(here.id, game));
	let openNow = $derived(isOpenAt(here, game.hour));
	let onShift = $derived(
		!!myJob && myJob.locationId === here.id && isDuringShift(myJob, game.day, game.hour)
	);
	let upcomingShift = $derived(myJob ? nextShift(myJob, game.day, game.hour) : null);

	let myHome = $derived(getHome(game.homeId));
	let atHome = $derived(!!myHome && here.id === myHome.id);
	// Where you sleep: home, or the park bench once you've been evicted
	let sleepHere = $derived(here.id === sleepPlaceId(game.homeId));

	let mealsHere = $derived(mealsAt(here.id));
	let hunger = $derived(hungerLevel(game.hunger));
	let fatigue = $derived(fatigueLevel(game.fatigue));
	let tooHungryToWork = $derived(game.hunger >= STARVING_AT);
	let phase = $derived(phaseAt(game.hour));
	let hereScene = $derived(sceneImage(here, game.hour));
	let sleepOpen = $state(false);
	let callOverOpen = $state(false);
	let travelOpen = $state(false);
	let sleepTogetherOpen = $state(false);
	// Someone over at your place: the scene with them is live here
	let haveSomeoneOver = $derived(atHome && !!encounter && game.encounterConversationId !== null);

	function whenLabel(at: { day: number; hour: number }): string {
		if (at.day === game.day && at.hour === game.hour) return 'now';
		const dayPart = at.day === game.day ? 'today' : at.day === game.day + 1 ? 'tomorrow' : weekdayLabel(at.day);
		return `${dayPart} at ${hourLabel(at.hour)}`;
	}

	// Travel is judged on arrival: somewhere open now may be shut by the time
	// you get there, and the server refuses that trip.
	// (arrivalHour is someone called over, who takes TRAVEL_HOURS; your own trip
	// takes travelMinutes: your wheels, or transit, slower in a strike)
	let arrivalHour = $derived(addHours(game.day, game.hour, TRAVEL_HOURS).hour);
	let tripMinutes = $derived(travelMinutes(game));
	let tripArrivalHour = $derived(addMinutes(game.day, game.hour, game.minute, tripMinutes).hour);
	let openOnArrival = $derived(elsewhere.filter((l) => isOpenAt(l, tripArrivalHour)).length);

	// One action at a time — both move the clock.
	let busy = $state<string | null>(null);
	let error = $state<string | null>(null);
	// What the last action produced, e.g. a shift's pay.
	let notice = $state<string | null>(null);
	// What the last clock-moving action did to the clock and needs.
	let changes = $state<string | null>(null);

	async function act(key: string, url: string, body?: object) {
		if (busy) return null;
		busy = key;
		error = null;
		notice = null;
		changes = null;

		try {
			const response = await fetch(url, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: body ? JSON.stringify(body) : undefined
			});
			if (!response.ok) {
				const result = await response.json().catch(() => ({}));
				error = result.error ?? 'Something went wrong';
				return null;
			}
			const result = await response.json();
			await invalidateAll();
			return result;
		} catch {
			error = 'Network error. Please try again.';
			return null;
		} finally {
			busy = null;
		}
	}

	// Actions that move the clock cover the page with the time-passing screen:
	// it shows the clock before, then runs it to where the server says it ended.
	let passing = $state<{
		label: string;
		place: string;
		from: TimeSnapshot;
		to: TimeSnapshot | null;
		fromScene: string | null;
		toScene: string | null;
	} | null>(null);
	let finishPassing: (() => void) | null = null;

	function snapshot(g: TimeSnapshot): TimeSnapshot {
		return { day: g.day, hour: g.hour, minute: g.minute, hunger: g.hunger, fatigue: g.fatigue };
	}

	const absoluteMinutes = (t: TimeSnapshot) =>
		(t.day - 1) * MINUTES_PER_DAY + t.hour * MINUTES_PER_HOUR + t.minute;

	/**
	 * "1 hour passed · Hunger 31 → 39 · Fatigue 12 → 18". The level words only
	 * change at thresholds, so this shows what each action actually cost.
	 * `withTime` is off where the notice already says how long it took.
	 */
	function changeSummary(from: TimeSnapshot, to: TimeSnapshot, withTime: boolean): string {
		const parts: string[] = [];
		if (withTime) parts.push(`${durationLabel(absoluteMinutes(to) - absoluteMinutes(from))} passed`);
		for (const [label, before, after] of [
			['Hunger', from.hunger, to.hunger],
			['Fatigue', from.fatigue, to.fatigue]
		] as const) {
			if (Math.round(before) !== Math.round(after)) parts.push(`${label} ${Math.round(before)} → ${Math.round(after)}`);
		}
		return parts.join(' · ');
	}

	async function passTime(
		key: string,
		label: string,
		place: string,
		url: string,
		options: { body?: object; withTime?: boolean } = {}
	) {
		if (busy) return null;
		const from = snapshot(game);
		const fromScene = hereScene;
		passing = { label, place, from, to: null, fromScene, toScene: null };
		const result = await act(key, url, options.body);
		if (!result?.game) {
			passing = null;
			return null;
		}
		// Hold other actions until the clock has finished running.
		busy = key;
		const to = snapshot(result.game);
		// Where you ended up: the destination, or home if you passed out.
		const toScene = sceneImage(getLocation(result.game.locationId), result.game.hour);
		passing = { label, place, from, to, fromScene, toScene };
		await new Promise<void>((resolve) => (finishPassing = resolve));
		finishPassing = null;
		passing = null;
		busy = null;
		changes = changeSummary(from, to, options.withTime ?? true);
		return result;
	}

	// Any action that moves the clock can end with you passing out from exhaustion.
	function passedOutNotice(result: { passedOut?: number | null } | null): string | null {
		if (!result?.passedOut) return null;
		return `You passed out from exhaustion and woke up ${getHome(game.homeId) ? 'at home' : 'on a park bench'} ${durationLabel(result.passedOut)} later.`;
	}

	// Panels in Do here (HousingPanel, …) run their actions through these
	setCityActions({
		act,
		passTime,
		busy: () => busy,
		setNotice: (text) => (notice = text),
		passedOutNotice
	});

	async function travel(locationId: string) {
		const place = getLocation(locationId).name;
		const result = await passTime(`travel:${locationId}`, `Heading to ${place}…`, `From ${here.name}`, `/api/games/${game.id}/travel`, {
			body: { locationId }
		});
		notice = passedOutNotice(result);
	}

	async function wait() {
		const result = await passTime('wait', 'Waiting…', here.name, `/api/games/${game.id}/wait`);
		notice = passedOutNotice(result);
	}

	// Someone in your phone comes to meet you here: you wait while they get here
	async function callOver(characterId: number, name: string) {
		const result = await passTime(`call:${characterId}`, `Waiting for ${name}…`, here.name, `/api/games/${game.id}/call-over`, {
			body: { characterId }
		});
		notice = passedOutNotice(result);
	}

	async function eat(mealId: string, name: string) {
		const result = await passTime(`eat:${mealId}`, `Eating: ${name.toLowerCase()}…`, here.name, `/api/games/${game.id}/eat`, {
			body: { mealId }
		});
		if (result) notice = passedOutNotice(result) ?? `You ate: ${name.toLowerCase()}.`;
	}

	async function apply(jobId: string) {
		const title = getJob(jobId)?.title ?? 'the job';
		const result = await passTime(`apply:${jobId}`, `Asking about the ${title} job…`, here.name, `/api/games/${game.id}/job/apply`, {
			body: { jobId }
		});
		if (result) notice = [`You're hired as a ${title}.`, passedOutNotice(result)].filter(Boolean).join(' ');
	}

	async function quit() {
		if (!myJob || !confirm(`Quit your job as a ${myJob.title}?`)) return;
		const title = myJob.title;
		const result = await act('quit', `/api/games/${game.id}/job/quit`);
		if (result) notice = `You quit your job as a ${title}.`;
	}

	async function sleep(wakeHour: number) {
		sleepOpen = false;
		const result = await passTime('sleep', 'Sleeping…', here.name, `/api/games/${game.id}/sleep`, {
			body: { wakeHour },
			withTime: false
		});
		if (result) {
			notice = `You slept ${durationLabel(result.minutes)}. Good morning.`;
		}
	}

	// Sleep with whoever you have over: last night's scene ends, and they're
	// still here in the morning, a new encounter that starts with waking up
	async function sleepTogether(wakeHour: number) {
		sleepTogetherOpen = false;
		const name = encounterName;
		const result = await passTime('sleep-together', `Sleeping with ${name}…`, here.name, `/api/scenes/${game.encounterConversationId}/sleep`, {
			body: { wakeHour },
			withTime: false
		});
		if (result) {
			notice = `You slept ${durationLabel(result.minutes)}. ${name} is still here.`;
		}
	}

	// Talk to them. The narrator sets the scene before the page opens (and when
	// they came over, they open), so this waits on LLM calls: the loading screen
	// covers it until the scene page is up. Engaging again resumes the same
	// conversation.
	let entering = $state(false);
	let enteringLabel = $state('');

	async function engage() {
		if (busy || entering) return;
		enteringLabel = game.encounterConversationId
			? `Back to ${encounterName}…`
			: encounter?.approach === 'stayed'
				? `Waking up with ${encounterName}…`
				: encounter?.approach === 'called'
				? `${encounterName} arrives…`
				: encounter?.approach === 'planned'
				? here.ownerCharacterId !== undefined
					? `Knocking on ${encounterName}'s door…`
					: `Meeting ${encounterName}…`
				: encounter?.approach === 'character'
				? `${encounterName} comes over to you…`
				: `You go over to ${encounterName}…`;
		entering = true;
		const result = await act('engage', `/api/games/${game.id}/encounter/engage`);
		if (result) {
			// What failed on the way in (their opener, the intro) is said once by the
			// scene page; sessionStorage so it isn't in the URL and a reload drops it.
			if (result.problems?.length) {
				sessionStorage.setItem(`sceneProblems:${result.conversationId}`, JSON.stringify(result.problems));
			}
			await goto(`/scene/${result.conversationId}`);
		} else {
			entering = false;
		}
	}

	// "Pulled Into Conversation" (General settings): someone coming over takes
	// you straight into the chat. Tried once per encounter, so a failed engage
	// leaves the card (and its Engage button) rather than retrying in a loop.
	let pulledFor: string | null = null;
	$effect(() => {
		if (!data.pulledIntoChat || !encounter) return;
		const key = `${game.id}:${game.day}:${game.hour}:${game.minute}:${encounter.characterId}`;
		if (pulledFor === key || busy) return;
		pulledFor = key;
		engage();
	});

	function ignoreEncounter() {
		act('ignore', `/api/games/${game.id}/encounter/dismiss`);
	}

	async function work() {
		const result = await passTime('work', `Working as a ${myJob?.title ?? 'worker'}…`, here.name, `/api/games/${game.id}/work`, {
			withTime: false
		});
		if (result) {
			notice = [
				`You worked ${durationLabel(result.minutes)} and earned ${formatMoney(result.earned)}.`,
				result.careerNote,
				passedOutNotice(result)
			]
				.filter(Boolean)
				.join(' ');
		}
	}
</script>

<svelte:head>
	<title>{game.cityName} | Living Life</title>
</svelte:head>

<MainLayout user={data.user} currentPath="/city">
	<div class="h-full overflow-y-auto">
		<!-- The stage: the place itself, edge to edge, with the clock and needs
		     over it like a HUD. Where you are sits bottom-left, whoever you've run
		     into bottom-right. -->
		<section class="relative min-h-[52vh] flex flex-col justify-between bg-[var(--bg-secondary)] overflow-hidden">
			<!-- Keyed so a missing image (a location without art yet) only hides itself. -->
			{#key hereScene}
				{#if hereScene}
				<img
					src={hereScene}
					alt="{here.name}, {phase.label.toLowerCase()}"
					class="absolute inset-0 w-full h-full object-cover"
					onerror={(e) => ((e.currentTarget as HTMLImageElement).style.display = 'none')}
				/>
				{/if}
			{/key}
			<!-- Scrim so the place text over the art stays readable (the HUD carries its own) -->
			<div class="absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-[var(--bg-primary)] via-[var(--bg-primary)]/70 to-transparent"></div>

			<!-- HUD: where, then the state of the life. Its shading grows with it when
			     the stats wrap on a narrow screen. -->
			<div
				class="relative flex items-start gap-10 flex-wrap px-6 pt-5 pb-14 lg:px-8 bg-gradient-to-b from-[var(--bg-primary)]/90 via-[var(--bg-primary)]/60 to-transparent"
			>
				<div class="flex items-center gap-4 min-w-0">
					<a
						href="/"
						aria-label="Back to Home"
						class="p-3 bg-[var(--bg-tertiary)] text-[var(--text-primary)] border border-[var(--border-primary)] rounded-xl hover:bg-[var(--border-primary)] transition flex-shrink-0"
					>
						<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
						</svg>
					</a>
					<h1 class="text-3xl font-bold text-[var(--text-primary)] leading-tight break-words">
						{game.cityName}
					</h1>
				</div>

				<div class="flex items-start gap-8 flex-wrap">
					<div>
						<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">
							Day {game.day}
						</p>
						<p
							class="text-xl font-semibold {isWeekend(game.day)
								? 'text-[var(--accent-secondary)]'
								: 'text-[var(--text-primary)]'}"
						>
							{weekdayLabel(game.day)}
						</p>
					</div>
					<div>
						<p class="text-[0.7rem] uppercase tracking-wider {PHASE_TEXT[phase.id]}">{phase.label}</p>
						<p class="text-xl font-semibold tabular-nums {PHASE_TEXT[phase.id]}">
							{timeLabel(game.hour, game.minute)}
						</p>
					</div>
					<div>
						<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">Job</p>
						<p class="text-xl font-semibold {myJob ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'}">
							{myJob?.title ?? 'Unemployed'}
						</p>
						{#if myJob && upcomingShift}
							<p class="text-xs text-[var(--text-secondary)] mt-0.5">
								{#if onShift}
									On shift now
								{:else}
									Next shift {whenLabel(upcomingShift)}
								{/if}
							</p>
						{/if}
					</div>
					<div>
						<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">Home</p>
						<p class="text-xl font-semibold {myHome ? 'text-[var(--text-primary)]' : 'text-[var(--error)]'}">
							{myHome?.name ?? 'Homeless'}
						</p>
						{#if myHome}
							<p class="text-xs text-[var(--text-secondary)] mt-0.5 tabular-nums">
								Rent {formatMoney(myHome.weeklyRent)} {game.rentDueDay === game.day ? 'today' : weekdayLabel(game.rentDueDay)}
							</p>
						{/if}
					</div>
					<div>
						<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">Money</p>
						<p class="text-xl font-semibold text-[var(--text-primary)] tabular-nums">
							{formatMoney(game.money)}
						</p>
					</div>
					<NeedMeter label="Hunger" value={game.hunger} level={hunger} />
					<NeedMeter label="Fatigue" value={game.fatigue} level={fatigue} />
				</div>
			</div>

			<div class="relative flex items-end justify-between gap-6 flex-wrap px-6 pb-6 pt-10 lg:px-8">
				<!-- Where you are -->
				<div class="min-w-0 flex-1 max-w-3xl">
					<h2 class="text-3xl font-semibold text-[var(--text-primary)]">{here.name}</h2>
					<p class="text-[var(--text-primary)] leading-relaxed mt-2">{placeAt(here, game.hour)}</p>
					<p class="text-sm text-[var(--text-secondary)] leading-relaxed mt-1">{here.description}</p>
				</div>

				<!-- Someone you've run into. Optional: it's shown, never forced (unless
				     Pulled Into Conversation is on and they came over), and ignoring it
				     costs no time. -->
				{#if encounter}
					<div
						class="w-72 flex-shrink-0 p-4 rounded-2xl border border-[var(--accent-primary)] bg-[var(--bg-primary)]/80 backdrop-blur"
					>
						{#if encounter.image}
							<img
								src={encounter.image}
								alt={encounter.name ?? 'A stranger'}
								class="w-full h-52 rounded-lg object-cover object-top"
							/>
						{:else}
							<div
								class="w-full h-52 rounded-lg bg-[var(--bg-tertiary)] flex items-center justify-center text-4xl text-[var(--text-muted)]"
							>
								{encounter.name ? encounter.name.charAt(0) : '?'}
							</div>
						{/if}
						<p class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mt-3">
							{encounterCard.label}
						</p>
						<p class="text-lg font-semibold text-[var(--text-primary)] mt-1">
							{encounterCard.title}
						</p>
						<div class="flex items-center gap-2 mt-3">
							<button
								onclick={engage}
								disabled={busy !== null}
								class="flex-1 px-4 py-2 bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] rounded-xl font-medium hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition whitespace-nowrap inline-flex items-center justify-center gap-2"
							>
								{#if busy === 'engage'}
									<div class="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin"></div>
								{/if}
								{game.encounterConversationId ? 'Continue talking' : 'Engage'}
							</button>
							<button
								onclick={ignoreEncounter}
								disabled={busy !== null}
								class="px-4 py-2 bg-[var(--bg-tertiary)] text-[var(--text-primary)] border border-[var(--border-primary)] rounded-xl font-medium hover:bg-[var(--border-primary)] disabled:opacity-50 transition"
							>
								{busy === 'ignore' ? '…' : 'Ignore'}
							</button>
						</div>
					</div>
				{/if}
			</div>
		</section>

		<div class="px-6 py-6 lg:px-8">
			{#if notice || changes}
				<div
					class="mb-6 p-4 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/10 text-[var(--text-primary)] text-sm"
				>
					{#if notice}<p>{notice}</p>{/if}
					{#if changes}
						<p class="tabular-nums {notice ? 'mt-1 text-[var(--text-secondary)]' : ''}">{changes}</p>
					{/if}
				</div>
			{/if}

			{#if error}
				<div
					class="mb-6 p-4 rounded-xl border border-[var(--error)]/40 bg-[var(--error)]/10 text-[var(--error)] text-sm"
				>
					{error}
				</div>
			{/if}

			<!-- What you can do here (going somewhere included), what's remembered -->
			<div class="grid gap-7 lg:grid-cols-2 items-start">
				<section>
					<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-4">Do here</h2>
					<div class="space-y-3">
						<!-- The rest of the city: a picker, since the city keeps growing -->
						<div
							class="flex items-center justify-between gap-4 p-4 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)]"
						>
							<div class="min-w-0">
								<p class="font-semibold text-[var(--text-primary)]">Go somewhere</p>
								<p class="text-xs text-[var(--text-muted)] mt-1">
									{durationLabel(tripMinutes)} to get anywhere · {openOnArrival} of {elsewhere.length}
									open when you'd arrive
								</p>
							</div>
							<button
								onclick={() => (travelOpen = true)}
								disabled={busy !== null}
								class="px-5 py-2 bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] rounded-xl font-medium hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition whitespace-nowrap"
							>
								{busy?.startsWith('travel:') ? 'Going…' : 'Go…'}
							</button>
						</div>

						<div
							class="flex items-center justify-between gap-4 p-4 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)]"
						>
							<div class="min-w-0">
								<p class="font-semibold text-[var(--text-primary)]">Wait</p>
								<p class="text-xs text-[var(--text-muted)] mt-1">
									{WAIT_HOURS} {WAIT_HOURS === 1 ? 'hour' : 'hours'}
								</p>
							</div>
							<button
								onclick={wait}
								disabled={busy !== null}
								class="px-5 py-2 bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] rounded-xl font-medium hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition whitespace-nowrap"
							>
								{busy === 'wait' ? 'Waiting…' : 'Wait'}
							</button>
						</div>

						<!-- Meeting someone you know: only out in the city, like every encounter -->
						{#if here.isPublic}
							<div
								class="flex items-center justify-between gap-4 p-4 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)]"
							>
								<div class="min-w-0">
									<p class="font-semibold text-[var(--text-primary)]">Call someone over</p>
									<p class="text-xs text-[var(--text-muted)] mt-1">
										{TRAVEL_HOURS} {TRAVEL_HOURS === 1 ? 'hour' : 'hours'} for them to get here
									</p>
								</div>
								{#if data.contacts.length === 0}
									<span class="text-xs text-[var(--text-muted)]">Nobody in your phone yet</span>
								{:else if !isOpenAt(here, arrivalHour)}
									<span class="text-xs text-[var(--text-muted)]">Closed before they'd get here</span>
								{:else}
									<button
										onclick={() => (callOverOpen = true)}
										disabled={busy !== null}
										class="px-5 py-2 bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] rounded-xl font-medium hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition whitespace-nowrap"
									>
										Call…
									</button>
								{/if}
							</div>
						{/if}

						<HousingPanel {game} />

						<!-- ── careers ── -->
						<CareerPanel {game} />
						<!-- (end careers) -->

						<!-- ── skills ── -->
						<TrainingPanel {game} enrollments={data.enrollments} />
						<!-- (end skills) -->

						<!-- ── people ── -->
						<!-- (end people) -->

						<!-- ── city life ── -->
						<CityLifePanel {game} />
						<!-- (end city life) -->

						<!-- ── money ── -->
						<MoneyPanel {game} pendingTickets={data.lottery.pending.length} />
						<!-- (end money) -->

						<!-- ── business ── -->
						<BusinessPanel {game} business={data.business} />
						<!-- (end business) -->

						<!-- ── underworld ── -->
						<UnderworldPanel {game} view={data.underworld} />
						<!-- (end underworld) -->

						<!-- ── apps ── -->
						<!-- (end apps) -->

						<!-- ── goals ── -->
						<HomeLifePanel {game} homeLife={data.homeLife} />
						<!-- (end goals) -->



						{#if sleepHere}
							<div
								class="flex items-center justify-between gap-4 p-4 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)]"
							>
								<div class="min-w-0">
									<p class="font-semibold text-[var(--text-primary)]">{myHome ? 'Sleep' : 'Sleep on a bench'}</p>
									<p class="text-xs text-[var(--text-muted)] mt-1">
										{myHome ? 'Until an hour you choose' : "Until an hour you choose. You won't rest well."}
									</p>
								</div>
								<button
									onclick={() => (sleepOpen = true)}
									disabled={busy !== null}
									class="px-5 py-2 bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] rounded-xl font-medium hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition whitespace-nowrap"
								>
									Sleep…
								</button>
							</div>
							{#if haveSomeoneOver}
								<div
									class="flex items-center justify-between gap-4 p-4 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)]"
								>
									<div class="min-w-0">
										<p class="font-semibold text-[var(--text-primary)]">Sleep with {encounterName}</p>
										<p class="text-xs text-[var(--text-muted)] mt-1">They'll still be here in the morning</p>
									</div>
									<button
										onclick={() => (sleepTogetherOpen = true)}
										disabled={busy !== null}
										class="px-5 py-2 bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] rounded-xl font-medium hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition whitespace-nowrap"
									>
										Sleep…
									</button>
								</div>
							{/if}
						{/if}

						<!-- Food: only out in the city, never at home, so hunger sends you out -->
						{#if mealsHere.length > 0}
							<h3 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] pt-3">Eat</h3>
							{#each mealsHere as meal (meal.id)}
								<div
									class="flex items-center justify-between gap-4 p-4 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)]"
								>
									<div class="min-w-0">
										<p class="font-semibold text-[var(--text-primary)]">{meal.name}</p>
										<p class="text-xs text-[var(--text-muted)] mt-1 tabular-nums">
											{formatMoney(meal.price)} · {durationLabel(MEAL_MINUTES)}
										</p>
									</div>
									{#if !openNow}
										<span class="text-xs text-[var(--text-muted)]">Closed</span>
									{:else if game.money < meal.price}
										<span class="text-xs text-[var(--text-muted)]">You can't afford it</span>
									{:else}
										<button
											onclick={() => eat(meal.id, meal.name)}
											disabled={busy !== null}
											class="px-5 py-2 bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] rounded-xl font-medium hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition whitespace-nowrap"
										>
											{busy === `eat:${meal.id}` ? 'Eating…' : 'Eat'}
										</button>
									{/if}
								</div>
							{/each}
						{/if}

						{#if jobsHere.length > 0}
							<h3 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] pt-3">Work</h3>
							{#each jobsHere as job (job.id)}
								{@const mine = myJob?.id === job.id}
								<div
									class="p-4 rounded-xl border bg-[var(--bg-secondary)] {mine
										? 'border-[var(--accent-primary)]'
										: 'border-[var(--border-primary)]'}"
								>
									<div class="flex items-start justify-between gap-4 flex-wrap">
										<div class="min-w-0">
											<p class="font-semibold text-[var(--text-primary)]">
												{job.title}
												{#if mine}
													<span class="ml-2 text-xs font-medium text-[var(--text-muted)] uppercase tracking-wider">Your job</span>
												{/if}
											</p>
											<p class="text-sm text-[var(--text-secondary)] mt-1">{job.description}</p>
											<p class="text-xs text-[var(--text-muted)] mt-2 tabular-nums">
												${job.hourlyPay}/hour · {workdaysLabel(job)} · {shiftLabel(job)}
											</p>
										</div>

										<div class="flex items-center gap-2 flex-shrink-0">
											{#if mine}
												<button
													onclick={work}
													disabled={busy !== null || !onShift || tooHungryToWork}
													class="px-5 py-2 bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] rounded-xl font-medium hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition whitespace-nowrap tabular-nums"
												>
													{#if onShift && tooHungryToWork}
														Too hungry to work
													{:else if onShift}
														{busy === 'work' ? 'Working…' : `Work until ${hourLabel(job.shift.end)} · +${formatMoney(payFor(job, minutesLeftInShift(job, game.hour, game.minute)))}`}
													{:else}
														Not on shift
													{/if}
												</button>
												<button
													onclick={quit}
													disabled={busy !== null}
													class="px-4 py-2 text-sm text-[var(--text-muted)] border border-transparent rounded-xl hover:border-[var(--error)] hover:text-[var(--error)] disabled:opacity-50 transition"
												>
													Quit
												</button>
											{:else if myJob}
												<span class="text-xs text-[var(--text-muted)]">You already have a job</span>
											{:else if !openNow}
												<span class="text-xs text-[var(--text-muted)]">Closed — nobody to ask</span>
											{:else}
												<button
													onclick={() => apply(job.id)}
													disabled={busy !== null}
													class="px-5 py-2 bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] rounded-xl font-medium hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition whitespace-nowrap"
												>
													{busy === `apply:${job.id}` ? 'Asking…' : `Apply · ${APPLY_HOURS} ${APPLY_HOURS === 1 ? 'hour' : 'hours'}`}
												</button>
											{/if}
										</div>
									</div>
								</div>
							{/each}
						{/if}
					</div>
				</section>

				<div class="space-y-7">
				<!-- What's happened in your life lately: rent, moves, level-ups, … -->
				<LifeFeed events={data.lately} day={game.day} />

				<!-- ── careers (side) ── -->
				<!-- (end careers side) -->

				<!-- ── skills (side) ── -->
				<SkillsPanel skills={game.skills} day={game.day} hour={game.hour} enrollments={data.enrollments} />
				<!-- (end skills side) -->

				<!-- ── people (side) ── -->
				<FavoursPanel {game} favours={data.favours} />
				<PeoplePanel view={data.peopleView} />
				<!-- (end people side) -->

				<!-- ── city life (side) ── -->
				<WhatsOnPanel {game} headline={data.headline} recaps={data.recaps} />
				<!-- (end city life side) -->

				<!-- ── money (side) ── -->
				<PortfolioCard portfolio={data.portfolio} tickets={data.lottery} day={game.day} />
				<!-- (end money side) -->

				<!-- ── business (side) ── -->
				<BusinessCard business={data.business} gameId={game.id} />
				<!-- (end business side) -->

				<!-- ── underworld (side) ── -->
				<UnderworldCard {game} view={data.underworld} />
				<!-- (end underworld side) -->

				<!-- ── apps (side) ── -->
				<PhoneAppsCard followers={game.followers} matches={data.phoneApps.matches} postsToday={data.phoneApps.postsToday} />
				<!-- (end apps side) -->

				<!-- ── goals (side) ── -->
				<GoalsPanel {game} goals={data.goals} />
				<!-- (end goals side) -->



				<!-- Meetups planned by text (the thread's Plan a meetup), soonest first -->
				{#if data.meetups.length > 0}
					<section>
						<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-4">Meetups</h2>
						<div class="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] overflow-hidden">
							{#each data.meetups as plan (plan.characterId)}
								<a
									href="/phone/{plan.characterId}"
									class="block px-4 py-2.5 border-b border-[var(--border-primary)] last:border-b-0 hover:bg-[var(--bg-tertiary)] transition"
								>
									<p class="text-sm text-[var(--text-primary)] truncate">{plan.name}</p>
									<p class="text-xs text-[var(--text-muted)] mt-0.5 truncate tabular-nums">
										{meetupLabel(plan.meetup, game.day)}
									</p>
								</a>
							{/each}
						</div>
					</section>
				{/if}

				<!-- What the characters remember: the same summaries their prompts recall -->
				<section>
					<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-4">Remembered</h2>
					{#if memories.length > 0}
						<div class="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] overflow-hidden">
							{#each memories as memory (memory.key)}
								<div class="border-b border-[var(--border-primary)] last:border-b-0">
									<button
										type="button"
										onclick={() =>
											(openMemoryId = openMemoryId === memory.key ? null : memory.key)}
										aria-expanded={openMemoryId === memory.key}
										class="w-full text-left px-4 py-2.5 hover:bg-[var(--bg-tertiary)] transition"
									>
										<div class="flex items-start justify-between gap-2">
											<div class="min-w-0 flex-1">
												<p class="text-sm text-[var(--text-primary)] truncate">{memory.characterName}</p>
												<p class="text-xs text-[var(--text-muted)] mt-0.5 truncate">{memory.heading}</p>
											</div>
											<span
												class="text-[var(--text-muted)] text-xs flex-shrink-0 mt-0.5 transition-transform {openMemoryId ===
												memory.key
													? 'rotate-90'
													: ''}"
											>
												›
											</span>
										</div>
									</button>
									{#if openMemoryId === memory.key}
										<div class="px-4 pb-3">
											<p class="text-sm text-[var(--text-secondary)] leading-relaxed">{memory.summary}</p>
											<a
												href={memory.href}
												class="inline-block mt-2 text-xs text-[var(--text-muted)] hover:text-[var(--accent-primary)] transition"
											>
												Read the conversation →
											</a>
										</div>
									{/if}
								</div>
							{/each}
						</div>
					{:else}
						<p class="text-sm text-[var(--text-muted)]">
							Nothing yet. Conversations are remembered once they end.
						</p>
					{/if}
				</section>
				</div>
			</div>
		</div>
	</div>

	<SleepModal
		bind:show={sleepOpen}
		day={game.day}
		hour={game.hour}
		minute={game.minute}
		sleeping={busy === 'sleep'}
		onSleep={sleep}
	/>
	<SleepModal
		bind:show={sleepTogetherOpen}
		day={game.day}
		hour={game.hour}
		minute={game.minute}
		sleeping={busy === 'sleep-together'}
		title="Sleep with {encounterName}"
		onSleep={sleepTogether}
	/>

	<TravelModal
		bind:show={travelOpen}
		day={game.day}
		hour={game.hour}
		minute={game.minute}
		travelMinutes={tripMinutes}
		locationId={here.id}
		homeId={game.homeId}
		title="Go somewhere"
		invited={invitedTo}
		onGo={travel}
	/>
	<CallOverModal bind:show={callOverOpen} placeName={here.name} contacts={data.contacts} onCall={callOver} />

	{#if passing}
		<TimePassing
			label={passing.label}
			place={passing.place}
			from={passing.from}
			to={passing.to}
			fromScene={passing.fromScene}
			toScene={passing.toScene}
			onDone={() => finishPassing?.()}
		/>
	{/if}

	<!-- Loading screen while the scene is set: stays up until the scene page opens -->
	{#if entering}
		<div
			class="fixed inset-0 z-50 bg-[var(--bg-primary)] flex flex-col items-center justify-center gap-6 p-6 text-center"
			role="status"
			aria-live="polite"
		>
			{#if encounter?.image}
				<img
					src={encounter.image}
					alt={encounter.name ?? 'A stranger'}
					class="w-32 h-44 rounded-xl object-cover object-top border border-[var(--border-primary)]"
				/>
			{/if}
			<div class="w-8 h-8 border-2 border-[var(--text-primary)] border-t-transparent rounded-full animate-spin"></div>
			<div>
				<p class="text-2xl font-semibold text-[var(--text-primary)]">{enteringLabel}</p>
				<p class="text-sm text-[var(--text-muted)] mt-2">{here.name} · {timeLabel(game.hour, game.minute)}</p>
			</div>
		</div>
	{/if}
</MainLayout>

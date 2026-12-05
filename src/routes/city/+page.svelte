<script lang="ts">
	import type { PageData } from './$types';
	import { goto, invalidateAll } from '$app/navigation';
	import MainLayout from '$lib/components/MainLayout.svelte';
	import SleepModal from '$lib/components/game/SleepModal.svelte';
	import {
		addHours,
		durationLabel,
		hourLabel,
		timeLabel,
		weekdayLabel,
		isWeekend,
		WAIT_HOURS,
		phaseAt
	} from '$lib/game/clock';
	import {
		LOCATIONS,
		HOME_LOCATION_ID,
		TRAVEL_HOURS,
		getLocation,
		isOpenAt,
		hoursLabel,
		placeAt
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
	import { MEAL_MINUTES, mealsAt } from '$lib/game/meals';
	import { STARVING_AT, fatigueLevel, hungerLevel, type NeedLevel } from '$lib/game/needs';

	let { data }: { data: PageData } = $props();

	let game = $derived(data.game);
	let here = $derived(getLocation(game.locationId));
	let elsewhere = $derived(LOCATIONS.filter((l) => l.id !== here.id));

	let encounter = $derived(data.encounter);
	// No name until you've engaged them once in this life (anonymous strangers)
	let encounterName = $derived(encounter?.name ?? 'Someone');
	let memories = $derived(data.memories);

	// Summaries are paragraphs, so they stay folded until asked for; clicking a
	// row opens that one (as in Tenants' Remembered panel).
	let openMemoryId = $state<number | null>(null);

	let myJob = $derived(getJob(game.jobId));
	let jobsHere = $derived(jobsAt(here.id));
	let openNow = $derived(isOpenAt(here, game.hour));
	let onShift = $derived(
		!!myJob && myJob.locationId === here.id && isDuringShift(myJob, game.day, game.hour)
	);
	let upcomingShift = $derived(myJob ? nextShift(myJob, game.day, game.hour) : null);

	let atHome = $derived(here.id === HOME_LOCATION_ID);

	let mealsHere = $derived(mealsAt(here.id));
	let hunger = $derived(hungerLevel(game.hunger));
	let fatigue = $derived(fatigueLevel(game.fatigue));
	let tooHungryToWork = $derived(game.hunger >= STARVING_AT);

	// Status colours carry meaning: warning when a need is pressing, error once it stops you.
	function needClass(level: NeedLevel): string {
		if (level.critical) return 'text-[var(--error)]';
		if (level.pressing) return 'text-[var(--warning)]';
		return 'text-[var(--text-primary)]';
	}
	let sleepOpen = $state(false);

	function whenLabel(at: { day: number; hour: number }): string {
		if (at.day === game.day && at.hour === game.hour) return 'now';
		const dayPart = at.day === game.day ? 'today' : at.day === game.day + 1 ? 'tomorrow' : weekdayLabel(at.day);
		return `${dayPart} at ${hourLabel(at.hour)}`;
	}

	// Travel is judged on arrival: somewhere open now may be shut by the time
	// you get there, and the server refuses that trip.
	let arrivalHour = $derived(addHours(game.day, game.hour, TRAVEL_HOURS).hour);

	// One action at a time — both move the clock.
	let busy = $state<string | null>(null);
	let error = $state<string | null>(null);
	// What the last action produced, e.g. a shift's pay.
	let notice = $state<string | null>(null);

	async function act(key: string, url: string, body?: object) {
		if (busy) return null;
		busy = key;
		error = null;
		notice = null;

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

	// Any action that moves the clock can end with you passing out from exhaustion.
	function passedOutNotice(result: { passedOut?: number | null } | null): string | null {
		if (!result?.passedOut) return null;
		return `You passed out from exhaustion and woke up at home ${durationLabel(result.passedOut)} later.`;
	}

	async function travel(locationId: string) {
		const result = await act(`travel:${locationId}`, `/api/games/${game.id}/travel`, { locationId });
		notice = passedOutNotice(result);
	}

	async function wait() {
		const result = await act('wait', `/api/games/${game.id}/wait`);
		notice = passedOutNotice(result);
	}

	async function eat(mealId: string, name: string) {
		const result = await act(`eat:${mealId}`, `/api/games/${game.id}/eat`, { mealId });
		if (result) notice = passedOutNotice(result) ?? `You ate: ${name.toLowerCase()}.`;
	}

	async function apply(jobId: string) {
		const title = getJob(jobId)?.title ?? 'the job';
		const result = await act(`apply:${jobId}`, `/api/games/${game.id}/job/apply`, { jobId });
		if (result) notice = [`You're hired as a ${title}.`, passedOutNotice(result)].filter(Boolean).join(' ');
	}

	async function quit() {
		if (!myJob || !confirm(`Quit your job as a ${myJob.title}?`)) return;
		const title = myJob.title;
		const result = await act('quit', `/api/games/${game.id}/job/quit`);
		if (result) notice = `You quit your job as a ${title}.`;
	}

	async function sleep(wakeHour: number) {
		const result = await act('sleep', `/api/games/${game.id}/sleep`, { wakeHour });
		sleepOpen = false;
		if (result) {
			notice = `You slept ${durationLabel(result.minutes)}. Good morning.`;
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
			: encounter?.approach === 'character'
				? `${encounterName} comes over to you…`
				: `You go over to ${encounterName}…`;
		entering = true;
		const result = await act('engage', `/api/games/${game.id}/encounter/engage`);
		if (result) {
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
		const result = await act('work', `/api/games/${game.id}/work`);
		if (result) {
			notice = [
				`You worked ${durationLabel(result.minutes)} and earned ${formatMoney(result.earned)}.`,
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
		<div class="w-full px-6 py-6 lg:px-8 lg:py-7">
			<!-- Header: everything left, in reading order — where, the action that
			     moves the clock, then the state it produces. -->
			<div class="flex items-center gap-10 flex-wrap pb-5 border-b border-[var(--border-primary)]">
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

				<button
					onclick={wait}
					disabled={busy !== null}
					class="px-5 py-2.5 text-lg bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] rounded-xl font-medium hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition whitespace-nowrap inline-flex items-center gap-2"
				>
					{#if busy === 'wait'}
						<div class="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin"></div>
					{/if}
					Wait {WAIT_HOURS} {WAIT_HOURS === 1 ? 'hour' : 'hours'}
				</button>

				<div class="flex items-center gap-8">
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
						<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">{phaseAt(game.hour).label}</p>
						<p class="text-xl font-semibold text-[var(--text-primary)] tabular-nums">
							{timeLabel(game.hour, game.minute)}
						</p>
					</div>
					<div>
						<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">Job</p>
						<p class="text-xl font-semibold {myJob ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'}">
							{myJob?.title ?? 'Unemployed'}
						</p>
					</div>
					<div>
						<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">Money</p>
						<p class="text-xl font-semibold text-[var(--text-primary)] tabular-nums">
							{formatMoney(game.money)}
						</p>
					</div>
					<div title="Hunger {Math.round(game.hunger)}/100">
						<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">Hunger</p>
						<p class="text-xl font-semibold {needClass(hunger)}">{hunger.label}</p>
					</div>
					<div title="Fatigue {Math.round(game.fatigue)}/100">
						<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">Fatigue</p>
						<p class="text-xl font-semibold {needClass(fatigue)}">{fatigue.label}</p>
					</div>
				</div>
			</div>

			{#if myJob && upcomingShift}
				<p class="mt-4 text-sm text-[var(--text-muted)]">
					{myJob.title} at {getLocation(myJob.locationId).name} ·
					{#if onShift}
						<span class="text-[var(--text-primary)]">on shift now</span>
					{:else}
						next shift {whenLabel(upcomingShift)}
					{/if}
				</p>
			{/if}

			{#if notice}
				<div
					class="mt-6 p-4 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/10 text-[var(--text-primary)] text-sm"
				>
					{notice}
				</div>
			{/if}

			{#if error}
				<div
					class="mt-6 p-4 rounded-xl border border-[var(--error)]/40 bg-[var(--error)]/10 text-[var(--error)] text-sm"
				>
					{error}
				</div>
			{/if}

			<!-- Where you are on the left, what's remembered on the right (as in
			     Tenants' house page). The panel is fixed width so it holds its shape. -->
			<div class="mt-7 flex flex-col lg:flex-row gap-7 items-start">
				<!-- Where you are -->
				<section class="flex-1 min-w-0 w-full">
					<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-4">You are at</h2>
					<div
						class="max-w-3xl p-6 rounded-2xl border border-[var(--border-secondary)] bg-[var(--bg-secondary)]"
					>
						<p class="text-2xl font-semibold text-[var(--text-primary)]">{here.name}</p>
						<p class="text-[var(--text-secondary)] leading-relaxed mt-2">{here.description}</p>
						<p class="text-[var(--text-secondary)] leading-relaxed mt-2">{placeAt(here, game.hour)}</p>

						{#if atHome}
							<div class="mt-5 flex items-center gap-3 flex-wrap">
								<button
									onclick={() => (sleepOpen = true)}
									disabled={busy !== null}
									class="px-5 py-2 bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] rounded-xl font-medium hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition whitespace-nowrap"
								>
									Sleep…
								</button>
							</div>
						{/if}
					</div>

					<!-- Someone you've run into. Optional: it's shown, never forced (unless
					     Pulled Into Conversation is on and they came over), and ignoring it
					     costs no time. -->
					{#if encounter}
						<div
							class="max-w-3xl mt-4 flex items-center gap-5 p-4 rounded-xl border border-[var(--accent-primary)] bg-[var(--bg-secondary)]"
						>
							{#if encounter.image}
								<img
									src={encounter.image}
									alt={encounter.name ?? 'A stranger'}
									class="w-20 h-28 rounded-lg object-cover object-top flex-shrink-0"
								/>
							{:else}
								<div
									class="w-20 h-28 rounded-lg bg-[var(--bg-tertiary)] flex items-center justify-center text-2xl text-[var(--text-muted)] flex-shrink-0"
								>
									{encounter.name ? encounter.name.charAt(0) : '?'}
								</div>
							{/if}
							<div class="flex-1 min-w-0">
								<p class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)]">
									{encounter.approach === 'character' ? 'Someone comes over' : 'You run into someone'}
								</p>
								<p class="text-lg font-semibold text-[var(--text-primary)] mt-1 truncate">
									{encounter.approach === 'character'
										? `${encounterName} comes over to you.`
										: `${encounterName} is here.`}
								</p>
							</div>
							<div class="flex items-center gap-2 flex-shrink-0">
								<button
									onclick={engage}
									disabled={busy !== null}
									class="px-5 py-2 bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] rounded-xl font-medium hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition whitespace-nowrap inline-flex items-center gap-2"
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

					<!-- Food: only out in the city, never at home, so hunger sends you out -->
					{#if mealsHere.length > 0}
						<div class="max-w-3xl mt-4 space-y-3">
							<h3 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)]">Eat here</h3>
							{#each mealsHere as meal (meal.id)}
								<div class="p-5 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)]">
									<div class="flex items-center justify-between gap-4 flex-wrap">
										<div class="min-w-0">
											<p class="font-semibold text-[var(--text-primary)]">{meal.name}</p>
											<p class="text-xs text-[var(--text-muted)] mt-1 tabular-nums">
												{formatMoney(meal.price)} · {durationLabel(MEAL_MINUTES)}
											</p>
										</div>

										<div class="flex items-center gap-2 flex-shrink-0">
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
									</div>
								</div>
							{/each}
						</div>
					{/if}

					{#if jobsHere.length > 0}
						<div class="max-w-3xl mt-4 space-y-3">
							<h3 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)]">Work here</h3>
							{#each jobsHere as job (job.id)}
								{@const mine = myJob?.id === job.id}
								<div
									class="p-5 rounded-xl border bg-[var(--bg-secondary)] {mine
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
						</div>
					{/if}
				</section>

				<!-- What the characters remember: the same summaries their prompts recall -->
				{#if memories.length > 0}
					<aside class="w-full lg:w-80 flex-shrink-0">
						<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-4">Remembered</h2>
						<div class="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] overflow-hidden">
							{#each memories as memory (memory.conversationId)}
								<div class="border-b border-[var(--border-primary)] last:border-b-0">
									<button
										type="button"
										onclick={() =>
											(openMemoryId = openMemoryId === memory.conversationId ? null : memory.conversationId)}
										aria-expanded={openMemoryId === memory.conversationId}
										class="w-full text-left px-4 py-2.5 hover:bg-[var(--bg-tertiary)] transition"
									>
										<div class="flex items-start justify-between gap-2">
											<div class="min-w-0 flex-1">
												<p class="text-sm text-[var(--text-primary)] truncate">{memory.characterName}</p>
												<p class="text-xs text-[var(--text-muted)] mt-0.5 truncate">{memory.heading}</p>
											</div>
											<span
												class="text-[var(--text-muted)] text-xs flex-shrink-0 mt-0.5 transition-transform {openMemoryId ===
												memory.conversationId
													? 'rotate-90'
													: ''}"
											>
												›
											</span>
										</div>
									</button>
									{#if openMemoryId === memory.conversationId}
										<div class="px-4 pb-3">
											<p class="text-sm text-[var(--text-secondary)] leading-relaxed">{memory.summary}</p>
											<a
												href="/scene/{memory.conversationId}"
												class="inline-block mt-2 text-xs text-[var(--text-muted)] hover:text-[var(--accent-primary)] transition"
											>
												Read the conversation →
											</a>
										</div>
									{/if}
								</div>
							{/each}
						</div>
					</aside>
				{/if}
			</div>

			<!-- The rest of the city -->
			<section class="mt-8">
				<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-4">
					Go somewhere
					<span class="text-[var(--text-secondary)] ml-1 normal-case tracking-normal">
						· {TRAVEL_HOURS} {TRAVEL_HOURS === 1 ? 'hour' : 'hours'} to get anywhere
					</span>
				</h2>
				<div class="grid gap-5" style="grid-template-columns: repeat(auto-fill, minmax(17rem, 1fr));">
					{#each elsewhere as place (place.id)}
						{@const openOnArrival = isOpenAt(place, arrivalHour)}
						<button
							type="button"
							onclick={() => travel(place.id)}
							disabled={busy !== null || !openOnArrival}
							class="group text-left p-5 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] transition hover:border-[var(--accent-primary)] disabled:hover:border-[var(--border-primary)] disabled:cursor-not-allowed {openOnArrival
								? ''
								: 'opacity-50'} {busy === `travel:${place.id}` ? 'cursor-wait' : ''}"
						>
							<div class="flex items-start justify-between gap-3">
								<p class="text-lg font-semibold text-[var(--text-primary)]">{place.name}</p>
								{#if busy === `travel:${place.id}`}
									<div
										class="w-4 h-4 mt-1.5 border-2 border-[var(--text-muted)] border-t-transparent rounded-full animate-spin flex-shrink-0"
									></div>
								{/if}
							</div>
							<p class="text-sm text-[var(--text-secondary)] mt-1.5 line-clamp-3">
								{place.description}
							</p>
							<p class="text-xs mt-3 tabular-nums {openOnArrival
								? 'text-[var(--text-muted)]'
								: 'text-[var(--warning)]'}">
								{hoursLabel(place)}{openOnArrival ? '' : ' · Closed when you’d arrive'}
							</p>
						</button>
					{/each}
				</div>
			</section>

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

<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import type { Game } from '$lib/server/db/schema';
	import type { OfficeSummary, OfficeView } from '$lib/server/services/officeService';
	import { getLocation, sceneImage } from '$lib/game/city';
	import { MINUTES_PER_DAY, MINUTES_PER_HOUR, durationLabel, timeLabel, weekdayLabel } from '$lib/game/clock';
	import { formatMoney } from '$lib/game/money';
	import { STARVING_AT, hungerLevel } from '$lib/game/needs';
	import { ACTION_LABEL, DELEGATE_TEAM, FOCUS, LUNCH_PRICE, OFFICE_FIRM, OFFICE_ID, PITCH_FROM, focusWord, type OfficeAction, type OfficeNote } from '$lib/game/office';
	import OfficeCard from './OfficeCard.svelte';
	import OfficeMeeting from './OfficeMeeting.svelte';
	import OfficeTray from './OfficeTray.svelte';
	import { PRIMARY_BUTTON, SECONDARY_BUTTON } from './buttons';
	import { NEED_TEXT } from './tones';

	/**
	 * A shift at the office, played (office.ts): over the whole page, an hour at
	 * a time. In the middle, whatever needs you now: something that's happened,
	 * the in-tray, a pitch, or what to do with the next hour. The server keeps
	 * the day; stepping away leaves it as it is. `onDone` when it's over.
	 */
	let {
		game: started,
		office: opened,
		onClose
	}: {
		game: Game;
		office: OfficeView;
		/** Gone from your desk: `notice` says how it went, when there's something to say. */
		onClose: (notice: string | null) => void;
	} = $props();

	let game = $state.raw<Game>(started);
	let office = $state.raw<OfficeView>(opened);
	let summary = $state.raw<{ result: OfficeSummary; note: OfficeNote | null; passedOut: number | null } | null>(null);
	let waiting = $state(false);
	let problem = $state<string | null>(null);
	/** The drawers, or who to have lunch with, once you've picked that. */
	let picking = $state<'snoop' | 'lunch' | null>(null);

	let day = $derived(office.day);
	let scene = $derived(sceneImage(getLocation(OFFICE_ID), game.hour));
	let hunger = $derived(hungerLevel(game.hunger));
	let hungry = $derived(game.hunger >= STARVING_AT);
	let clear = $derived(day !== null && !day.event && !day.tray && !day.meeting);

	const TONE_TEXT = { good: 'text-[var(--success)]', bad: 'text-[var(--error)]', neutral: 'text-[var(--text-muted)]' } as const;
	const TONE_FILL = { good: 'bg-[var(--success)]', bad: 'bg-[var(--error)]', neutral: 'bg-[var(--accent-secondary)]' } as const;

	// Do here blurs what's behind it, which would trap a fixed dialog inside it
	function toBody(node: HTMLElement) {
		document.body.appendChild(node);
		return { destroy: () => node.remove() };
	}

	const withArticle = (title: string) => `${/^[aeiou]/i.test(title) ? 'an' : 'a'} ${title}`;
	const percent = (n: number) => `${Math.round(n * 100)}%`;
	const clock = (at: number) => timeLabel(Math.floor((at % MINUTES_PER_DAY) / MINUTES_PER_HOUR), at % MINUTES_PER_HOUR);

	async function send(path: string, body: object = {}) {
		if (waiting || summary) return;
		waiting = true;
		problem = null;
		try {
			const response = await fetch(`/api/games/${game.id}/office/${path}`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(body)
			});
			const result = await response.json().catch(() => ({}));
			if (!response.ok) {
				problem = result.error ?? 'Something went wrong';
				return;
			}
			game = result.game;
			if (result.office) office = result.office;
			picking = null;
			if (result.summary) summary = { result: result.summary, note: result.note, passedOut: result.passedOut };
			// Someone's across the table: back to the place, where their card is
			else if (result.lunchWith) await close(result.office?.day?.note?.text ?? null);
			document.getElementById('office-now')?.scrollTo({ top: 0 });
		} catch {
			problem = 'Network error. Please try again.';
		} finally {
			waiting = false;
		}
	}

	async function close(notice: string | null = null) {
		await invalidateAll();
		onClose(notice);
	}

	function act(action: OfficeAction, target?: string) {
		send('act', { action, target });
	}

	function leave() {
		if (confirm("Clock out now? You're paid for the time you've been here, and today's shift is over.")) send('leave');
	}

	interface Row {
		action: OfficeAction;
		title: string;
		detail: string;
		blocked?: string | null;
		run: () => void;
	}
	const focusLabel = (n: number) => `${n > 0 ? '+' : '−'}${Math.abs(n)} focus`;

	let rows = $derived.by((): Row[] => {
		if (!day) return [];
		const project = office.project;
		const list: Row[] = [
			{ action: 'tray', title: 'Clear the in-tray', detail: `Expense claims against the clock. ${focusLabel(FOCUS.tray)}`, run: () => act('tray') }
		];
		if (project) {
			list.push({
				action: 'project',
				title: `Work on ${project.name.charAt(0).toLowerCase()}${project.name.slice(1)}`,
				detail: `${project.prepared}% ready. ${focusLabel(FOCUS.project)}`,
				blocked: project.prepared >= 100 ? 'It\'s ready' : null,
				run: () => act('project')
			});
			list.push({
				action: 'pitch',
				title: 'Pitch it in the glass room',
				detail: `Three people, two votes needed. ${focusLabel(FOCUS.meeting)}`,
				blocked: day.canPitch ? null : `From ${PITCH_FROM}% ready`,
				run: () => act('pitch')
			});
			if (day.delegate) {
				list.push({
					action: 'delegate',
					title: 'Hand it to your team',
					detail: `An hour's work done for you. −${-DELEGATE_TEAM} with the floor`,
					blocked: day.delegate.done ? 'Asked today' : project.prepared >= 100 ? 'It\'s ready' : null,
					run: () => act('delegate')
				});
			}
		}
		list.push(
			{ action: 'breakroom', title: 'Hang about by the coffee machine', detail: `You hear things there. ${focusLabel(FOCUS.breakroom)}`, run: () => act('breakroom') },
			{
				action: 'slack',
				title: day.cupboard ? 'Nap in the supply cupboard' : 'Look busy',
				detail: `${focusLabel(FOCUS.slack)} · ${percent(day.caught.slack)} chance you're caught`,
				run: () => act('slack')
			},
			{
				action: 'snoop',
				title: "Go through somebody's drawers",
				detail: `Everyone has something. ${percent(day.caught.snoop)} chance you're caught`,
				run: () => (picking = 'snoop')
			},
			{
				action: 'lunch',
				title: 'Lunch in the canteen',
				detail: `${formatMoney(LUNCH_PRICE)} · ${focusLabel(FOCUS.lunch)}`,
				blocked: day.lunch,
				run: () => (day!.lunchWith.length > 0 ? (picking = 'lunch') : act('lunch'))
			}
		);
		return list.map((r) => (hungry && r.action !== 'lunch' ? { ...r, blocked: r.blocked ?? 'Too hungry' } : r));
	});

	function onKey(e: KeyboardEvent) {
		if (e.key !== 'Escape' || waiting) return;
		if (picking) picking = null;
	}
</script>

<svelte:window onkeydown={onKey} />

{#snippet option(title: string, detail: string, blocked: string | null, run: () => void)}
	<button
		type="button"
		onclick={run}
		disabled={waiting || blocked !== null}
		class="px-4 py-3 text-left rounded-xl border border-[var(--border-primary)] bg-[var(--bg-tertiary)] hover:border-[var(--accent-primary)] disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-[var(--border-primary)] transition"
	>
		<span class="flex items-baseline justify-between gap-3">
			<span class="font-semibold text-[var(--text-primary)]">{title}</span>
			{#if blocked}<span class="text-xs text-[var(--text-muted)] whitespace-nowrap">{blocked}</span>{/if}
		</span>
		{#if detail}<span class="block text-xs text-[var(--text-secondary)] mt-1 tabular-nums">{detail}</span>{/if}
	</button>
{/snippet}

{#snippet stat(label: string, value: string, tone: string = 'text-[var(--text-primary)]')}
	<div>
		<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">{label}</p>
		<p class="text-lg font-semibold tabular-nums {tone}">{value}</p>
	</div>
{/snippet}

{#snippet noteBlock(note: OfficeNote)}
	<div class="p-5 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-primary)]" role="status">
		<p class="text-xs uppercase tracking-[0.15em] {TONE_TEXT[note.tone]}">{note.title}</p>
		<p class="text-[var(--text-primary)] leading-relaxed mt-2">{note.text}</p>
		{#if note.changes.length > 0}
			<p class="text-sm text-[var(--text-secondary)] mt-2 tabular-nums">{note.changes.join(' · ')}</p>
		{/if}
	</div>
{/snippet}

<div use:toBody class="fixed inset-0 z-50 bg-[var(--bg-primary)] flex flex-col" role="dialog" aria-modal="true" aria-labelledby="office-title">
	{#if scene}
		<img src={scene} alt="" class="absolute inset-0 w-full h-full object-cover opacity-35" />
	{/if}

	<header class="relative flex items-center gap-x-8 gap-y-3 flex-wrap px-6 py-4 border-b border-[var(--border-primary)] bg-[var(--bg-primary)]/85">
		<div class="mr-auto">
			<h2 id="office-title" class="text-xl font-bold text-[var(--text-primary)]">{OFFICE_FIRM}</h2>
			<p class="text-sm text-[var(--text-secondary)]">{day?.boss.line ?? 'The lights go off one row at a time.'}</p>
		</div>
		{@render stat(weekdayLabel(game.day), timeLabel(game.hour, game.minute))}
		{#if day}
			<div class="w-40">
				<div class="flex items-baseline justify-between gap-2">
					<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">Focus</p>
					<p class="text-xs text-[var(--text-secondary)] tabular-nums">{day.focus}</p>
				</div>
				<div class="mt-1 h-1.5 rounded-full bg-[var(--bg-tertiary)] overflow-hidden" role="meter" aria-label="Focus" aria-valuemin={0} aria-valuemax={100} aria-valuenow={day.focus}>
					<div class="h-full rounded-full transition-[width] duration-500 {day.focus < 25 ? 'bg-[var(--error)]' : 'bg-[var(--accent-primary)]'}" style="width: {day.focus}%"></div>
				</div>
				<p class="text-xs text-[var(--text-muted)] mt-1">{focusWord(day.focus)}</p>
			</div>
			{@render stat('Today', `${day.standing > 0 ? '+' : day.standing < 0 ? '−' : ''}${Math.abs(day.standing)}`, day.standing > 0 ? 'text-[var(--success)]' : day.standing < 0 ? 'text-[var(--error)]' : undefined)}
		{/if}
		{@render stat('Hunger', hunger.label, NEED_TEXT[hunger.tone])}
		{@render stat('Money', formatMoney(game.money))}
		{#if day}
			<div class="flex gap-2">
				<button type="button" onclick={() => close()} disabled={waiting} class={SECONDARY_BUTTON} title="Leave your desk without clocking out">Step away</button>
				<button type="button" onclick={leave} disabled={waiting || !!day.tray || !!day.meeting} class={SECONDARY_BUTTON}>Clock out</button>
			</div>
		{/if}
	</header>

	<div class="relative flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
		<main id="office-now" class="flex-1 min-w-0 lg:overflow-y-auto p-6">
			<div class="max-w-3xl mx-auto rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] p-6 shadow-2xl">
				{#if problem}
					<p class="mb-4 text-sm text-[var(--error)]" role="alert">{problem}</p>
				{/if}

				{#if summary}
					{#if summary.note}{@render noteBlock(summary.note)}{/if}
					<h3 class="text-2xl font-bold text-[var(--text-primary)] {summary.note ? 'mt-6' : ''}">
						{summary.passedOut !== null ? 'You fell asleep at your desk' : "That's the day done"}
					</h3>
					{#if summary.passedOut !== null}
						<p class="text-[var(--text-secondary)] mt-1">Somebody put you in a taxi. You woke up {durationLabel(summary.passedOut)} later.</p>
					{/if}
					<div class="flex flex-wrap gap-8 mt-4">
						{@render stat('Pay', `+${formatMoney(summary.result.earned)}`, 'text-[var(--success)]')}
						{#if summary.result.extra !== 0}
							{@render stat('On the side', `${summary.result.extra > 0 ? '+' : '−'}${formatMoney(Math.abs(summary.result.extra))}`, summary.result.extra > 0 ? 'text-[var(--success)]' : 'text-[var(--error)]')}
						{/if}
						{@render stat('Worked', durationLabel(summary.result.minutes))}
					</div>
					{#if summary.result.promotedTo}
						<p class="mt-5 p-4 rounded-xl border border-[var(--accent-primary)] text-lg font-semibold text-[var(--text-primary)]">You're {withArticle(summary.result.promotedTo)} now.</p>
					{/if}
					<p class="text-[var(--text-primary)] mt-4">{summary.result.career}</p>
					{#each summary.result.lines as line (line)}
						<p class="text-[var(--error)] mt-2">{line}</p>
					{/each}
					<div class="flex justify-end mt-6">
						<button type="button" onclick={() => close()} class={PRIMARY_BUTTON}>Head out</button>
					</div>
				{:else if day?.tray}
					{#key day.tray}
						<OfficeTray papers={day.tray.papers} seconds={day.tray.seconds} rules={day.rules} {waiting} onDone={(approved) => send('tray', { approved })} />
					{/key}
				{:else if day?.meeting}
					<OfficeMeeting meeting={day.meeting} faces={Object.fromEntries(office.staff.map((s) => [s.id, s.image]))} {waiting} onSay={(approach) => send('meeting', { approach })} onLean={(lean) => send('meeting', { lean })} />
				{:else if day}
					{#if day.note}{@render noteBlock(day.note)}{/if}

					{#if day.event}
						<div class="{day.note ? 'mt-6' : ''} animate-slide-up">
							<p class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)]">{timeLabel(game.hour, game.minute)}</p>
							<h3 class="text-2xl font-bold text-[var(--text-primary)] mt-1">{day.event.title}</h3>
							<p class="text-[var(--text-primary)] leading-relaxed mt-3">{day.event.text}</p>
							<div class="grid gap-3 mt-5">
								{#each day.event.choices as c (c.id)}
									{@render option(
										c.label,
										[c.cost > 0 ? formatMoney(c.cost) : null, c.odds !== null ? `${c.skill ? `${c.skill}, ` : ''}${percent(c.odds)} chance` : null].filter(Boolean).join(' · '),
										c.cost > game.money ? "Can't afford it" : null,
										() => send('event', { choice: c.id })
									)}
								{/each}
							</div>
						</div>
					{:else if picking === 'snoop'}
						<h3 class="text-xl font-bold text-[var(--text-primary)] mt-6">Whose drawers?</h3>
						<div class="grid gap-3 sm:grid-cols-2 mt-4">
							{#each day.drawers as d (d.id)}
								{@render option(d.name, d.role, d.blocked, () => act('snoop', d.id))}
							{/each}
						</div>
						<button type="button" onclick={() => (picking = null)} class="{SECONDARY_BUTTON} mt-4">Never mind</button>
					{:else if picking === 'lunch'}
						<h3 class="text-xl font-bold text-[var(--text-primary)] mt-6">Who do you sit with?</h3>
						<div class="grid gap-3 sm:grid-cols-2 mt-4">
							{#each day.lunchWith as c (c.id)}
								{@render option(c.name.charAt(0).toUpperCase() + c.name.slice(1), `${c.role ? `${c.role}. ` : ''}Eat together, then talk if you like`, null, () => act('lunch', String(c.id)))}
							{/each}
							{@render option('Nobody', 'A whole hour of your own', null, () => act('lunch'))}
						</div>
						<button type="button" onclick={() => (picking = null)} class="{SECONDARY_BUTTON} mt-4">Never mind</button>
					{:else if clear}
						<h3 class="text-xl font-bold text-[var(--text-primary)] mt-6">What do you do until {clock(day.now + day.minutes)}?</h3>
						<div class="grid gap-3 sm:grid-cols-2 mt-4">
							{#each rows as r (r.action)}
								{@render option(r.title, r.detail, r.blocked ?? null, r.run)}
							{/each}
						</div>
					{/if}
				{/if}
			</div>
		</main>

		<aside class="lg:w-96 flex-shrink-0 lg:overflow-y-auto p-6 lg:pl-0" aria-label="What you know">
			<OfficeCard view={office} day={game.day} />
		</aside>
	</div>

	{#if day}
		<!-- The day so far: a block for everything you've done, up to going home -->
		<footer class="relative px-6 py-4 border-t border-[var(--border-primary)] bg-[var(--bg-primary)]/85">
			<div class="flex gap-1 h-9">
				{#each day.hours as h, i (i)}
					<div
						class="relative rounded bg-[var(--bg-tertiary)] overflow-hidden flex items-center justify-center px-1"
						style="flex: {h.to - h.from} 1 0"
						title="{clock(h.from)}–{clock(h.to)}: {ACTION_LABEL[h.action] ?? h.action}"
					>
						<span class="absolute inset-x-0 bottom-0 h-1 {TONE_FILL[h.tone]}"></span>
						<span class="text-xs text-[var(--text-primary)] truncate">{ACTION_LABEL[h.action] ?? h.action}</span>
					</div>
				{/each}
				{#if day.endAt > day.now}
					<div class="rounded border border-dashed border-[var(--border-secondary)]" style="flex: {day.endAt - day.now} 1 0"></div>
				{/if}
			</div>
			<div class="flex justify-between text-xs text-[var(--text-muted)] mt-1.5 tabular-nums">
				<span>{clock(day.startedAt)}</span>
				<span>Home at {clock(day.endAt)}</span>
			</div>
		</footer>
	{/if}
</div>

<script lang="ts">
	import type { TwistView } from '$lib/server/services/twistService';
	import { durationLabel, timeLabel, weekdayLabel } from '$lib/game/clock';
	import { formatMoney } from '$lib/game/money';
	import { PRIMARY_BUTTON } from './buttons';
	import { getCityActions } from './cityContext';

	/**
	 * A plot twist (twists.ts): what's happened, and what you can do about it.
	 * Opens by itself once per step; "Decide later" leaves a card over the
	 * place to come back to. What came of your choice is shown here too. Same
	 * shell as CallOverModal.
	 */
	let {
		gameId,
		day,
		money,
		placeName,
		twist
	}: { gameId: number; day: number; money: number; placeName: string; twist: TwistView | null } = $props();

	const city = getCityActions();

	// The step put off for now, by key: a new step opens by itself again
	let later = $state<string | null>(null);
	let result = $state<{ title: string; text: string; tone: 'good' | 'bad' | 'neutral' } | null>(null);
	// Behind the time-passing screen while a choice runs
	let show = $derived(city.busy() === null && (result !== null || (twist !== null && later !== twist.key)));

	const TONE_TEXT = {
		good: 'text-[var(--success)]',
		bad: 'text-[var(--error)]',
		neutral: 'text-[var(--text-muted)]'
	} as const;
	const TONE_LABEL = { good: 'That went well', bad: 'That went badly', neutral: 'So that happened' } as const;

	let until = $derived.by(() => {
		if (!twist) return '';
		const { day: d, hour, minute } = twist.answerBy;
		return `${d === day ? '' : d === day + 1 ? 'tomorrow ' : `${weekdayLabel(d)} `}${timeLabel(hour, minute)}`;
	});

	/** "$350 · 1 hour · Charisma, 45% chance" */
	function detail(c: TwistView['choices'][number]): string {
		return [
			c.cost > 0 ? formatMoney(c.cost) : null,
			c.minutes > 0 ? durationLabel(c.minutes) : null,
			c.odds !== null ? `${c.skill ? `${c.skill}, ` : ''}${Math.round(c.odds * 100)}% chance` : null
		]
			.filter(Boolean)
			.join(' · ');
	}

	function close() {
		if (result) result = null;
		else if (twist) later = twist.key;
	}

	async function choose(c: TwistView['choices'][number]) {
		if (!twist) return;
		const { id, title } = twist;
		const url = `/api/games/${gameId}/twist`;
		const body = { twistId: id, choice: c.id };
		const done = c.minutes > 0 ? await city.passTime('twist', `${c.label}…`, placeName, url, { body }) : await city.act('twist', url, body);
		if (done) result = { title, text: [done.outcome, city.passedOutNotice(done)].filter(Boolean).join(' '), tone: done.tone };
	}
</script>

<svelte:window
	onkeydown={(e) => {
		if (show && e.key === 'Escape') close();
	}}
/>

{#if twist && !show && !result}
	<button
		onclick={() => (later = null)}
		disabled={city.busy() !== null}
		class="block w-full p-4 rounded-xl border border-[var(--accent-primary)] bg-[var(--bg-primary)]/80 backdrop-blur text-left hover:bg-[var(--bg-tertiary)] disabled:opacity-50 transition animate-slide-up"
	>
		<span class="block font-semibold text-[var(--text-primary)]">{twist.title}</span>
		<span class="block text-xs text-[var(--text-secondary)] mt-1 tabular-nums">Waiting on you until {until}</span>
	</button>
{/if}

{#if show}
	<div
		class="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
		onclick={(e) => {
			if (e.target === e.currentTarget) close();
		}}
		onkeydown={() => {}}
		role="dialog"
		aria-modal="true"
		aria-labelledby="twist-title"
		tabindex="-1"
	>
		<div
			class="bg-[var(--bg-secondary)] rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-[var(--border-primary)] max-h-[90vh] flex flex-col animate-slide-up"
		>
			{#if result}
				<p class="text-xs uppercase tracking-[0.15em] {TONE_TEXT[result.tone]}">{TONE_LABEL[result.tone]}</p>
				<h3 id="twist-title" class="text-xl font-bold text-[var(--text-primary)] mt-1">{result.title}</h3>
				<p class="text-[var(--text-primary)] leading-relaxed mt-4 overflow-y-auto">{result.text}</p>
				<div class="flex justify-end mt-6">
					<button type="button" onclick={close} class={PRIMARY_BUTTON}>Carry on</button>
				</div>
			{:else if twist}
				<div class="flex items-start gap-4">
					{#if twist.who?.image}
						<img src={twist.who.image} alt="" class="w-14 h-14 rounded-lg object-cover object-top flex-shrink-0 bg-[var(--bg-tertiary)]" />
					{/if}
					<div class="min-w-0">
						<p class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)]">Plot twist</p>
						<h3 id="twist-title" class="text-xl font-bold text-[var(--text-primary)] mt-1">{twist.title}</h3>
					</div>
				</div>
				<p class="text-[var(--text-primary)] leading-relaxed mt-4">{twist.text}</p>

				<div class="space-y-3 mt-5 overflow-y-auto">
					{#each twist.choices as c (c.id)}
						{@const short = money < c.cost}
						<button
							type="button"
							onclick={() => choose(c)}
							disabled={short}
							class="w-full px-4 py-3 text-left rounded-xl border border-[var(--border-primary)] bg-[var(--bg-tertiary)] hover:border-[var(--accent-primary)] disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-[var(--border-primary)] transition"
						>
							<span class="block font-semibold text-[var(--text-primary)]">{c.label}</span>
							{#if detail(c)}
								<span class="block text-xs text-[var(--text-secondary)] mt-0.5 tabular-nums">{detail(c)}{short ? ', more than you have' : ''}</span>
							{/if}
						</button>
					{/each}
				</div>

				<div class="flex items-center justify-between gap-4 mt-5">
					<p class="text-xs text-[var(--text-muted)] tabular-nums">Decide by {until}</p>
					<button
						type="button"
						onclick={close}
						class="px-4 py-2 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] rounded-xl transition"
					>
						Decide later
					</button>
				</div>
			{/if}
		</div>
	</div>
{/if}

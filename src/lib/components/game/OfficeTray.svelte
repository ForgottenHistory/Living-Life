<script lang="ts">
	import { onDestroy } from 'svelte';
	import { isFaulty, PAPER_RULES, paperWhen, type Paper } from '$lib/game/officePapers';
	import { formatMoney } from '$lib/game/money';
	import { PRIMARY_BUTTON } from './buttons';

	/**
	 * The in-tray (officePapers.ts): one expense claim at a time against the
	 * day's rules, approve or refuse, until the clock runs out. Arrow keys work.
	 * Stamped here at once; the server marks the pile again from your calls.
	 */
	let {
		papers,
		seconds,
		rules,
		waiting,
		onDone
	}: {
		papers: Paper[];
		seconds: number;
		rules: { id: string; text: string }[];
		waiting: boolean;
		onDone: (approved: boolean[]) => void;
	} = $props();

	const STAMP_MS = 380;

	let begun = $state(false);
	let left = $state(0);
	let calls = $state<boolean[]>([]);
	let right = $state(0);
	let stamp = $state<{ yes: boolean; ok: boolean; why: string | null } | null>(null);
	let sent = false;
	let timer: ReturnType<typeof setInterval> | undefined;
	let stamping: ReturnType<typeof setTimeout> | undefined;

	let inForce = $derived(PAPER_RULES.filter((r) => rules.some((x) => x.id === r.id)));
	// The stamped claim stays up while the stamp lands
	let index = $derived(stamp ? calls.length - 1 : calls.length);
	let paper = $derived(papers[index] ?? null);

	function begin() {
		begun = true;
		const until = Date.now() + seconds * 1000;
		left = seconds;
		timer = setInterval(() => {
			left = Math.max(0, (until - Date.now()) / 1000);
			if (left === 0) finish();
		}, 100);
	}

	function finish() {
		if (sent) return;
		sent = true;
		clearInterval(timer);
		clearTimeout(stamping);
		onDone($state.snapshot(calls));
	}

	function call(yes: boolean) {
		if (!begun || stamp || sent || !paper) return;
		const faulty = isFaulty(paper, inForce);
		const ok = yes !== faulty;
		stamp = { yes, ok, why: ok ? null : (inForce.find((r) => r.broken(paper!))?.text ?? 'Nothing was wrong with it.') };
		calls = [...calls, yes];
		if (ok) right++;
		stamping = setTimeout(
			() => {
				stamp = null;
				if (calls.length >= papers.length) finish();
			},
			// Long enough to read what you missed
			ok ? STAMP_MS : STAMP_MS * 3
		);
	}

	function onKey(e: KeyboardEvent) {
		if (e.repeat) return;
		if (!begun) {
			if (e.key === 'Enter') begin();
			return;
		}
		if (e.key === 'ArrowLeft') call(false);
		else if (e.key === 'ArrowRight') call(true);
		else return;
		e.preventDefault();
	}

	onDestroy(() => {
		clearInterval(timer);
		clearTimeout(stamping);
	});
</script>

<svelte:window onkeydown={onKey} />

{#snippet line(label: string, value: string)}
	<div class="flex items-baseline justify-between gap-4 py-2 border-b border-[var(--paper-line)]">
		<span class="text-xs uppercase tracking-wider text-[var(--paper-ink-dim)]">{label}</span>
		<span class="font-semibold tabular-nums text-right">{value}</span>
	</div>
{/snippet}

<div class="grid gap-5 md:grid-cols-[16rem_minmax(0,1fr)]">
	<div>
		<p class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)]">Today's rules</p>
		<ul class="mt-3 space-y-2">
			{#each rules as rule (rule.id)}
				<li class="px-3 py-2.5 rounded-lg border border-[var(--border-secondary)] bg-[var(--bg-tertiary)] text-[var(--text-primary)]">{rule.text}</li>
			{/each}
		</ul>
		<p class="text-xs text-[var(--text-muted)] mt-3">Everything else is fine, however odd it looks.</p>
	</div>

	{#if !begun}
		<div class="flex flex-col items-center justify-center text-center min-h-80 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-primary)] p-6">
			<p class="text-xl font-semibold text-[var(--text-primary)]">A stack of expense claims</p>
			<p class="text-sm text-[var(--text-secondary)] mt-2 max-w-sm">
				Refuse any that break one of today's rules and approve the rest. You have {seconds} seconds, more when you're sharp.
			</p>
			<button type="button" onclick={begin} class="{PRIMARY_BUTTON} mt-6">Start on the pile</button>
		</div>
	{:else}
		<div>
			<div class="flex items-baseline justify-between gap-4 text-sm tabular-nums">
				<span class="text-[var(--text-primary)] font-semibold">{Math.ceil(left)}s</span>
				<span class="text-[var(--text-secondary)]">
					<span class="text-[var(--success)]">{right} right</span> · <span class="text-[var(--error)]">{calls.length - right} wrong</span>
				</span>
			</div>
			<div class="mt-1.5 h-1.5 rounded-full bg-[var(--bg-tertiary)] overflow-hidden">
				<div class="h-full {left < 10 ? 'bg-[var(--error)]' : 'bg-[var(--accent-primary)]'}" style="width: {(left / seconds) * 100}%"></div>
			</div>

			<div class="relative mt-5 mx-auto max-w-md">
				<!-- The rest of the pile, peeking out -->
				<div class="absolute inset-0 rotate-2 rounded-sm bg-[var(--paper-line)]"></div>
				<div class="absolute inset-0 -rotate-1 rounded-sm bg-[var(--paper-line)] opacity-80"></div>
				{#key index}
					{#if paper}
						<div class="claim relative rounded-sm bg-[var(--paper)] text-[var(--paper-ink)] p-6 shadow-2xl">
							{#if paper.bribe > 0}
								<p class="absolute -top-3 right-5 rotate-6 px-2.5 py-1 rounded-sm bg-[var(--stamp-approve)] text-[var(--paper)] text-sm font-bold shadow-lg tabular-nums">
									{formatMoney(paper.bribe)}, "for your trouble"
								</p>
							{/if}
							<p class="text-xs uppercase tracking-[0.2em] text-[var(--paper-ink-dim)]">Expense claim</p>
							<div class="flex items-baseline justify-between gap-4 mt-1">
								<p class="text-xl font-bold">{paper.what}</p>
								<p class="text-xl font-bold tabular-nums">{formatMoney(paper.amount)}</p>
							</div>
							<p class="text-sm italic text-[var(--paper-ink-dim)] mt-1">"{paper.note}"</p>
							<div class="mt-3 text-sm">
								{@render line('Claimed by', `${paper.name}, ${paper.dept}`)}
								{@render line('Type', { meal: `Meal for ${paper.heads}`, taxi: 'Taxi', hotel: 'Hotel', supplies: 'Supplies', gift: 'Gift' }[paper.kind])}
								{@render line('When', paperWhen(paper))}
								{@render line('Receipt', paper.receipt === null ? 'None' : formatMoney(paper.receipt))}
								{@render line('Signed off by', paper.signedBy ?? 'Nobody')}
							</div>
							{#if stamp}
								<div class="absolute inset-0 flex items-center justify-center pointer-events-none">
									<p
										class="stamp px-5 py-2 border-4 rounded-md text-3xl font-black uppercase tracking-widest bg-[var(--paper)]/80 {stamp.yes
											? 'border-[var(--stamp-approve)] text-[var(--stamp-approve)]'
											: 'border-[var(--stamp-refuse)] text-[var(--stamp-refuse)]'}"
									>
										{stamp.yes ? 'Approved' : 'Refused'}
									</p>
								</div>
							{/if}
						</div>
					{/if}
				{/key}
			</div>

			<!-- Always there, so a mistake doesn't push the buttons around -->
			<p class="min-h-6 mt-4 text-center text-sm font-medium text-[var(--error)]" aria-live="polite">{stamp && !stamp.ok ? `Wrong. ${stamp.why}` : ''}</p>

			<div class="grid grid-cols-2 gap-3 mt-2 max-w-md mx-auto">
				<button
					type="button"
					onclick={() => call(false)}
					disabled={waiting}
					class="py-3 rounded-xl border-2 border-[var(--error)] text-[var(--text-primary)] font-semibold hover:bg-[var(--error)]/20 transition"
				>
					<span class="text-[var(--text-muted)] font-normal mr-1" aria-hidden="true">←</span> Refuse
				</button>
				<button
					type="button"
					onclick={() => call(true)}
					disabled={waiting}
					class="py-3 rounded-xl border-2 border-[var(--success)] text-[var(--text-primary)] font-semibold hover:bg-[var(--success)]/20 transition"
				>
					Approve <span class="text-[var(--text-muted)] font-normal ml-1" aria-hidden="true">→</span>
				</button>
			</div>
		</div>
	{/if}
</div>

<style>
	.claim {
		animation: deal 0.18s ease-out;
	}
	.stamp {
		animation: stamp 0.16s ease-in both;
	}
	@keyframes deal {
		from {
			transform: translateY(1.5rem) rotate(2deg);
			opacity: 0;
		}
	}
	@keyframes stamp {
		from {
			transform: scale(2.4) rotate(-14deg);
			opacity: 0;
		}
		to {
			transform: scale(1) rotate(-14deg);
			opacity: 1;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.claim,
		.stamp {
			animation: none;
		}
	}
</style>

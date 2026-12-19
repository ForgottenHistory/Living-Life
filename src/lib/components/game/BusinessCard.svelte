<script lang="ts">
	import type { BusinessView } from '$lib/server/services/businessService';
	import { formatMoney } from '$lib/game/money';
	import { getBusiness, reputationWord } from '$lib/game/business';
	import { getCityActions } from './cityContext';

	/**
	 * Your businesses, in the city page's side column: last week's profit or
	 * loss, this week so far, staff, reputation and debts, and any raise a
	 * staff member has asked for (answerable from anywhere).
	 */
	let { business, gameId }: { business: BusinessView; gameId: number } = $props();

	const city = getCityActions();

	function signed(n: number): string {
		return `${n >= 0 ? '+' : '−'}${formatMoney(Math.abs(n))}`;
	}

	function gainClass(n: number): string {
		return n > 0 ? 'text-[var(--success)]' : n < 0 ? 'text-[var(--error)]' : 'text-[var(--text-muted)]';
	}

	async function raise(staffId: number, give: boolean) {
		await city.act(`biz-raise:${staffId}`, `/api/games/${gameId}/business/raise`, { staffId, give });
	}
</script>

{#if business.owned.length > 0}
	<section>
		<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-4">Your businesses</h2>
		<div class="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] overflow-hidden">
			{#each business.owned as b, i (b.businessId)}
				<div class="px-4 py-3 {i > 0 ? 'border-t border-[var(--border-primary)]' : ''}">
					<div class="flex items-center justify-between gap-4">
						<p class="text-sm text-[var(--text-primary)]">{b.name}</p>
						{#if b.lastWeek}
							<p class="text-sm font-semibold tabular-nums {gainClass(b.lastWeek.profit)}">{signed(b.lastWeek.profit)} <span class="text-xs font-normal text-[var(--text-muted)]">last week</span></p>
						{:else}
							<p class="text-xs text-[var(--text-muted)]">First week</p>
						{/if}
					</div>
					<p class="text-xs text-[var(--text-muted)] mt-1 tabular-nums">
						This week (projected) <span class={gainClass(b.projection.profit)}>{signed(b.projection.profit)}</span>
						· staff {b.staff.length}/{getBusiness(b.businessId)?.staffNeeded ?? 0}
						· {reputationWord(b.reputation)}
						{#if b.owed > 0}· <span class="text-[var(--error)]">owes {formatMoney(b.owed)}</span>{/if}
					</p>
					{#each b.staff.filter((s) => s.raiseAsked !== null) as s (s.id)}
						<div class="flex items-center justify-between gap-3 mt-2">
							<p class="text-xs text-[var(--text-secondary)]">{s.name} wants a raise of {formatMoney(s.raiseAsked ?? 0)} a week</p>
							<span class="flex gap-2">
								<button onclick={() => raise(s.id, true)} disabled={city.busy() !== null} class="text-xs text-[var(--text-primary)] hover:underline disabled:opacity-50">Give</button>
								<button onclick={() => raise(s.id, false)} disabled={city.busy() !== null} class="text-xs text-[var(--text-muted)] hover:underline disabled:opacity-50">Say no</button>
							</span>
						</div>
					{/each}
				</div>
			{/each}
		</div>
	</section>
{/if}

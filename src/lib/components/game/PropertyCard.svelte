<script lang="ts">
	import type { PropertyView } from '$lib/server/services/propertyService';
	import { weekdayLabel } from '$lib/game/clock';
	import { formatMoney } from '$lib/game/money';

	/**
	 * What you own and let out, in the phone's Property app: what it all
	 * brings in a week, the next payment, and each place's rent, upkeep and
	 * what it has paid you so far.
	 */
	let { property }: { property: PropertyView } = $props();
</script>

<section class="text-center pt-2">
	<p class="text-[0.7rem] uppercase tracking-[0.15em] text-[var(--text-muted)]">Rental income</p>
	<p class="text-4xl font-semibold text-[var(--text-primary)] tabular-nums mt-1">{formatMoney(property.weeklyNet)}</p>
	<p class="text-xs text-[var(--text-secondary)] mt-2 tabular-nums">
		a week after upkeep · {formatMoney(property.nextNet)} due {weekdayLabel(property.owned[0].nextDay)}
	</p>
</section>

<section>
	<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-4">Your properties</h2>
	<div class="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] overflow-hidden">
		{#each property.owned as p (p.propertyId)}
			<div class="px-4 py-3 border-b border-[var(--border-primary)] last:border-b-0">
				<div class="flex items-center justify-between gap-4">
					<p class="text-sm text-[var(--text-primary)]">{p.name}</p>
					<p class="text-sm font-semibold tabular-nums text-[var(--success)] whitespace-nowrap">
						+{formatMoney(p.weekly.net)} <span class="text-xs font-normal text-[var(--text-muted)]">a week</span>
					</p>
				</div>
				<p class="text-xs text-[var(--text-muted)] mt-1 tabular-nums">
					Rent {formatMoney(p.weekly.rent)} · upkeep {formatMoney(p.weekly.upkeep)}
				</p>
				<p class="text-xs text-[var(--text-muted)] mt-1 tabular-nums">
					Owned since day {p.boughtDay} · paid you {formatMoney(p.earned)} so far
				</p>
			</div>
		{/each}
	</div>
</section>

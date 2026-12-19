<script lang="ts">
	import { formatMoney } from '$lib/game/money';
	import { PARTY_HOURS, partyCost } from '$lib/game/homeLife';
	import { PRIMARY_BUTTON } from './buttons';

	/**
	 * Who to invite to a party at your place: the people in your phone, each a
	 * toggle. Same shell as CallOverModal; the button shows what the drinks cost.
	 */
	let {
		show = $bindable(false),
		homeName,
		money,
		guests,
		onThrow
	}: {
		show: boolean;
		homeName: string;
		money: number;
		guests: { characterId: number; name: string; image: string | null }[];
		onThrow: (guestIds: number[]) => void;
	} = $props();

	let picked = $state<number[]>([]);
	let cost = $derived(partyCost(picked.length));

	$effect(() => {
		if (show) picked = [];
	});

	function toggle(id: number) {
		picked = picked.includes(id) ? picked.filter((p) => p !== id) : [...picked, id];
	}

	function close() {
		show = false;
	}
</script>

{#if show}
	<div
		class="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
		onclick={(e) => {
			if (e.target === e.currentTarget) close();
		}}
		onkeydown={(e) => {
			if (e.key === 'Escape') close();
		}}
		role="dialog"
		aria-modal="true"
		aria-labelledby="party-title"
		tabindex="-1"
	>
		<div
			class="bg-[var(--bg-secondary)] rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-[var(--border-primary)] max-h-[90vh] flex flex-col"
		>
			<h3 id="party-title" class="text-xl font-bold text-[var(--text-primary)]">Throw a party</h3>
			<p class="text-sm text-[var(--text-secondary)] mt-1">
				Who's coming to the {homeName}? It goes on for {PARTY_HOURS} hours.
			</p>

			<div class="space-y-3 mt-5 overflow-y-auto">
				{#each guests as guest (guest.characterId)}
					{@const on = picked.includes(guest.characterId)}
					<button
						type="button"
						onclick={() => toggle(guest.characterId)}
						aria-pressed={on}
						class="w-full flex items-center gap-4 p-2 pr-4 text-left rounded-xl border bg-[var(--bg-secondary)] transition hover:border-[var(--accent-primary)] {on
							? 'border-[var(--accent-primary)]'
							: 'border-[var(--border-primary)]'}"
					>
						{#if guest.image}
							<img src={guest.image} alt="" class="w-12 h-12 rounded-lg object-cover object-top flex-shrink-0 bg-[var(--bg-tertiary)]" />
						{:else}
							<div class="w-12 h-12 rounded-lg flex-shrink-0 bg-[var(--bg-tertiary)] flex items-center justify-center text-[var(--text-muted)]">
								{guest.name.charAt(0)}
							</div>
						{/if}
						<p class="font-semibold text-[var(--text-primary)] truncate flex-1">{guest.name}</p>
						<span class="text-sm {on ? 'text-[var(--success)]' : 'text-[var(--text-muted)]'}">{on ? '✓ Invited' : 'Invite'}</span>
					</button>
				{/each}
			</div>

			<div class="flex items-center justify-end gap-2 mt-5">
				<button
					type="button"
					onclick={close}
					class="px-4 py-2 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] rounded-xl transition"
				>
					Cancel
				</button>
				<button
					type="button"
					disabled={picked.length === 0 || money < cost}
					onclick={() => {
						show = false;
						onThrow(picked);
					}}
					class={PRIMARY_BUTTON}
				>
					{picked.length === 0 ? 'Invite someone' : money < cost ? `Drinks: ${formatMoney(cost)}, too much` : `Throw it · ${formatMoney(cost)}`}
				</button>
			</div>
		</div>
	</div>
{/if}

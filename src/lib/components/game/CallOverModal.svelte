<script lang="ts">
	import { TRAVEL_HOURS } from '$lib/game/city';

	/**
	 * Who to call over to where you are: the people in your phone. Same shell
	 * as SleepModal, a row per person; whoever is already here is greyed.
	 */
	let {
		show = $bindable(false),
		placeName,
		contacts,
		onCall
	}: {
		show: boolean;
		placeName: string;
		contacts: { characterId: number; name: string; image: string | null; place: string; fromApp?: boolean; nearby: boolean }[];
		onCall: (characterId: number, name: string) => void;
	} = $props();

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
		aria-labelledby="call-over-title"
		tabindex="-1"
	>
		<div
			class="bg-[var(--bg-secondary)] rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-[var(--border-primary)] max-h-[90vh] flex flex-col"
		>
			<h3 id="call-over-title" class="text-xl font-bold text-[var(--text-primary)]">Call someone over</h3>
			<p class="text-sm text-[var(--text-secondary)] mt-1">
				Ask them to meet you at {placeName}. You wait {TRAVEL_HOURS}
				{TRAVEL_HOURS === 1 ? 'hour' : 'hours'} while they get here.
			</p>

			<div class="space-y-3 mt-5 overflow-y-auto">
				{#each contacts as contact (contact.characterId)}
					<button
						type="button"
						onclick={() => {
							show = false;
							onCall(contact.characterId, contact.name);
						}}
						disabled={contact.nearby}
						class="w-full flex items-center gap-4 p-2 pr-4 text-left rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] transition hover:border-[var(--accent-primary)] disabled:hover:border-[var(--border-primary)] disabled:cursor-not-allowed {contact.nearby
							? 'opacity-50'
							: ''}"
					>
						{#if contact.image}
							<img
								src={contact.image}
								alt=""
								class="w-12 h-12 rounded-lg object-cover object-top flex-shrink-0 bg-[var(--bg-tertiary)]"
							/>
						{:else}
							<div
								class="w-12 h-12 rounded-lg flex-shrink-0 bg-[var(--bg-tertiary)] flex items-center justify-center text-[var(--text-muted)]"
							>
								{contact.name.charAt(0)}
							</div>
						{/if}
						<div class="min-w-0 flex-1">
							<p class="font-semibold text-[var(--text-primary)] truncate">{contact.name}</p>
							<p class="text-xs mt-1 text-[var(--text-muted)] truncate">
								{contact.nearby ? 'Here with you' : `${contact.fromApp ? 'Matched on' : 'Met at'} ${contact.place}`}
							</p>
						</div>
					</button>
				{/each}
			</div>

			<div class="flex justify-end mt-5">
				<button
					type="button"
					onclick={close}
					class="px-4 py-2 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] rounded-xl transition"
				>
					Cancel
				</button>
			</div>
		</div>
	</div>
{/if}

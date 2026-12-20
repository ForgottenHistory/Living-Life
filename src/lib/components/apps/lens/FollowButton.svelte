<script lang="ts">
	import { getLens, type LensAccountView } from './shared';

	/**
	 * Follow / Following / Follow back for someone not in your phone; contacts
	 * just say Friends (you follow each other without asking).
	 */
	let { account, wide = false }: { account: LensAccountView; wide?: boolean } = $props();

	const lens = getLens();
	let key = $derived(`follow:${account.characterId}`);
</script>

{#if account.isContact}
	<span class="px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap flex-shrink-0 bg-[var(--bg-tertiary)] text-[var(--text-secondary)] text-center {wide ? 'flex-1' : ''}">
		{account.closeness ?? 'In your phone'}
	</span>
{:else}
	<button
		type="button"
		class="px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap flex-shrink-0 transition disabled:opacity-50 {wide ? 'flex-1' : ''} {account.youFollow
			? 'bg-[var(--bg-tertiary)] text-[var(--text-primary)] border border-[var(--border-primary)] hover:border-[var(--border-secondary)]'
			: 'bg-[var(--accent-primary)] text-[var(--on-accent)] hover:opacity-90'}"
		disabled={lens.busy() !== null}
		onclick={() => lens.run(key, 'follow', { characterId: account.characterId })}
	>
		{lens.busy() === key ? '…' : account.youFollow ? 'Following' : account.followsYou ? 'Follow back' : 'Follow'}
	</button>
{/if}

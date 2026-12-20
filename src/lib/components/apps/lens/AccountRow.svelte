<script lang="ts">
	import Avatar from './Avatar.svelte';
	import FollowButton from './FollowButton.svelte';
	import { countLabel, getLens, type LensAccountView } from './shared';

	/** Someone's account in a list: portrait, name and handle, a line about them, and Follow. */
	let { account, line = null }: { account: LensAccountView; line?: string | null } = $props();

	const lens = getLens();
</script>

<div class="flex items-center gap-3 px-4 py-3">
	<button type="button" class="flex items-center gap-3 min-w-0 flex-1 text-left" onclick={() => lens.openProfile(account.characterId)}>
		<Avatar image={account.image} name={account.name} size="w-11 h-11" />
		<div class="min-w-0">
			<p class="text-sm font-semibold text-[var(--text-primary)] truncate">{account.name}</p>
			<p class="text-xs text-[var(--text-muted)] truncate">
				{account.handle} · {countLabel(account.followers)} followers{account.followsYou && !account.isContact ? ' · Follows you' : ''}
			</p>
			{#if line}
				<p class="text-xs text-[var(--text-secondary)] line-clamp-1">{line}</p>
			{/if}
		</div>
	</button>
	<FollowButton {account} />
</div>

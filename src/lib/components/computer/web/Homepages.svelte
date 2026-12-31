<script lang="ts">
	import { getBrowser } from './context';

	/** Everyone's free page: the people you know, and a few strangers that change by the day. */
	interface Resident {
		address: string;
		name: string;
		image: string | null;
		been: boolean;
	}
	let { data }: { data: { known: Resident[]; today: Resident[] } } = $props();
	const browser = getBrowser();
</script>

{#snippet faces(people: Resident[])}
	<div class="grid grid-cols-3 @xl:grid-cols-4 @3xl:grid-cols-5 gap-3">
		{#each people as p (p.address)}
			<button type="button" class="web-panel !p-2 text-center space-y-1.5" onclick={() => browser.go(p.address)}>
				{#if p.image}
					<img src={p.image} alt="" class="w-full aspect-square object-cover object-top" />
				{:else}
					<span class="w-full aspect-square inline-flex items-center justify-center text-3xl font-bold bg-[var(--w-bg)]">{p.name.slice(0, 1)}</span>
				{/if}
				<span class="block text-sm font-bold break-words text-[var(--w-link)] underline">{p.name}</span>
			</button>
		{/each}
	</div>
{/snippet}

{#if data.known.length > 0}
	<h2 class="web-h1">People you know</h2>
	{@render faces(data.known)}
{/if}
<h2 class="web-h1">Pages of the day</h2>
{#if data.today.length > 0}{@render faces(data.today)}{:else}<p class="web-dim text-center">Nobody new today.</p>{/if}

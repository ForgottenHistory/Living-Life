<script lang="ts">
	import { STATIONS, play, radio, setVolume, stop } from './stations.svelte';

	/** Basement Radio's dial. */
</script>

<div class="space-y-3">
	{#each STATIONS as s (s.id)}
		{@const on = radio.station === s.id}
		<div class="web-panel flex items-center gap-4">
			<button type="button" class="web-btn !w-12 !h-12 !p-0 text-lg flex-shrink-0" aria-label={on ? `Stop ${s.name}` : `Play ${s.name}`} onclick={() => (on ? stop() : play(s.id))}>{on ? '■' : '▶'}</button>
			<div class="min-w-0">
				<p class="font-bold text-lg leading-tight">{s.name}</p>
				<p class="web-dim">{on ? 'On air' : s.about}</p>
			</div>
		</div>
	{/each}
	<label class="flex items-center gap-3">
		Volume
		<input type="range" min="0" max="1" step="0.05" value={radio.volume} oninput={(e) => setVolume(Number(e.currentTarget.value))} class="flex-1 accent-[var(--w-accent)]" />
	</label>
</div>

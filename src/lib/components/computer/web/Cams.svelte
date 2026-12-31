<script lang="ts">
	/** CityCams: the places' own pictures, as they look at this hour. Camera 13 is dead, except between two and four. */
	interface Cam {
		id: string;
		name: string;
		image: string | null;
		open: boolean;
		now: string;
	}
	let { data }: { data: { cams: Cam[]; bus: boolean } } = $props();

	// Camera 13 is where it's always been: after the twelfth
	let list = $derived([...data.cams.slice(0, 12), null, ...data.cams.slice(12)]);
	let at = $state(1);
	let cam = $derived(list[at]);
</script>

<div class="web-cam" role="img" aria-label={cam ? cam.name : 'Depot Road'}>
	<span class="web-cam-label left-2 top-2">CAM {String(at + 1).padStart(2, '0')} · {cam ? cam.name : 'Depot Road'}</span>
	{#if cam}
		<span class="web-cam-label right-2 top-2">● LIVE</span>
		{#key cam.image}<img src={cam.image} alt="" onerror={(e) => ((e.currentTarget as HTMLImageElement).style.display = 'none')} />{/key}
	{:else if data.bus}
		<svg viewBox="0 0 320 180" class="w-full h-full" aria-hidden="true">
			<rect width="320" height="180" fill="var(--w-bg)" />
			<path d="M0 142h320v38H0z" fill="var(--w-panel)" />
			<path d="M34 142V46m0 0h14" stroke="var(--w-dim)" stroke-width="3" fill="none" />
			<circle cx="34" cy="42" r="9" fill="none" stroke="var(--w-dim)" stroke-width="3" />
			<path d="M96 150l-60 26h150l-46-26z" fill="var(--w-accent)" opacity="0.16" />
			<rect x="92" y="34" width="176" height="112" rx="10" fill="var(--w-panel)" stroke="var(--w-dim)" stroke-width="2" />
			<rect x="106" y="42" width="148" height="20" rx="3" fill="var(--w-bg)" stroke="var(--w-line)" />
			<text x="180" y="57" text-anchor="middle" font-family="Courier New, monospace" font-weight="700" font-size="15" fill="var(--w-link)">laststop.city</text>
			<rect x="104" y="68" width="74" height="42" rx="4" fill="var(--w-accent)" opacity="0.5" />
			<rect x="184" y="68" width="74" height="42" rx="4" fill="var(--w-accent)" opacity="0.5" />
			<path d="M214 110V92a8 8 0 0116 0v18z" fill="var(--w-bg)" />
			<circle cx="222" cy="80" r="7" fill="var(--w-bg)" />
			<circle cx="112" cy="128" r="8" fill="var(--w-link)" /><circle cx="248" cy="128" r="8" fill="var(--w-link)" />
			<rect x="106" y="144" width="26" height="12" fill="var(--w-bg)" /><rect x="228" y="144" width="26" height="12" fill="var(--w-bg)" />
		</svg>
	{:else}
		<div class="absolute inset-0 web-snow"></div>
		<div class="absolute inset-0 flex items-center justify-center"><span class="web-cam-label !static text-lg">NO SIGNAL</span></div>
	{/if}
</div>
<p class="min-h-12">
	{#if cam}{cam.now}{:else if data.bus}A bus, with its lights on. There's somebody at the wheel. There's no number, just something on the front.{:else}Depot Road. Nothing here at this hour.{/if}
</p>
<div class="flex flex-wrap gap-2" role="group" aria-label="Cameras">
	{#each list as c, i (i)}
		<button type="button" class="web-btn !px-3 !py-1.5 {at === i ? '' : 'web-btn-alt'}" aria-pressed={at === i} title={c ? c.name : 'Depot Road'} onclick={() => (at = i)}>
			{String(i + 1).padStart(2, '0')}
			<span class="font-normal hidden @2xl:inline">{c ? c.name : 'Depot Road'}</span>
		</button>
	{/each}
</div>

<script lang="ts">
	import type { HackNodeView, NodeKind } from '$lib/game/hacking';

	/** The network: machines and what leads where. Click one you can reach to go for it. */
	let { nodes, at, target, busy, onConnect }: { nodes: HackNodeView[]; at: string | null; target: string | null; busy: boolean; onConnect: (id: string) => void } = $props();

	const ICONS: Record<NodeKind, string> = {
		router: 'M5 14h14a2 2 0 012 2v2a2 2 0 01-2 2H5a2 2 0 01-2-2v-2a2 2 0 012-2zM7 17h.01M11 17h.01M12 14V9M8.5 8a5 5 0 017 0M6 5.500a8.500 8.500 0 0112 0',
		phone: 'M8 3h8a2 2 0 012 2v14a2 2 0 01-2 2H8a2 2 0 01-2-2V5a2 2 0 012-2zM11 18h2',
		laptop: 'M5 5h14a1 1 0 011 1v9H4V6a1 1 0 011-1zM2 18h20',
		cloud: 'M7 18a4 4 0 01-.500-7.970A6 6 0 0118 9.500 4.300 4.300 0 0117.500 18H7z',
		bank: 'M3 10l9-6 9 6H3zM5 10v8M10 10v8M14 10v8M19 10v8M3 20h18',
		token: 'M12 3l7 3v5c0 4.500-3 8.200-7 10-4-1.800-7-5.500-7-10V6l7-3zM9.500 12l2 2 3.500-4',
		server: 'M4 5h16v5H4zM4 14h16v5H4zM7 7.500h.01M7 16.500h.01',
		mail: 'M4 6h16v12H4zM4 7l8 6 8-6',
		cameras: 'M3 8l13-3 1.500 6-13 3zM17 7l3 1v3l-2 .5M8 13v5H4',
		oldphone: 'M8 3h8a2 2 0 012 2v14a2 2 0 01-2 2H8a2 2 0 01-2-2V5a2 2 0 012-2zM9 6h6v5H9zM9 14h.01M12 14h.01M15 14h.01M9 17.500h.01M12 17.500h.01M15 17.500h.01',
		tablet: 'M5 3h14a1 1 0 011 1v16a1 1 0 01-1 1H5a1 1 0 01-1-1V4a1 1 0 011-1zM11 18h2',
		watch: 'M8 7h8a2 2 0 012 2v6a2 2 0 01-2 2H8a2 2 0 01-2-2V9a2 2 0 012-2zM9 7l.5-4h5l.5 4M9 17l.5 4h5l.5-4M12 10v2.500h2',
		console: 'M7 8h10a5 5 0 014.800 6.300l-.6 2.200a2.200 2.200 0 01-3.800.8L15.500 15h-7l-1.900 2.300a2.200 2.200 0 01-3.800-.8l-.6-2.200A5 5 0 017 8zM8 10v3M6.500 11.500h3M15.500 11h.01M17.500 12.500h.01',
		car: 'M5 11l1.600-4.200A2 2 0 018.500 5.500h7a2 2 0 011.900 1.300L19 11M4 11h16a1 1 0 011 1v5H3v-5a1 1 0 011-1zM5 17v2M19 17v2M7 14h.01M17 14h.01',
		home: 'M4 11l8-7 8 7M6 9.500V20h12V9.500M12 12v.01M9.500 15a3.500 3.500 0 015 0',
		nas: 'M6 3h12a1 1 0 011 1v16a1 1 0 01-1 1H6a1 1 0 01-1-1V4a1 1 0 011-1zM8 7h8M8 10h8M12 16.500a1 1 0 100-2 1 1 0 000 2z',
		work: 'M4 8h16v11H4zM9 8V6a1 1 0 011-1h4a1 1 0 011 1v2M4 13h16M12 12v2',
		room: 'M6 3h12v18H6zM14.500 12h.01M3 21h18'
	};
	const nodeOf = (id: string) => nodes.find((n) => n.id === id);
	let links = $derived(
		nodes.flatMap((from) => from.links.flatMap((id) => {
			const to = nodeOf(id);
			return to ? [{ key: `${from.id}-${id}`, from, to, live: from.open && to.open, near: from.open }] : [];
		}))
	);
</script>

<div class="relative w-full h-full min-h-64 overflow-hidden">
	<div class="hack-sweep absolute inset-y-0 w-[30%] pointer-events-none"></div>
	<svg class="absolute inset-0 w-full h-full" aria-hidden="true">
		{#if nodes[0]}
			<line x1="0%" y1="{nodes[0].y}%" x2="{nodes[0].x}%" y2="{nodes[0].y}%" stroke="var(--hack-green)" stroke-width="1.5" class="hack-flow" />
		{/if}
		{#each links as link (link.key)}
			<line
				x1="{link.from.x}%"
				y1="{link.from.y}%"
				x2="{link.to.x}%"
				y2="{link.to.y}%"
				stroke={link.live ? 'var(--hack-green)' : link.near ? 'var(--hack-dim)' : 'var(--hack-line)'}
				stroke-width={link.live ? 2 : 1.5}
				stroke-dasharray={link.live ? undefined : '3 6'}
				class={link.live ? 'hack-flow' : ''}
			/>
		{/each}
	</svg>
	{#each nodes as node (node.id)}
		<button
			type="button"
			disabled={!node.near || busy}
			onclick={() => onConnect(node.id)}
			class="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-1.5 group"
			style="left: {node.x}%; top: {node.y}%"
			aria-label="{node.label}{node.near ? (node.open ? ', open' : ', locked') : ''}"
		>
			<span
				class="relative w-14 h-14 rounded-lg border-2 flex items-center justify-center transition {node.open
					? 'bg-[var(--hack-green)] text-[var(--hack-ink)] border-[var(--hack-green)]'
					: node.id === target
						? 'bg-[var(--hack-bg)] text-[var(--hack-amber)] border-[var(--hack-amber)] hack-pulse'
						: node.near
							? 'bg-[var(--hack-bg)] text-[var(--hack-green)] border-[var(--hack-green)]/70 group-hover:bg-[var(--hack-green)]/20'
							: 'bg-[var(--hack-bg)] text-[var(--hack-dim)] border-dashed border-[var(--hack-line)]'}"
			>
				{#if node.near}
					<svg class="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={ICONS[node.kind]} /></svg>
				{:else}
					<span class="text-xl">?</span>
				{/if}
				{#if node.id === at}
					<span class="absolute -inset-1.5 rounded-xl border-2 border-[var(--hack-cyan)] hack-pulse"></span>
				{/if}
				{#if node.near && !node.open}
					<svg class="absolute -right-2 -top-2 w-5 h-5 p-0.5 rounded-full bg-[var(--hack-bg)] text-[var(--hack-amber)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 017 0v3" /></svg>
				{/if}
			</span>
			<span class="text-[0.7rem] leading-tight text-center whitespace-nowrap px-1 rounded bg-[var(--hack-bg)]/80 {node.open ? 'hack-green' : node.near ? '' : 'hack-dim'}">
				{node.label}
				{#if node.near}<span class="block text-[0.62rem] hack-dim tabular-nums">{node.host}</span>{/if}
			</span>
		</button>
	{/each}
</div>

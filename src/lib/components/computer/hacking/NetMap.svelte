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
		cameras: 'M3 8l13-3 1.500 6-13 3zM17 7l3 1v3l-2 .5M8 13v5H4'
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

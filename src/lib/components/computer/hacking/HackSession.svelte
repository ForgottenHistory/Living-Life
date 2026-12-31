<script lang="ts">
	import { onMount, tick as rendered } from 'svelte';
	import {
		LOCK_LABEL,
		SIPHON_SHARES,
		TIER_LABEL,
		WATCHDOG_MS,
		jobMs,
		traceAt,
		type HackLine,
		type HackStep,
		type HackView,
		type SupplyId
	} from '$lib/game/hacking';
	import { getSlip } from '$lib/game/hackOpenings';
	import BreachLock from './BreachLock.svelte';
	import CircuitLock from './CircuitLock.svelte';
	import EchoLock from './EchoLock.svelte';
	import HitBack from './HitBack.svelte';
	import NetMap from './NetMap.svelte';
	import PasswordLock from './PasswordLock.svelte';
	import PatrolLock from './PatrolLock.svelte';
	import SignalLock from './SignalLock.svelte';
	import SpinLock from './SpinLock.svelte';
	import TripwireLock from './TripwireLock.svelte';
	import { alert, bad, connect as dial, good, hangUp, pulse, tick, traced as caught } from './sounds.svelte';

	/**
	 * A hack under way: the network and its locks on one side, a real terminal
	 * on the other (everything can be typed or clicked), and the trace running
	 * over both. The server keeps the state and the clock; this only shows how
	 * far along it is between answers.
	 */
	let {
		gameId,
		initial,
		handle,
		supplies,
		onEnd
	}: {
		gameId: number;
		initial: HackView;
		handle: string;
		supplies: Partial<Record<SupplyId, number>>;
		/** Disconnected, or traced: the app settles it. */
		onEnd: (last: HackView) => void;
	} = $props();

	// svelte-ignore state_referenced_locally
	let view = $state<HackView>(initial);
	// svelte-ignore state_referenced_locally
	let stock = $state({ ...supplies });
	/** The server's clock as ours: when we connected, by this one. */
	// svelte-ignore state_referenced_locally
	let startedAt = performance.now() - initial.elapsed;
	// svelte-ignore state_referenced_locally
	let elapsed = $state(initial.elapsed);
	let ended = $state<'traced' | 'out' | null>(null);
	let sending = $state(false);
	/** Something copying, with how far along it is. */
	let job = $state<{ label: string; from: number; ms: number } | null>(null);

	let trace = $derived(ended === 'traced' ? 100 : traceAt(view, elapsed));
	let level = $derived<'green' | 'amber' | 'red'>(trace >= 75 ? 'red' : trace >= 45 ? 'amber' : 'green');
	let secondsLeft = $derived(Math.max(0, Math.ceil(((100 - trace) / 100) * (view.limitMs / 1000))));
	let here = $derived(view.nodes.find((n) => n.id === view.at) ?? null);
	let dog = $derived(view.dogs.find((d) => !d.killed && elapsed >= d.at && elapsed < d.at + WATCHDOG_MS) ?? null);
	let locked = $derived(view.lock ? (view.nodes.find((n) => n.id === view.lock!.nodeId) ?? null) : null);
	let idle = $derived(!sending && !job && !ended && !view.attack);

	// ---- The terminal

	interface Line {
		text: string;
		tone: HackLine['tone'] | 'in';
	}
	let lines = $state<Line[]>([]);
	let input = $state('');
	let history: string[] = [];
	let back = 0;
	let scroller = $state<HTMLDivElement | null>(null);
	let field = $state<HTMLInputElement | null>(null);

	function say(text: string, tone: Line['tone'] = 'plain') {
		lines.push({ text, tone });
		rendered().then(() => scroller?.scrollTo({ top: scroller.scrollHeight }));
	}

	/** One step, sent; what came of it, said. True when it went through. */
	async function send(step: HackStep): Promise<boolean> {
		// One at a time: killing a watchdog and finishing a lock can come together
		while (sending) await new Promise((resolve) => setTimeout(resolve, 40));
		if (ended) return false;
		sending = true;
		try {
			const response = await fetch(`/api/games/${gameId}/computer/hack/step`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(step)
			});
			const result = await response.json().catch(() => ({}));
			if (!response.ok) {
				say(result.error ?? 'line noise: try again', 'bad');
				bad();
				return false;
			}
			view = result.session;
			startedAt = performance.now() - view.elapsed;
			for (const line of result.lines as HackLine[]) say(line.text, line.tone);
			const failed = (result.lines as HackLine[]).some((l) => l.tone === 'bad');
			if (failed) bad();
			else if ((result.lines as HackLine[]).some((l) => l.tone === 'good')) good();
			if (result.traced) end('traced');
			return !failed;
		} catch {
			say('connection lost: try again', 'bad');
			return false;
		} finally {
			sending = false;
		}
	}

	/** Something that takes a moment: the bar runs, then it's done. */
	async function run(label: string, ms: number, step: HackStep): Promise<boolean> {
		if (!idle) return false;
		say(label);
		job = { label, from: performance.now(), ms };
		await new Promise((resolve) => setTimeout(resolve, ms));
		job = null;
		return ended ? false : send(step);
	}

	async function go(id: string) {
		if (!idle) return;
		dial();
		await send({ do: 'connect', node: id });
	}
	/** Counts answers sent, so a lock comes back fresh, even the same one after a lost connection. */
	let attempt = $state(0);
	async function answer(step: HackStep) {
		await send(step);
		attempt++;
	}
	const grab = (file: { id: string; name: string; size: number }) => run(`copying ${file.name}…`, jobMs.file(file.size, view.power), { do: 'grab', file: file.id });
	const siphon = (share: number) => run(`moving ${share}%…`, jobMs.siphon(view.power), { do: 'siphon', share });
	const wipe = () => run('wiping logs…', jobMs.wipe(view.power), { do: 'wipe' });
	const doJob = () => run(`${view.job}…`, jobMs.objective(view.power), { do: 'job' });
	async function leech() {
		if ((stock.leech ?? 0) <= 0) return say('leech: you have none', 'bad');
		if (await run('attaching leech…', jobMs.leech(view.power), { do: 'leech' })) spend('leech');
	}
	async function use(id: 'smoke' | 'zeroday' | 'eject') {
		if (sending || ended || (id === 'zeroday' && view.attack)) return;
		if ((stock[id] ?? 0) <= 0) return say(`${id}: you have none`, 'bad');
		if (await send({ do: id })) spend(id);
	}
	const spend = (id: SupplyId) => {
		if (!view.practice) stock[id] = (stock[id] ?? 1) - 1;
	};
	const kill = (pid: number) => send({ do: 'kill', pid });

	function end(how: 'traced' | 'out') {
		if (ended) return;
		ended = how;
		if (how === 'traced') {
			caught();
			say('');
			say('*** TRACED ***', 'bad');
			setTimeout(() => onEnd(view), 2400);
		} else {
			hangUp();
			say('line closed.', 'good');
			setTimeout(() => onEnd(view), 700);
		}
	}

	const byName = (word: string) =>
		view.nodes.find((n) => n.near && (n.host === word || n.id === word || n.label.toLowerCase() === word)) ??
		view.nodes.find((n) => n.near && (n.label.toLowerCase().includes(word) || n.host.endsWith(`.${word}`)));

	const HELP: [string, string][] = [
		['scan', 'machines you can reach'],
		['connect <name>', 'go for a machine'],
		['ls', "what's on this one"],
		['get <file|all>', 'copy a file'],
		['siphon <10|25|50|100>', 'take a share of the account'],
		['leech', 'leave one on the account'],
		['job', "do what you're paid for"],
		['wipe', 'clean the logs: they notice half as often'],
		['smoke / zeroday', 'use one'],
		['kill <pid>', 'stop a watchdog'],
		['exit', 'get out with what you have']
	];

	async function command(raw: string) {
		const [name, ...rest] = raw.toLowerCase().split(/\s+/);
		const arg = rest.join(' ');
		// With a password up, a word is a guess
		if (view.lock?.lock.kind === 'password' && !arg && view.lock.lock.words.includes(raw.toUpperCase())) return send({ do: 'guess', word: raw });
		switch (name) {
			case 'help':
				for (const [what, does] of HELP) say(`  ${what.padEnd(22)} ${does}`);
				return;
			case 'scan':
				for (const n of view.nodes) say(n.near ? `  ${n.host.padEnd(15)} ${n.label.padEnd(20)} ${n.open ? 'open' : LOCK_LABEL[n.lock].toLowerCase()}` : '  ???');
				return;
			case 'ls':
				return list();
			case 'clear':
				lines = [];
				return;
			case 'exit':
			case 'disconnect':
			case 'quit':
				return end('out');
			case 'kill':
				return kill(Number(arg));
			case 'smoke':
			case 'zeroday':
				return use(name);
		}
		if (view.attack) return say('they are in your computer: throw them out first', 'bad');
		if (!idle) return say('busy: wait for it', 'bad');
		switch (name) {
			case 'connect':
			case 'ssh':
			case 'cd': {
				const node = arg ? byName(arg) : undefined;
				return node ? go(node.id) : say(`${name}: no route to ${arg || 'nothing'}`, 'bad');
			}
			case 'back':
				return send({ do: 'back' });
			case 'get':
			case 'download':
			case 'cp': {
				const files = (here?.files ?? []).filter((f) => !f.taken && (arg === 'all' || (arg !== '' && f.name.toLowerCase().startsWith(arg))));
				if (files.length === 0) return say(`${name}: no such file`, 'bad');
				for (const file of files) if (!(await grab(file))) return;
				return;
			}
			case 'siphon': {
				const share = parseInt(arg);
				if (!(SIPHON_SHARES as readonly number[]).includes(share)) return say(`siphon: take ${SIPHON_SHARES.join(', ')} percent`, 'bad');
				if (here?.kind !== 'bank') return say('siphon: no account here', 'bad');
				return siphon(share);
			}
			case 'leech':
				return leech();
			case 'wipe':
				return here && !view.wiped ? wipe() : say(here ? 'wipe: already clean' : 'wipe: connect to a machine first', 'bad');
			case 'job':
			case 'run':
				return here?.objective && !view.loot.objective ? doJob() : say('job: nothing to do here', 'bad');
			default:
				say(`${name}: command not found. Try help`, 'bad');
		}
	}

	function list() {
		if (!here) return say('ls: connect to a machine first', 'bad');
		if (here.files.length === 0 && here.balance === null && !here.objective) say('  nothing here but the way on');
		for (const f of here.files) say(`  ${f.name.padEnd(30)} ${String(f.size).padStart(3)} MB${f.taken ? '  copied' : ''}`);
		if (here.balance !== null) say(`  balance ${here.balance.toLocaleString('en-US')}`);
		if (here.objective) say(`  JOB: ${view.job}${view.loot.objective ? '  done' : ''}`);
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const raw = input.trim();
		input = '';
		if (!raw || ended) return;
		say(`${handle}@${here?.host ?? 'blackout'}:~$ ${raw}`, 'in');
		history.push(raw);
		back = 0;
		await command(raw);
	}

	/** What tab finishes: a command, a machine, a file, a candidate password. */
	function complete() {
		const words = input.split(/\s+/);
		const last = words[words.length - 1].toLowerCase();
		if (!last) return;
		const options =
			words.length === 1
				? [
						...(view.lock?.lock.kind === 'password' ? view.lock.lock.words : []),
						...HELP.flatMap(([w]) => w.replace(/<.*>/, '').split('/').map((x) => x.trim())),
						'disconnect',
						'back'
					]
				: [...view.nodes.filter((n) => n.near).flatMap((n) => [n.id, n.host]), ...(here?.files.map((f) => f.name) ?? []), ...(dog ? [String(dog.pid)] : [])];
		const found = options.find((o) => o.toLowerCase().startsWith(last));
		if (found) input = [...words.slice(0, -1), found].join(' ');
	}

	function onField(event: KeyboardEvent) {
		if (event.key === 'Tab') {
			event.preventDefault();
			complete();
		} else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
			event.preventDefault();
			back = Math.max(0, Math.min(history.length, back + (event.key === 'ArrowUp' ? 1 : -1)));
			input = back === 0 ? '' : history[history.length - back];
		} else if (event.key.length === 1) tick();
	}

	/** Typing anywhere lands in the terminal, so a watchdog can be killed mid-puzzle. */
	function onKey(event: KeyboardEvent) {
		if (event.key.length !== 1 || event.key === ' ' || event.ctrlKey || event.metaKey || event.altKey || ended || view.attack) return;
		if ((event.target as Element).closest?.('input:not([type="range"]), textarea, [contenteditable]')) return;
		field?.focus();
	}

	// ---- The clock

	const warned: number[] = [];
	const bitten: number[] = [];
	const marks: number[] = [];
	onMount(() => {
		say(`${view.name}`, 'good');
		say(`security: ${TIER_LABEL[view.tier].toLowerCase()} · ${view.nodes.length} machines`);
		if (view.job) say(`job: ${view.job}`, 'good');
		const slip = getSlip(view.slip);
		if (slip && view.elapsed <= 2000) say(slip.line, 'good');
		say(view.elapsed > 2000 ? 'line re-established. the trace never stopped.' : 'line open. they start looking now. type help, or click the map.');
		let nextPulse = 0;
		const timer = setInterval(() => {
			if (ended) return;
			elapsed = performance.now() - startedAt;
			if (dog && !warned.includes(dog.pid)) {
				warned.push(dog.pid);
				alert();
				say(`!! watchdog ${dog.pid} has picked up your scent: kill ${dog.pid}`, 'bad');
			}
			for (const d of view.dogs) {
				if (!d.killed && elapsed >= d.at + WATCHDOG_MS && !bitten.includes(d.pid)) {
					bitten.push(d.pid);
					if (warned.includes(d.pid)) say(`watchdog ${d.pid} told them where you are`, 'bad');
				}
			}
			for (const at of [50, 80]) {
				if (trace >= at && !marks.includes(at)) {
					marks.push(at);
					say(at === 50 ? 'trace at 50%. they know the country.' : 'trace at 80%. they know the street. GET OUT', 'bad');
				}
			}
			if (trace >= 40 && performance.now() >= nextPulse) {
				pulse(trace);
				nextPulse = performance.now() + Math.max(220, 1500 - trace * 13);
			}
			// The server has the last word on it
			if (trace >= 100 && !sending) send({ do: 'back' });
		}, 100);
		return () => clearInterval(timer);
	});

	const TONE: Record<Line['tone'], string> = { in: 'text-[var(--hack-text)]', plain: 'hack-dim', good: 'hack-green', bad: 'hack-red' };
	const BAR = { green: 'bg-[var(--hack-green)]', amber: 'bg-[var(--hack-amber)]', red: 'bg-[var(--hack-red)]' } as const;
	const TEXT = { green: 'hack-green', amber: 'hack-amber', red: 'hack-red' } as const;
	let jobShare = $derived(job ? Math.max(0, Math.min(1, (startedAt + elapsed - job.from) / job.ms)) : 0);
</script>

<svelte:window onkeydown={onKey} />

<div class="@container h-full flex flex-col {level === 'red' ? 'hack-alarm' : ''}">
	<!-- The trace -->
	<div class="flex items-center gap-4 px-4 py-2.5 border-b border-[var(--hack-line)]">
		<div class="min-w-0">
			<p class="hack-heading">Connected to</p>
			<p class="font-bold hack-green truncate">{view.name}</p>
		</div>
		<div class="flex-1 min-w-24">
			<div class="flex justify-between text-xs mb-1">
				<span class="hack-heading">Trace</span>
				<span class="tabular-nums font-bold {TEXT[level]}">{Math.floor(trace)}%{view.practice ? '' : ` · about ${secondsLeft}s`}</span>
			</div>
			<div class="h-3 rounded-sm bg-[var(--hack-line)]/60 overflow-hidden" role="progressbar" aria-label="Trace" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.floor(trace)}>
				<div class="h-full {BAR[level]}" style="width: {trace}%"></div>
			</div>
		</div>
		<div class="text-xs text-right hidden @2xl:block">
			<p class="hack-heading">On you</p>
			<p class="tabular-nums">{view.loot.money.toLocaleString('en-US')} VEIL · {view.loot.files.length} file{view.loot.files.length === 1 ? '' : 's'}</p>
		</div>
		<button type="button" class="hack-btn-alt hack-btn-danger" onclick={() => end('out')} disabled={ended !== null || sending}>Disconnect</button>
	</div>

	<div class="relative flex-1 min-h-0 flex flex-col @4xl:flex-row">
		{#if view.attack && !ended}
			{#key view.attack.at}
				<HitBack attack={view.attack} tier={view.tier} {elapsed} ejects={stock.eject ?? 0} onEject={() => use('eject')} onDone={(won) => send({ do: 'defend', won })} />
			{/key}
		{/if}
		<!-- The network, or the lock you're at -->
		<div class="relative flex-1 min-h-72 min-w-0 border-b @4xl:border-b-0 @4xl:border-r border-[var(--hack-line)] overflow-y-auto">
			{#if view.lock && locked}
				<div class="min-h-full p-3 @4xl:p-5 flex flex-col gap-3 @4xl:gap-5">
					<div class="flex items-center gap-3">
						<button type="button" class="hack-btn-alt" disabled={!idle} onclick={() => send({ do: 'back' })}>← Map</button>
						<div class="min-w-0 flex-1">
							<p class="font-bold hack-amber truncate">{locked.label}</p>
							<p class="text-xs hack-dim">{LOCK_LABEL[view.lock.lock.kind]} · {locked.host}</p>
						</div>
						{#if (stock.zeroday ?? 0) > 0}
							<button type="button" class="hack-btn-alt" disabled={!idle} onclick={() => use('zeroday')}>Zero-day ×{stock.zeroday}</button>
						{/if}
					</div>
					<div class="flex-1 flex items-center justify-center">
						{#if view.lock.lock.kind === 'password'}
							<PasswordLock lock={view.lock.lock} busy={!idle} onGuess={(word) => send({ do: 'guess', word })} />
						{:else if view.lock.lock.kind === 'signal' || view.lock.lock.kind === 'tripwire' || view.lock.lock.kind === 'spin' || view.lock.lock.kind === 'patrol'}
							{#key view.lock.nodeId}
								{#if view.lock.lock.kind === 'signal'}
									<SignalLock lock={view.lock.lock} busy={!idle} onTune={(wave) => send({ do: 'tune', wave })} />
								{:else if view.lock.lock.kind === 'tripwire'}
									<TripwireLock lock={view.lock.lock} busy={!idle} onTread={(square) => send({ do: 'tread', square })} />
								{:else if view.lock.lock.kind === 'patrol'}
									<PatrolLock lock={view.lock.lock} busy={!idle} onCross={(through) => send({ do: 'cross', through })} />
								{:else}
									<SpinLock lock={view.lock.lock} busy={!idle} onStop={(angle) => send({ do: 'spin', angle })} />
								{/if}
							{/key}
						{:else}
							{#key `${JSON.stringify(view.lock.lock)}:${attempt}`}
								{#if view.lock.lock.kind === 'breach'}
									<BreachLock lock={view.lock.lock} onSubmit={(path) => answer({ do: 'breach', path })} />
								{:else if view.lock.lock.kind === 'circuit'}
									<CircuitLock lock={view.lock.lock} onRoute={(turns) => answer({ do: 'route', turns })} />
								{:else}
									<EchoLock lock={view.lock.lock} onPlay={(pads) => answer({ do: 'echo', pads })} />
								{/if}
							{/key}
						{/if}
					</div>
				</div>
			{:else}
				<NetMap nodes={view.nodes} at={view.at} target={view.lock?.nodeId ?? null} busy={!idle} onConnect={go} />
			{/if}

			{#if ended === 'traced'}
				<div class="absolute inset-0 z-30 flex items-center justify-center bg-[var(--hack-red)]/20 backdrop-blur-sm" role="alert">
					<p class="hack-glitch hack-red hack-glow text-6xl font-black tracking-widest" data-text="TRACED">TRACED</p>
				</div>
			{/if}
		</div>

		<!-- The terminal -->
		<div class="@4xl:w-[42%] {view.lock ? 'h-36' : 'h-72'} @4xl:h-auto flex flex-col min-h-0">
			{#if dog}
				<button
					type="button"
					onclick={() => dog && kill(dog.pid)}
					disabled={sending}
					class="relative flex items-center gap-3 px-4 py-2 text-left bg-[var(--hack-red)]/15 border-b border-[var(--hack-red)]/60"
				>
					<span class="hack-red font-bold hack-pulse">WATCHDOG {dog.pid}</span>
					<span class="text-xs flex-1">type <span class="font-bold hack-red">kill {dog.pid}</span></span>
					<span class="text-xs tabular-nums hack-red">{Math.ceil((dog.at + WATCHDOG_MS - elapsed) / 1000)}s</span>
					<span class="absolute left-0 bottom-0 h-0.5 bg-[var(--hack-red)]" style="width: {((dog.at + WATCHDOG_MS - elapsed) / WATCHDOG_MS) * 100}%"></span>
				</button>
			{/if}
			<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
			<div bind:this={scroller} class="flex-1 min-h-0 overflow-y-auto px-4 py-3 text-[0.78rem] leading-relaxed cursor-text" onclick={() => field?.focus()}>
				{#each lines as line, i (i)}
					<p class="whitespace-pre-wrap break-words {TONE[line.tone]}">{line.text || ' '}</p>
				{/each}
				{#if job}
					<p class="hack-green tabular-nums whitespace-pre">[{'█'.repeat(Math.floor(jobShare * 24))}{'░'.repeat(24 - Math.floor(jobShare * 24))}] {Math.floor(jobShare * 100)}%</p>
				{/if}
				<form onsubmit={submit} class="flex items-center gap-2">
					<label for="hack-input" class="whitespace-nowrap hack-green">{handle}@{here?.host ?? 'blackout'}:~$</label>
					<!-- svelte-ignore a11y_autofocus -->
					<input
						id="hack-input"
						bind:this={field}
						bind:value={input}
						onkeydown={onField}
						autocomplete="off"
						spellcheck="false"
						autofocus
						class="flex-1 min-w-0 bg-transparent focus:outline-none caret-[var(--hack-green)]"
					/>
				</form>
			</div>

			<!-- What you can do from here, for clicking -->
			<div class="flex flex-wrap gap-1.5 px-4 py-3 border-t border-[var(--hack-line)]">
				{#if here && !view.lock}
					{#each here.files.filter((f) => !f.taken) as file (file.id)}
						<button type="button" class="hack-btn-alt" disabled={!idle} onclick={() => grab(file)}>get {file.name}</button>
					{/each}
					{#if here.balance !== null && view.loot.share === 0}
						<span class="self-center text-xs hack-dim">{here.balance.toLocaleString('en-US')} here:</span>
						{#each SIPHON_SHARES as share (share)}
							<button type="button" class="hack-btn-alt" disabled={!idle} onclick={() => siphon(share)}>siphon {share}%</button>
						{/each}
					{/if}
					{#if here.kind === 'bank' && !view.loot.leech && (stock.leech ?? 0) > 0}
						<button type="button" class="hack-btn-alt" disabled={!idle} onclick={leech}>leech ×{stock.leech}</button>
					{/if}
					{#if here.objective && !view.loot.objective}
						<button type="button" class="hack-btn" disabled={!idle} onclick={doJob}>job: {view.job}</button>
					{/if}
				{/if}
				{#if here && !view.wiped}
					<button type="button" class="hack-btn-alt" disabled={!idle} onclick={wipe}>wipe logs</button>
				{/if}
				{#if (stock.smoke ?? 0) > 0}
					<button type="button" class="hack-btn-alt" disabled={sending || ended !== null} onclick={() => use('smoke')}>smoke ×{stock.smoke}</button>
				{/if}
				{#if !here}
					<span class="self-center text-xs hack-dim">Click a machine on the map to start.</span>
				{/if}
			</div>
		</div>
	</div>
</div>

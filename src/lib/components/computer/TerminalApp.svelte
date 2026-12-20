<script lang="ts">
	import { tick } from 'svelte';
	import type { Game } from '$lib/server/db/schema';
	import { clockLabel, phaseAt } from '$lib/game/clock';
	import { formatMoney } from '$lib/game/money';
	import { SKILLS, levelFor, parseSkills } from '$lib/game/skills';
	import { getHome } from '$lib/game/homes';
	import { jobFor } from '$lib/game/jobs';
	import { profileLines } from '$lib/game/profile';
	import { GIGS, getComputer, gigProblem } from '$lib/game/computer';
	import { skillLevels } from '$lib/game/skills';

	/**
	 * Terminal: a little shell on the home computer. It reads your life back to
	 * you (`whoami`, `money`, `skills`, `news`, …); it changes nothing and
	 * takes no time.
	 */
	let {
		game,
		userName,
		headline,
		onExit
	}: {
		game: Game;
		userName: string;
		headline: string;
		/** `exit` closes the window. */
		onExit: () => void;
	} = $props();

	const handle = $derived(userName.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'you');
	const host = 'home-pc';

	interface Line {
		text: string;
		kind: 'in' | 'out' | 'error';
	}

	let lines = $state<Line[]>([
		{ text: 'Type `help` to see what this can do.', kind: 'out' }
	]);
	let input = $state('');
	let history: string[] = [];
	let back = 0;
	let scroller = $state<HTMLDivElement | null>(null);
	let field = $state<HTMLInputElement | null>(null);

	const COMMANDS: Record<string, { help: string; run: () => string[] }> = {
		help: {
			help: 'what you can type',
			run: () => Object.entries(COMMANDS).map(([name, c]) => `  ${name.padEnd(8)} ${c.help}`)
		},
		whoami: { help: 'what people can tell about you', run: () => profileLines(game, userName) },
		date: {
			help: 'the day and time',
			run: () => [`${clockLabel(game.day, game.hour, game.minute)} · ${phaseAt(game.hour).label} · ${game.cityName}`]
		},
		money: {
			help: 'cash, savings and debt',
			run: () => [
				`cash     ${formatMoney(game.money)}`,
				`savings  ${formatMoney(game.savings)}`,
				`credit   ${formatMoney(game.loanBalance)} owed`,
				...(game.rentOwed > 0 ? [`rent     ${formatMoney(game.rentOwed)} owed`] : [])
			]
		},
		skills: {
			help: 'your skill levels',
			run: () => {
				const xp = parseSkills(game.skills);
				return SKILLS.map((s) => {
					const level = levelFor(xp[s.id] ?? 0);
					return `  ${s.label.padEnd(11)} ${'█'.repeat(level)}${'░'.repeat(10 - level)} ${level}`;
				});
			}
		},
		news: { help: "today's headline", run: () => [headline] },
		gigs: {
			help: 'freelance work you can take',
			run: () => {
				const levels = skillLevels(game.skills);
				const computer = getComputer(game.computerId);
				const open = GIGS.filter((g) => !gigProblem(g, levels, computer));
				return open.length ? open.map((g) => `  ${g.title}`).concat(['Open the Gigs app to take one.']) : ['Nothing you can take yet.'];
			}
		},
		neofetch: {
			help: 'about this computer',
			run: () => {
				const computer = getComputer(game.computerId);
				const job = jobFor(game);
				return [
					`${handle}@${host}`,
					'─'.repeat(handle.length + host.length + 1),
					`Machine  ${computer?.name ?? 'unknown'}`,
					`Specs    ${computer?.specs ?? ''}`,
					`Home     ${getHome(game.homeId)?.name ?? 'none'}`,
					`Job      ${job?.title ?? 'none'}`,
					`Uptime   day ${game.day}`
				];
			}
		},
		clear: { help: 'clear the screen', run: () => [] },
		exit: { help: 'close the terminal', run: () => [] }
	};

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const raw = input.trim();
		input = '';
		lines.push({ text: `${handle}@${host}:~$ ${raw}`, kind: 'in' });
		if (raw) {
			history.push(raw);
			back = 0;
			const name = raw.split(/\s+/)[0].toLowerCase();
			const command = COMMANDS[name];
			if (name === 'clear') lines = [];
			else if (name === 'exit') return onExit();
			else if (command) lines.push(...command.run().map((text) => ({ text, kind: 'out' as const })));
			else lines.push({ text: `${name}: command not found. Try \`help\`.`, kind: 'error' });
		}
		await tick();
		scroller?.scrollTo({ top: scroller.scrollHeight });
	}

	function onKey(event: KeyboardEvent) {
		if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
		event.preventDefault();
		back = Math.max(0, Math.min(history.length, back + (event.key === 'ArrowUp' ? 1 : -1)));
		input = back === 0 ? '' : history[history.length - back];
	}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div
	bind:this={scroller}
	class="h-full overflow-y-auto bg-[var(--bg-primary)] p-4 font-mono text-[0.8rem] leading-relaxed cursor-text"
	onclick={() => field?.focus()}
>
	{#each lines as line, i (i)}
		<p
			class="whitespace-pre-wrap break-words {line.kind === 'in'
				? 'text-[var(--text-primary)]'
				: line.kind === 'error'
					? 'text-[var(--error)]'
					: 'text-[var(--text-secondary)]'}"
		>
			{line.text}
		</p>
	{/each}
	<form onsubmit={submit} class="flex items-center gap-2">
		<label for="terminal-input" class="text-[var(--text-primary)] whitespace-nowrap">{handle}@{host}:~$</label>
		<!-- svelte-ignore a11y_autofocus -->
		<input
			id="terminal-input"
			bind:this={field}
			bind:value={input}
			onkeydown={onKey}
			autocomplete="off"
			spellcheck="false"
			autofocus
			class="flex-1 min-w-0 bg-transparent text-[var(--text-primary)] focus:outline-none caret-[var(--text-primary)]"
		/>
	</form>
</div>

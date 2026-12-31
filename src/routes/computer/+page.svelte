<script lang="ts">
	import type { PageData } from './$types';
	import { goto, invalidateAll } from '$app/navigation';
	import MainLayout from '$lib/components/MainLayout.svelte';
	import TimePassing, { type TimeSnapshot } from '$lib/components/game/TimePassing.svelte';
	import LifeFeed from '$lib/components/game/LifeFeed.svelte';
	import { setCityActions } from '$lib/components/game/cityContext';
	import { PHASE_TEXT } from '$lib/components/game/tones';
	import MarketsApp from '$lib/components/apps/MarketsApp.svelte';
	import HopiumApp from '$lib/components/apps/HopiumApp.svelte';
	import SparkApp from '$lib/components/apps/SparkApp.svelte';
	import MailApp from '$lib/components/apps/MailApp.svelte';
	import MiddlemanApp from '$lib/components/apps/MiddlemanApp.svelte';
	import LensApp from '$lib/components/apps/LensApp.svelte';
	import Window from '$lib/components/computer/Window.svelte';
	import GigsApp from '$lib/components/computer/GigsApp.svelte';
	import ArcadeApp from '$lib/components/computer/ArcadeApp.svelte';
	import NotesApp from '$lib/components/computer/NotesApp.svelte';
	import TerminalApp from '$lib/components/computer/TerminalApp.svelte';
	import SystemApp from '$lib/components/computer/SystemApp.svelte';
	import HackApp from '$lib/components/computer/HackApp.svelte';
	import UndertowApp from '$lib/components/computer/UndertowApp.svelte';
	import WebApp from '$lib/components/computer/WebApp.svelte';
	import MessagesApp from '$lib/components/computer/MessagesApp.svelte';
	import { getLocation, sceneImage } from '$lib/game/city';
	import { durationLabel, phaseAt, timeLabel, weekdayLabel } from '$lib/game/clock';
	import { formatMoney } from '$lib/game/money';
	import { SHOP_APP_NAME } from '$lib/game/dropship';
	import { getComputer } from '$lib/game/computer';
	import type { MailView } from '$lib/game/mail';
	import { HACK_APP_NAME } from '$lib/game/hacking';
	import { UNDERTOW_NAME } from '$lib/game/undertow';
	import { BROWSER_NAME } from '$lib/game/web';

	/**
	 * The home computer: a desktop on the big screen. Apps open in windows you
	 * can drag, resize, stack, minimise and maximise; the taskbar has the start
	 * menu, what's open, your cash and the clock. Some apps are the phone's on
	 * a bigger screen (Mail, Messages, Markets, Hopium, Lens, Spark, Activity), the rest only
	 * the computer has (Wander, Gigs, Middleman, Blackout, Undertow, Arcade, Notes, Terminal, System).
	 * Shut down goes back to the city page.
	 */
	let { data }: { data: PageData } = $props();

	let game = $derived(data.game);
	let computer = $derived(getComputer(game.computerId)!);
	let phase = $derived(phaseAt(game.hour));
	let home = $derived(getLocation(game.locationId));
	let homeScene = $derived(sceneImage(home, game.hour));
	let wallpaper = $derived(game.computerWallpaper ? sceneImage(getLocation(game.computerWallpaper), game.hour) : null);

	// ---- Apps

	const ICONS = {
		mail: ['M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z'],
		messages: ['M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z'],
		markets: ['M13 7h8m0 0v8m0-8l-8 8-4-4-6 6'],
		hopium: ['M10.500 20.500l10-10a4.950 4.950 0 10-7-7l-10 10a4.950 4.950 0 107 7z', 'M8.500 8.500l7 7'],
		lens: ['M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z', 'M15 13a3 3 0 11-6 0 3 3 0 016 0z'],
		spark: ['M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z'],
		activity: ['M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9'],
		web: ['M12 21a9 9 0 100-18 9 9 0 000 18z', 'M3 12h18M12 3c2.500 2.500 3.500 5.500 3.500 9s-1 6.500-3.500 9c-2.500-2.500-3.500-5.500-3.500-9s1-6.500 3.500-9z'],
		gigs: ['M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z'],
		middleman: ['M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z'],
		arcade: ['M6 11h4M8 9v4M15 12h.01M18 10h.01M17.32 5H6.68a4 4 0 00-3.978 3.59l-.9 9A2 2 0 003.79 20c.89 0 1.71-.47 2.16-1.24L7 17h10l1.05 1.76A2.5 2.5 0 0020.21 20a2 2 0 001.99-2.41l-.9-9A4 4 0 0017.32 5z'],
		notes: ['M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z'],
		terminal: ['M8 9l3 3-3 3m5 0h3M5 20h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z'],
		system: ['M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z'],
		blackout: ['M12 3c-4.500 0-7 3-7 7 0 5 3 11 7 11s7-6 7-11c0-4-2.500-7-7-7z', 'M8 10.500c1.200-.700 2.300-.500 3 .700-1.200.800-2.300.600-3-.700zM16 10.500c-1.200-.700-2.300-.500-3 .700 1.200.800 2.300.600 3-.700zM9.500 16c1.600.900 3.400.900 5 0'],
		undertow: ['M3 8c2-2 4-2 6 0s4 2 6 0 4-2 6 0', 'M3 13c2-2 4-2 6 0s4 2 6 0 4-2 6 0', 'M3 18c2-2 4-2 6 0s4 2 6 0 4-2 6 0'],
		power: ['M5.636 5.636a9 9 0 1012.728 0M12 3v9']
	} as const;

	type AppId = 'mail' | 'messages' | 'markets' | 'hopium' | 'lens' | 'spark' | 'activity' | 'web' | 'gigs' | 'middleman' | 'blackout' | 'undertow' | 'arcade' | 'notes' | 'terminal' | 'system';

	interface App {
		id: AppId;
		label: string;
		icon: readonly string[];
		/** Only on the computer, not the phone. */
		pcOnly: boolean;
		/** The size it opens at (shrunk to fit the desktop). */
		size: { w: number; h: number };
	}

	const APPS: readonly App[] = [
		{ id: 'web', label: BROWSER_NAME, icon: ICONS.web, pcOnly: true, size: { w: 1080, h: 760 } },
		{ id: 'gigs', label: 'Gigs', icon: ICONS.gigs, pcOnly: true, size: { w: 980, h: 640 } },
		{ id: 'middleman', label: SHOP_APP_NAME, icon: ICONS.middleman, pcOnly: true, size: { w: 980, h: 740 } },
		{ id: 'blackout', label: HACK_APP_NAME, icon: ICONS.blackout, pcOnly: true, size: { w: 1180, h: 760 } },
		{ id: 'undertow', label: UNDERTOW_NAME, icon: ICONS.undertow, pcOnly: true, size: { w: 1020, h: 720 } },
		{ id: 'arcade', label: 'Arcade', icon: ICONS.arcade, pcOnly: true, size: { w: 1100, h: 760 } },
		{ id: 'notes', label: 'Notes', icon: ICONS.notes, pcOnly: true, size: { w: 760, h: 520 } },
		{ id: 'terminal', label: 'Terminal', icon: ICONS.terminal, pcOnly: true, size: { w: 680, h: 420 } },
		{ id: 'system', label: 'System', icon: ICONS.system, pcOnly: true, size: { w: 820, h: 600 } },
		{ id: 'mail', label: 'Mail', icon: ICONS.mail, pcOnly: false, size: { w: 1100, h: 700 } },
		{ id: 'messages', label: 'Messages', icon: ICONS.messages, pcOnly: false, size: { w: 920, h: 640 } },
		{ id: 'markets', label: 'Markets', icon: ICONS.markets, pcOnly: false, size: { w: 1100, h: 720 } },
		{ id: 'hopium', label: 'Hopium', icon: ICONS.hopium, pcOnly: false, size: { w: 760, h: 720 } },
		{ id: 'lens', label: 'Lens', icon: ICONS.lens, pcOnly: false, size: { w: 1000, h: 720 } },
		{ id: 'spark', label: 'Spark', icon: ICONS.spark, pcOnly: false, size: { w: 900, h: 720 } },
		{ id: 'activity', label: 'Activity', icon: ICONS.activity, pcOnly: false, size: { w: 560, h: 640 } }
	];
	const appOf = (id: AppId) => APPS.find((a) => a.id === id)!;

	// The bigger phone apps fetch what their pages load, and so do Blackout and Undertow
	const BIG_APPS = ['markets', 'hopium', 'middleman', 'spark', 'lens', 'mail', 'blackout', 'undertow'] as const;
	type BigApp = (typeof BIG_APPS)[number];
	const isBig = (id: AppId): id is BigApp => (BIG_APPS as readonly string[]).includes(id);
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	let appData = $state<Partial<Record<BigApp, any>>>({});

	/** The coin Undertow sent you to Hopium for. */
	let showCoin = $state<{ coinId: number } | null>(null);

	async function loadApp(id: BigApp) {
		try {
			const response = await fetch(`/api/phone-app/${id}`);
			if (response.ok) appData[id] = await response.json();
		} catch (error) {
			console.error(`Failed to load ${id}:`, error);
		}
	}

	// Unread email, on its icon: the app's own count once it's open
	let unreadMail = $derived<number>(
		appData.mail ? appData.mail.mails.filter((m: MailView) => m.folder === 'inbox' && !m.read).length : data.unreadMail
	);

	// ---- Windows

	interface Win {
		app: AppId;
		x: number;
		y: number;
		w: number;
		h: number;
		z: number;
		minimized: boolean;
		maximized: boolean;
	}

	let windows = $state<Win[]>([]);
	let topZ = 10;
	let desktopW = $state(1200);
	let desktopH = $state(700);
	let focused = $derived(
		windows.filter((w) => !w.minimized).reduce<Win | null>((top, w) => (!top || w.z > top.z ? w : top), null)?.app ?? null
	);

	function launch(id: AppId) {
		startOpen = false;
		const open = windows.find((w) => w.app === id);
		if (open) {
			open.minimized = false;
			open.z = ++topZ;
			return;
		}
		const { size } = appOf(id);
		const w = Math.min(size.w, desktopW - 40);
		const h = Math.min(size.h, desktopH - 40);
		// Cascade new windows from the top left, clear of the desktop icons
		const step = (windows.length % 6) * 28;
		windows.push({
			app: id,
			x: Math.max(0, Math.min(120 + step, desktopW - w)),
			y: Math.max(0, Math.min(24 + step, desktopH - h)),
			w,
			h,
			z: ++topZ,
			minimized: false,
			maximized: false
		});
		if (isBig(id)) loadApp(id);
	}

	function focus(win: Win) {
		if (win.z !== topZ) win.z = ++topZ;
	}

	function close(win: Win) {
		windows = windows.filter((w) => w !== win);
	}

	/** The taskbar button: bring it up, or put it away if it's already on top. */
	function toggle(win: Win) {
		if (!win.minimized && focused === win.app) win.minimized = true;
		else {
			win.minimized = false;
			focus(win);
		}
	}

	// Whenever the page's data comes back (every action ends in one), the open
	// phone apps fetch theirs again
	$effect(() => {
		void data;
		for (const win of windows) if (isBig(win.app)) loadApp(win.app);
	});

	// ---- Actions: the apps run theirs through these (cityContext), as on the city page

	let busy = $state<string | null>(null);
	let notice = $state<string | null>(null);
	let error = $state<string | null>(null);

	async function act(key: string, url: string, body?: object) {
		if (busy) return null;
		busy = key;
		error = null;
		try {
			const response = await fetch(url, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: body ? JSON.stringify(body) : undefined
			});
			const result = await response.json().catch(() => ({}));
			if (!response.ok) {
				error = result.error ?? 'Something went wrong';
				return null;
			}
			await invalidateAll();
			return result;
		} catch {
			error = 'Network error. Please try again.';
			return null;
		} finally {
			busy = null;
		}
	}

	let passing = $state<{ label: string; place: string; from: TimeSnapshot; to: TimeSnapshot | null } | null>(null);
	let finishPassing: (() => void) | null = null;

	const snapshot = (g: TimeSnapshot): TimeSnapshot => ({ day: g.day, hour: g.hour, minute: g.minute, hunger: g.hunger, fatigue: g.fatigue });

	async function passTime(key: string, label: string, place: string, url: string, options: { body?: object } = {}) {
		if (busy) return null;
		notice = null;
		passing = { label, place, from: snapshot(game), to: null };
		const result = await act(key, url, options.body);
		if (!result?.game) {
			passing = null;
			return null;
		}
		busy = key;
		passing = { label, place, from: passing.from, to: snapshot(result.game) };
		await new Promise<void>((resolve) => (finishPassing = resolve));
		finishPassing = null;
		passing = null;
		busy = null;
		return result;
	}

	function passedOutNotice(result: { passedOut?: number | null } | null): string | null {
		if (!result?.passedOut) return null;
		return `You passed out at the desk and woke up ${durationLabel(result.passedOut)} later.`;
	}

	setCityActions({
		act,
		passTime,
		busy: () => busy,
		setNotice: (text) => (notice = text),
		passedOutNotice
	});

	// ---- Start menu, keys

	let startOpen = $state(false);

	function onKey(event: KeyboardEvent) {
		if (event.key === 'Escape' && startOpen) startOpen = false;
	}

	function shutDown() {
		goto('/city');
	}

	const TRAY_TEXT = 'text-xs tabular-nums text-[var(--text-secondary)]';
</script>

<svelte:window onkeydown={onKey} />

{#snippet glyph(paths: readonly string[], size: string)}
	<svg class={size} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
		{#each paths as d (d)}
			<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6" {d} />
		{/each}
	</svg>
{/snippet}

<MainLayout user={data.user} currentPath="/computer">
	<div class="h-full flex flex-col bg-[var(--bg-primary)] select-none">
		<!-- The desktop -->
		<div class="relative flex-1 min-h-0 overflow-hidden" bind:clientWidth={desktopW} bind:clientHeight={desktopH}>
			{#if wallpaper}
				{#key wallpaper}
					<img
						src={wallpaper}
						alt=""
						class="absolute inset-0 w-full h-full object-cover"
						onerror={(e) => ((e.currentTarget as HTMLImageElement).style.display = 'none')}
					/>
				{/key}
				<div class="absolute inset-0 bg-[var(--bg-primary)]/25"></div>
			{:else}
				<div class="absolute inset-0 desktop-plain"></div>
			{/if}

			<!-- Icons -->
			<div class="absolute left-3 top-3 bottom-3 flex flex-col flex-wrap content-start gap-1">
				{#each APPS as app (app.id)}
					<button
						type="button"
						ondblclick={() => launch(app.id)}
						onclick={(e) => (e.detail === 0 ? launch(app.id) : null)}
						class="group w-[5.5rem] flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-[var(--bg-primary)]/40 focus:bg-[var(--bg-primary)]/50 focus:outline-none transition"
						title="Double-click to open {app.label}"
					>
						<span
							class="relative w-12 h-12 rounded-xl flex items-center justify-center border transition group-hover:scale-105 {app.pcOnly
								? 'bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] border-transparent'
								: 'bg-[var(--bg-tertiary)]/90 text-[var(--text-primary)] border-[var(--border-secondary)]'}"
						>
							{@render glyph(app.icon, 'w-6 h-6')}
							{#if app.id === 'mail' && unreadMail > 0}
								<span
									class="absolute -top-1.5 -right-1.5 inline-flex min-w-5 h-5 px-1.5 items-center justify-center rounded-full bg-[var(--accent-primary)] text-[var(--on-accent)] text-xs font-bold tabular-nums border-2 border-[var(--bg-primary)] box-content"
									aria-label="{unreadMail} unread"
								>
									{unreadMail}
								</span>
							{/if}
						</span>
						<span class="text-xs text-[var(--text-primary)] text-center leading-tight [text-shadow:0_1px_3px_var(--bg-primary)]">{app.label}</span>
					</button>
				{/each}
			</div>

			<!-- Windows -->
			{#each windows as win (win.app)}
				{@const app = appOf(win.app)}
				<Window
					title={app.label}
					icon={app.icon}
					bind:x={win.x}
					bind:y={win.y}
					bind:w={win.w}
					bind:h={win.h}
					z={win.z}
					focused={focused === win.app}
					maximized={win.maximized}
					minimized={win.minimized}
					bounds={{ width: desktopW, height: desktopH }}
					onFocus={() => focus(win)}
					onClose={() => close(win)}
					onMinimize={() => (win.minimized = true)}
					onMaximize={() => (win.maximized = !win.maximized)}
				>
					{#if isBig(win.app)}
						{#if !appData[win.app]}
							<div class="flex justify-center py-10" role="status" aria-label="Loading">
								<div class="w-6 h-6 border-2 border-[var(--text-primary)] border-t-transparent rounded-full animate-spin"></div>
							</div>
						{:else if win.app === 'blackout'}
							<HackApp {game} data={appData.blackout} reload={() => loadApp('blackout')} openMarket={() => launch('undertow')} />
						{:else if win.app === 'undertow'}
							<UndertowApp {game} data={appData.undertow} openBlackout={() => launch('blackout')} openCoin={(coinId) => { showCoin = { coinId }; launch('hopium'); }} />
						{:else if win.app === 'mail'}
							<div class="h-full select-text"><MailApp data={appData.mail} windowed wide={win.maximized || win.w >= 820} onRead={() => loadApp('mail')} /></div>
						{:else}
							<div class="h-full overflow-y-auto p-5 select-text">
								{#if win.app === 'markets'}
									<MarketsApp data={appData.markets} embedded wide={win.maximized || win.w >= 900} />
								{:else if win.app === 'hopium'}
									<HopiumApp data={appData.hopium} embedded show={showCoin} />
								{:else if win.app === 'middleman'}
									<MiddlemanApp data={appData.middleman} desk />
								{:else if win.app === 'spark'}
									<SparkApp data={appData.spark} embedded />
								{:else}
									<LensApp data={appData.lens} embedded />
								{/if}
							</div>
						{/if}
					{:else if win.app === 'messages'}
						<div class="h-full select-text"><MessagesApp day={game.day} /></div>
					{:else if win.app === 'activity'}
						<div class="h-full overflow-y-auto p-5 select-text">
							{#if data.lately.length === 0}
								<p class="text-sm text-[var(--text-muted)] text-center px-6 py-10">Nothing yet. What happens in your life shows up here.</p>
							{:else}
								<LifeFeed events={data.lately} day={game.day} />
							{/if}
						</div>
					{:else if win.app === 'web'}
						<WebApp {game} />
					{:else if win.app === 'gigs'}
						<div class="h-full select-text"><GigsApp {game} /></div>
					{:else if win.app === 'arcade'}
						<div class="h-full select-none"><ArcadeApp {game} arcade={data.arcade} /></div>
					{:else if win.app === 'notes'}
						<div class="h-full select-text"><NotesApp gameId={game.id} notes={data.notes} day={game.day} /></div>
					{:else if win.app === 'terminal'}
						<div class="h-full select-text">
							<TerminalApp {game} userName={data.user.displayName} headline={data.headline} onExit={() => close(win)} />
						</div>
					{:else}
						<div class="h-full select-text"><SystemApp {game} /></div>
					{/if}
				</Window>
			{/each}

			<!-- Notifications, bottom right over the taskbar -->
			<div class="absolute right-4 bottom-4 z-[9000] w-80 max-w-[calc(100%-2rem)] space-y-2">
				{#if data.encounter}
					<div class="p-3 rounded-xl border border-[var(--border-secondary)] bg-[var(--bg-secondary)]/95 backdrop-blur flex items-center gap-3" role="status">
						{#if data.encounter.image}
							<img src={data.encounter.image} alt="" class="w-10 h-10 rounded-full object-cover object-top flex-shrink-0" />
						{/if}
						<div class="min-w-0 flex-1">
							<p class="text-sm font-semibold text-[var(--text-primary)] truncate">{data.encounter.name ?? 'Someone'} is home</p>
							<a href="/city" class="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline">Step away from the desk</a>
						</div>
					</div>
				{/if}
				{#if notice}
					<div class="p-3 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--bg-secondary)]/95 backdrop-blur flex items-start gap-3" role="status">
						<p class="text-sm text-[var(--text-primary)] flex-1">{notice}</p>
						<button type="button" onclick={() => (notice = null)} class="text-[var(--text-muted)] hover:text-[var(--text-primary)]" aria-label="Dismiss">✕</button>
					</div>
				{/if}
				{#if error}
					<div class="p-3 rounded-xl border border-[var(--error)]/40 bg-[var(--bg-secondary)]/95 backdrop-blur flex items-start gap-3" role="alert">
						<p class="text-sm text-[var(--error)] flex-1">{error}</p>
						<button type="button" onclick={() => (error = null)} class="text-[var(--text-muted)] hover:text-[var(--text-primary)]" aria-label="Dismiss">✕</button>
					</div>
				{/if}
			</div>

			<!-- Start menu -->
			{#if startOpen}
				<button type="button" class="absolute inset-0 z-[9500] cursor-default" aria-label="Close the start menu" onclick={() => (startOpen = false)}></button>
				<div
					class="absolute left-2 bottom-2 z-[9600] w-80 max-h-[calc(100%-1rem)] overflow-y-auto rounded-2xl border border-[var(--border-secondary)] bg-[var(--bg-secondary)]/95 backdrop-blur shadow-[0_24px_60px_-12px_var(--bg-primary)] p-3 animate-slide-up"
					role="menu"
				>
					<p class="px-2 pt-1 text-sm font-semibold text-[var(--text-primary)]">{computer.name}</p>
					<p class="px-2 text-xs text-[var(--text-muted)]">{home.name}</p>
					{#each [{ label: 'Only on this computer', pc: true }, { label: 'From your phone', pc: false }] as group (group.label)}
						<p class="px-2 mt-4 mb-1 text-[0.65rem] uppercase tracking-[0.15em] text-[var(--text-muted)]">{group.label}</p>
						{#each APPS.filter((a) => a.pcOnly === group.pc) as app (app.id)}
							<button
								type="button"
								role="menuitem"
								onclick={() => launch(app.id)}
								class="w-full flex items-center gap-3 px-2 py-2 rounded-lg text-sm text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)] transition"
							>
								{@render glyph(app.icon, 'w-5 h-5 text-[var(--text-secondary)]')}
								{app.label}
							</button>
						{/each}
					{/each}
					<div class="mt-3 pt-3 border-t border-[var(--border-primary)]">
						<button
							type="button"
							role="menuitem"
							onclick={shutDown}
							class="w-full flex items-center gap-3 px-2 py-2 rounded-lg text-sm text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)] transition"
						>
							{@render glyph(ICONS.power, 'w-5 h-5 text-[var(--text-secondary)]')}
							Shut down
						</button>
					</div>
				</div>
			{/if}
		</div>

		<!-- Taskbar -->
		<div class="flex items-center gap-2 h-14 px-2 flex-shrink-0 border-t border-[var(--border-primary)] bg-[var(--bg-secondary)]">
			<button
				type="button"
				onclick={() => (startOpen = !startOpen)}
				aria-expanded={startOpen}
				class="h-10 px-3 inline-flex items-center gap-2 rounded-lg font-semibold text-sm transition {startOpen
					? 'bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)]'
					: 'text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)]'}"
			>
				<svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
					<rect x="3" y="3" width="8" height="8" rx="1.5" /><rect x="13" y="3" width="8" height="8" rx="1.5" />
					<rect x="3" y="13" width="8" height="8" rx="1.5" /><rect x="13" y="13" width="8" height="8" rx="1.5" />
				</svg>
				Start
			</button>
			<div class="w-px h-7 bg-[var(--border-primary)] mx-1"></div>
			<div class="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto">
				{#each windows as win (win.app)}
					{@const app = appOf(win.app)}
					<button
						type="button"
						onclick={() => toggle(win)}
						class="h-10 px-3 inline-flex items-center gap-2 rounded-lg text-sm whitespace-nowrap border-b-2 transition {focused === win.app && !win.minimized
							? 'bg-[var(--bg-tertiary)] text-[var(--text-primary)] border-[var(--accent-primary)]'
							: 'text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] border-transparent'}"
					>
						{@render glyph(app.icon, 'w-4 h-4')}
						{app.label}
					</button>
				{/each}
			</div>
			<div class="flex items-center gap-4 pl-3 pr-2">
				<span class={TRAY_TEXT} title="Cash">{formatMoney(game.money)}</span>
				<div class="text-right leading-tight">
					<p class="text-sm font-semibold tabular-nums {PHASE_TEXT[phase.id]}">{timeLabel(game.hour, game.minute)}</p>
					<p class={TRAY_TEXT}>{weekdayLabel(game.day).slice(0, 3)} · Day {game.day}</p>
				</div>
			</div>
		</div>
	</div>

	{#if passing}
		<TimePassing
			label={passing.label}
			place={passing.place}
			from={passing.from}
			to={passing.to}
			fromScene={homeScene}
			toScene={homeScene}
			onDone={() => finishPassing?.()}
		/>
	{/if}
</MainLayout>

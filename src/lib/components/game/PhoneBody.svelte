<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import type { PhoneData } from '$lib/server/phoneData';
	import { durationLabel } from '$lib/game/clock';
	import { getCityActions, setCityActions } from './cityContext';
	import MarketsApp from '$lib/components/apps/MarketsApp.svelte';
	import HopiumApp from '$lib/components/apps/HopiumApp.svelte';
	import MiddlemanApp from '$lib/components/apps/MiddlemanApp.svelte';
	import SparkApp from '$lib/components/apps/SparkApp.svelte';
	import LensApp from '$lib/components/apps/LensApp.svelte';
	import CasinoApp from '$lib/components/apps/CasinoApp.svelte';
	import MailApp from '$lib/components/apps/MailApp.svelte';
	import TextThread from '$lib/components/apps/TextThread.svelte';
	import UnknownThread from '$lib/components/apps/UnknownThread.svelte';
	import { getLocation, sceneImage } from '$lib/game/city';
	import { addMinutes, hourLabel, phaseAt, timeLabel, weekdayLabel } from '$lib/game/clock';
	import { DELIVERY_APP_NAME, orderOf } from '$lib/game/delivery';
	import { SHOP_APP_NAME } from '$lib/game/dropship';
	import { getHome } from '$lib/game/homes';
	import { roommateShare } from '$lib/game/homeLife';
	import { isDuringShift, jobFor, nextShift } from '$lib/game/jobs';
	import { meetupLabel } from '$lib/game/meetups';
	import { formatMoney } from '$lib/game/money';
	import { relationshipLevel } from '$lib/game/people';
	import { parseSdImage } from '$lib/sdImage';
	import { getContactsCache, setContactsCache, type ContactList } from '$lib/stores/contacts';
	import { PHASE_TEXT } from './tones';

	import BusinessCard from './BusinessCard.svelte';
	import CareerPanel from './CareerPanel.svelte';
	import FightClubCard from './FightClubCard.svelte';
	import OfficeCard from './OfficeCard.svelte';
	import DeliveryPanel from './DeliveryPanel.svelte';
	import GoalsPanel from './GoalsPanel.svelte';
	import HolidaysPanel from './HolidaysPanel.svelte';
	import HousingPanel from './HousingPanel.svelte';
	import LifeFeed from './LifeFeed.svelte';
	import PeoplePanel from './PeoplePanel.svelte';
	import PortfolioCard from './PortfolioCard.svelte';
	import PropertyCard from './PropertyCard.svelte';
	import SkillsPanel from './SkillsPanel.svelte';
	import UnderworldCard from './UnderworldCard.svelte';
	import WhatsOnPanel from './WhatsOnPanel.svelte';

	/**
	 * The phone itself: its top edge peeks up from the bottom of the screen and
	 * it slides open to a home screen of apps. Everything about your life that
	 * isn't something to do *here* lives in it (messages, the feed, money,
	 * career, skills, people, goals, markets, …), so the city page itself stays
	 * one screen. Phone.svelte keeps `data` fresh.
	 */
	let {
		data,
		anchor,
		handle,
		open = $bindable(false)
	}: {
		data: PhoneData;
		/** Where along the bottom edge it sits. */
		anchor: string;
		/**
		 * How it's reached while closed. 'peek': its top edge shows above the
		 * bottom of the screen (the city page). 'tab': it's out of sight, with a
		 * tab on the right edge like the sidebar's on the left (pages with
		 * something along the bottom, like a chat's input).
		 */
		handle: 'peek' | 'tab';
		open?: boolean;
	} = $props();

	let game = $derived(data.game);
	let phase = $derived(phaseAt(game.hour));
	let wallpaper = $derived(sceneImage(getLocation(game.locationId), game.hour));

	// The bigger apps fetch their own data when opened (what their pages load)
	const BIG_APPS = ['markets', 'hopium', 'middleman', 'spark', 'lens', 'casino', 'mail'] as const;
	type BigApp = (typeof BIG_APPS)[number];
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	let appData = $state<Partial<Record<BigApp, any>>>({});

	async function loadApp(id: BigApp) {
		try {
			const response = await fetch(`/api/phone-app/${id}`);
			if (response.ok) appData[id] = await response.json();
		} catch (error) {
			console.error(`Failed to load ${id}:`, error);
		}
	}

	// On the city page the panels act through the page (its notices, its
	// time-passing screen). Anywhere else the phone lends them its own runner.
	let busy = $state<string | null>(null);
	let notice = $state<string | null>(null);
	let problem = $state<string | null>(null);

	async function act(key: string, url: string, body?: object) {
		if (busy) return null;
		busy = key;
		notice = null;
		problem = null;
		try {
			const response = await fetch(url, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: body ? JSON.stringify(body) : undefined
			});
			const result = await response.json().catch(() => ({}));
			if (!response.ok) {
				problem = result.error ?? 'Something went wrong';
				return null;
			}
			await invalidateAll();
			return result;
		} catch {
			problem = 'Network error. Please try again.';
			return null;
		} finally {
			busy = null;
		}
	}

	if (!getCityActions()) {
		setCityActions({
			act,
			passTime: (key, _label, _place, url, options) => act(key, url, options?.body),
			busy: () => busy,
			setNotice: (text) => (notice = text),
			passedOutNotice: (result) =>
				result?.passedOut ? `You passed out from exhaustion and woke up ${durationLabel(result.passedOut)} later.` : null
		});
	}

	// Messages: the life's contacts, latest texts first (the sidebar's list)
	let contactList = $state<ContactList>(getContactsCache());
	let contacts = $derived(contactList.contacts);
	// Texts from numbers you don't have (wrong numbers, scammers)
	let unknown = $derived(contactList.unknown ?? []);
	let blocked = $derived(contactList.blocked ?? []);
	let unblocking = $state<number | null>(null);
	async function unblock(characterId: number) {
		unblocking = characterId;
		problem = null;
		try {
			const response = await fetch(`/api/phone/${characterId}/unblock`, { method: 'POST' });
			const result = await response.json().catch(() => ({}));
			if (!response.ok) problem = result.error ?? 'Failed to unblock them';
			await loadContacts();
		} catch {
			problem = 'Failed to unblock them';
		} finally {
			unblocking = null;
		}
	}
	let unread = $derived(
		contacts.reduce((sum, c) => sum + (c.nearby ? 0 : c.unread), 0) +
			unknown.reduce((sum, u) => sum + (u.state === 'blocked' ? 0 : u.unread), 0)
	);

	async function loadContacts() {
		try {
			const response = await fetch('/api/contacts');
			if (!response.ok) return;
			const result = await response.json();
			contactList = { hasLife: result.hasLife ?? false, contacts: result.contacts ?? [], unknown: result.unknown ?? [], blocked: result.blocked ?? [] };
			setContactsCache(contactList);
		} catch (error) {
			console.error('Failed to load contacts:', error);
		}
	}

	// Activity: feed lines newer than the last one you looked at
	let feedSeenKey = $derived(`phoneFeedSeen:${game.id}`);
	let feedSeen = $state<number | null>(null);
	let newestEvent = $derived(data.lately.reduce((max, e) => Math.max(max, e.id), 0));
	let unseenEvents = $derived(feedSeen === null ? 0 : data.lately.filter((e) => e.id > (feedSeen as number)).length);

	onMount(() => {
		feedSeen = Number(localStorage.getItem(feedSeenKey) ?? 0);
		loadContacts();
		window.addEventListener('contactsUpdated', loadContacts);
		// The toast for a text from an unknown number opens it here
		const openFromToast = (event: Event) => {
			open = true;
			openUnknown((event as CustomEvent<{ id: number }>).detail.id);
		};
		window.addEventListener('phoneOpenUnknown', openFromToast);
		return () => {
			window.removeEventListener('contactsUpdated', loadContacts);
			window.removeEventListener('phoneOpenUnknown', openFromToast);
		};
	});

	// Whenever the phone's data is fetched again, so are its own lists
	$effect(() => {
		void data;
		loadContacts();
		if (isBig(app)) loadApp(app);
	});

	type AppId =
		| 'messages'
		| 'activity'
		| 'calendar'
		| 'wallet'
		| 'news'
		| 'career'
		| 'skills'
		| 'people'
		| BigApp
		| 'business'
		| 'property'
		| 'reputation'
		| 'fights'
		| 'goals'
		| 'delivery'
		| 'memories';

	interface App {
		id: AppId;
		label: string;
		/** Icon paths (24×24, stroked). */
		icon: string[];
		badge?: number;
	}

	const ICONS = {
		// An envelope
		mail: ['M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z'],
		messages: ['M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z'],
		activity: ['M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9'],
		calendar: ['M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z'],
		wallet: ['M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z'],
		news: ['M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z'],
		career: ['M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z'],
		skills: ['M13 10V3L4 14h7v7l9-11h-7z'],
		people: ['M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z'],
		markets: ['M13 7h8m0 0v8m0-8l-8 8-4-4-6 6'],
		// A pill: Hopium
		hopium: ['M10.5 20.5l10-10a4.95 4.95 0 10-7-7l-10 10a4.95 4.95 0 107 7z', 'M8.5 8.5l7 7'],
		business: ['M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4'],
		property: ['M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6'],
		middleman: ['M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z'],
		reputation: ['M15 12a3 3 0 11-6 0 3 3 0 016 0z', 'M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z'],
		// A dumbbell
		fights: ['M8 12h8', 'M6 7v10', 'M18 7v10', 'M3 10v4', 'M21 10v4'],
		goals: ['M3 21v-4m0 0V5a2 2 0 012-2h6.5l1 1H21l-3 6 3 6h-8.5l-1-1H5a2 2 0 00-2 2zm9-13.5V9'],
		memories: ['M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253'],
		// A takeaway bag
		delivery: ['M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z'],
		spark: ['M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z'],
		casino: ['M7 3h10a4 4 0 014 4v10a4 4 0 01-4 4H7a4 4 0 01-4-4V7a4 4 0 014-4z', 'M8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01'],
		lens: ['M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z', 'M15 13a3 3 0 11-6 0 3 3 0 016 0z']
	} as const;

	let raisesAsked = $derived(
		data.business.owned.reduce((sum, b) => sum + b.staff.filter((s) => s.raiseAsked !== null).length, 0)
	);

	// Food you've ordered in: a badge once it's at your door
	let order = $derived(orderOf(game));

	// The home screen's grid, then the dock (the four you reach for most)
	let grid = $derived<App[]>([
		{ id: 'mail', label: 'Mail', icon: [...ICONS.mail], badge: data.mail.unread },
		{ id: 'news', label: 'News', icon: [...ICONS.news] },
		{ id: 'career', label: 'Career', icon: [...ICONS.career] },
		{ id: 'skills', label: 'Skills', icon: [...ICONS.skills] },
		{ id: 'people', label: 'People', icon: [...ICONS.people] },
		{ id: 'delivery', label: DELIVERY_APP_NAME, icon: [...ICONS.delivery], badge: order && order.dueAt === null ? 1 : 0 },
		{ id: 'markets', label: 'Markets', icon: [...ICONS.markets] },
		{ id: 'hopium', label: 'Hopium', icon: [...ICONS.hopium] },
		{ id: 'business', label: 'Business', icon: [...ICONS.business], badge: raisesAsked },
		{ id: 'property', label: 'Property', icon: [...ICONS.property] },
		// Your drop shipping shop, once it's open (it opens on the computer)
		...(game.shopName ? [{ id: 'middleman' as const, label: SHOP_APP_NAME, icon: [...ICONS.middleman], badge: data.shopTickets }] : []),
		{ id: 'reputation', label: 'Reputation', icon: [...ICONS.reputation] },
		// Nobody talks about it until you've had a fight there
		...(data.fightClub.known ? [{ id: 'fights' as const, label: 'Fights', icon: [...ICONS.fights] }] : []),
		{ id: 'goals', label: 'Goals', icon: [...ICONS.goals] },
		{ id: 'memories', label: 'Memories', icon: [...ICONS.memories] },
		{ id: 'spark', label: 'Spark', icon: [...ICONS.spark] },
		{ id: 'lens', label: 'Lens', icon: [...ICONS.lens] },
		{ id: 'casino', label: 'Casino', icon: [...ICONS.casino] }
	]);
	let dock = $derived<App[]>([
		{ id: 'messages', label: 'Messages', icon: [...ICONS.messages], badge: unread },
		{ id: 'activity', label: 'Activity', icon: [...ICONS.activity], badge: unseenEvents },
		{ id: 'calendar', label: 'Calendar', icon: [...ICONS.calendar], badge: data.meetups.length },
		{ id: 'wallet', label: 'Wallet', icon: [...ICONS.wallet], badge: game.rentOwed > 0 ? 1 : 0 }
	]);
	let badges = $derived([...grid, ...dock].reduce((sum, a) => sum + (a.badge ?? 0), 0));

	// Folders on the home screen, as on a real phone, so the grid fits without
	// scrolling. Any app of the grid not in a folder stays a tile of its own,
	// in the grid's order; a folder sits where its first app would be.
	const FOLDERS: { id: string; label: string; apps: AppId[] }[] = [
		{ id: 'money', label: 'Money', apps: ['markets', 'hopium', 'casino', 'business', 'property', 'middleman'] },
		{ id: 'social', label: 'Social', apps: ['lens', 'spark'] },
		{ id: 'life', label: 'Life', apps: ['skills', 'reputation', 'goals', 'memories', 'fights'] }
	];
	interface Folder {
		id: string;
		label: string;
		apps: App[];
		badge: number;
	}
	type HomeItem = { app: App } | { folder: Folder };
	let homeItems = $derived.by(() => {
		const items: HomeItem[] = [];
		const placed = new Set<string>();
		for (const item of grid) {
			const owner = FOLDERS.find((f) => f.apps.includes(item.id));
			if (!owner) items.push({ app: item });
			else if (!placed.has(owner.id)) {
				placed.add(owner.id);
				const apps = owner.apps
					.map((id) => grid.find((a) => a.id === id))
					.filter((a): a is App => !!a);
				items.push({
					folder: { id: owner.id, label: owner.label, apps, badge: apps.reduce((sum, a) => sum + (a.badge ?? 0), 0) }
				});
			}
		}
		return items;
	});

	// The folder that's open over the home screen (null: none)
	let folderId = $state<string | null>(null);
	let openFolder = $derived.by(() => {
		for (const item of homeItems) if ('folder' in item && item.folder.id === folderId) return item.folder;
		return null;
	});

	// Which app is open; null is the home screen
	let app = $state<AppId | null>(null);
	// The app a text thread was opened from, when that wasn't Messages (a meetup
	// in the calendar, a match), for the back button
	let threadFrom = $state<AppId | null>(null);
	// The big app on screen: it may have levels of its own to go back through
	let bigApp = $state<{ goBack?: () => boolean } | null>(null);
	let appLabel = $derived([...grid, ...dock].find((a) => a.id === app)?.label ?? '');

	// Messages: the thread that's open (null is the list of contacts). Loaded
	// when opened, as its page loads it; from then on the thread keeps itself.
	let threadId = $state<number | null>(null);
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	let thread = $state<any>(null);
	let threadName = $derived(
		thread?.character.name ?? contacts.find((c) => c.characterId === threadId)?.name ?? ''
	);

	// A thread with a number you don't have, when that's what's open
	let unknownId = $state<number | null>(null);
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	let unknownView = $state<any>(null);
	let inThread = $derived(threadId !== null || unknownId !== null);
	let unknownNumber = $derived(unknownView?.number ?? unknown.find((u) => u.id === unknownId)?.number ?? '');

	async function openUnknown(id: number) {
		if (app !== 'messages') threadFrom = app;
		else if (!inThread) threadFrom = null;
		app = 'messages';
		folderId = null;
		threadId = null;
		thread = null;
		unknownId = id;
		unknownView = null;
		notice = null;
		problem = null;
		try {
			const response = await fetch(`/api/phone/unknown/${id}`);
			const result = await response.json().catch(() => ({}));
			if (unknownId !== id) return;
			if (!response.ok) {
				problem = result.error ?? 'Failed to load the thread';
				unknownId = null;
				return;
			}
			unknownView = result;
			// Opening it read it
			loadContacts();
		} catch {
			if (unknownId !== id) return;
			problem = 'Failed to load the thread';
			unknownId = null;
		}
	}

	async function openThread(characterId: number) {
		if (app !== 'messages') threadFrom = app;
		else if (!inThread) threadFrom = null;
		app = 'messages';
		folderId = null;
		unknownId = null;
		unknownView = null;
		threadId = characterId;
		thread = null;
		notice = null;
		problem = null;
		try {
			const response = await fetch(`/api/phone-app/thread/${characterId}`);
			const result = await response.json().catch(() => ({}));
			if (threadId !== characterId) return;
			if (!response.ok) {
				problem = result.error ?? 'Failed to load the thread';
				threadId = null;
				return;
			}
			thread = result;
			// Opening it read it
			loadContacts();
		} catch {
			if (threadId !== characterId) return;
			problem = 'Failed to load the thread';
			threadId = null;
		}
	}

	function closeThread() {
		threadId = null;
		thread = null;
		unknownId = null;
		unknownView = null;
		loadContacts();
	}

	// Any link to a text thread inside the phone (a contact, a meetup, a
	// memory, a favour) opens it here, not as a page
	function onLink(event: MouseEvent) {
		const link = (event.target as Element).closest?.('a[href^="/phone/"]');
		const id = Number(link?.getAttribute('href')?.slice('/phone/'.length));
		if (!link || !Number.isInteger(id)) return;
		event.preventDefault();
		openThread(id);
	}

	function isBig(id: AppId | null): id is BigApp {
		return BIG_APPS.includes(id as BigApp);
	}

	function launch(id: AppId) {
		app = id;
		threadFrom = null;
		folderId = null;
		threadId = null;
		thread = null;
		unknownId = null;
		unknownView = null;
		notice = null;
		problem = null;
		if (isBig(id)) loadApp(id);
		if (id === 'activity') {
			feedSeen = newestEvent;
			localStorage.setItem(feedSeenKey, String(newestEvent));
		}
	}

	function close() {
		open = false;
		folderId = null;
	}

	/** The back button: up one level in the app, and home from its top. */
	function back() {
		if (inThread) {
			closeThread();
			if (threadFrom) app = threadFrom;
			threadFrom = null;
		} else if (app) {
			if (!bigApp?.goBack?.()) app = null;
		} else if (folderId) folderId = null;
		else close();
	}

	/** The bar at the bottom of the screen: back to the home screen, then away. */
	function home() {
		if (inThread) {
			closeThread();
			threadFrom = null;
		} else if (app) app = null;
		else if (folderId) folderId = null;
		else close();
	}

	function onKey(event: KeyboardEvent) {
		if (!open || event.key !== 'Escape') return;
		// A dialog over the phone (the heist's plan, a confirm) takes Escape first
		if (document.querySelector('[role="dialog"]')) return;
		back();
	}

	// What the home screen says is coming up
	let myJob = $derived(jobFor(game));
	let myHome = $derived(getHome(game.homeId));
	let shift = $derived(myJob ? nextShift(myJob, game.day, game.hour) : null);
	let onShift = $derived(!!myJob && isDuringShift(myJob, game.day, game.hour));
	let rentShare = $derived(
		myHome ? myHome.weeklyRent - (game.roommateCharacterId ? roommateShare(myHome.weeklyRent) : 0) : 0
	);

	function dayWord(day: number): string {
		return day === game.day ? 'Today' : day === game.day + 1 ? 'Tomorrow' : weekdayLabel(day);
	}

	interface Upcoming {
		day: number;
		hour: number;
		title: string;
		detail: string;
		href?: string;
	}
	let upcoming = $derived.by(() => {
		const items: Upcoming[] = [];
		if (myJob && shift) {
			items.push({
				day: shift.day,
				hour: shift.hour,
				title: onShift ? `On shift now · ${myJob.title}` : `Shift · ${myJob.title}`,
				detail: onShift
					? `${getLocation(myJob.locationId).name} until ${hourLabel(myJob.shift.end)}`
					: `${dayWord(shift.day)} at ${hourLabel(shift.hour)} · ${getLocation(myJob.locationId).name}`
			});
		}
		for (const plan of data.meetups) {
			items.push({
				day: plan.meetup.day,
				hour: plan.meetup.hour,
				title: `Meet ${plan.name}`,
				detail: meetupLabel(plan.meetup, game.day),
				href: `/phone/${plan.characterId}`
			});
		}
		// Work you've agreed to by email
		for (const job of data.mail.jobs) {
			const at = addMinutes(1, 0, 0, job.startAt ?? job.endAt);
			items.push({
				day: at.day,
				hour: at.hour,
				title: `Job · ${job.from}`,
				detail:
					job.locationId !== null
						? `${dayWord(at.day)} at ${hourLabel(at.hour)} · ${getLocation(job.locationId).name}`
						: `${dayWord(at.day)} by ${timeLabel(at.hour, at.minute)} · On your computer`
			});
		}
		if (myHome) {
			items.push({
				day: game.rentDueDay,
				hour: 0,
				title: `Rent · ${formatMoney(rentShare)}`,
				detail: `${dayWord(game.rentDueDay)} · ${myHome.name}`
			});
		}
		return items.sort((a, b) => a.day - b.day || a.hour - b.hour);
	});

	// Summaries are paragraphs: folded until asked for, one open at a time
	let openMemory = $state<string | null>(null);

	const HEADING = 'text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-4';
	const LIST = 'rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] overflow-hidden';
	const EMPTY = 'text-sm text-[var(--text-muted)] text-center px-6 py-10';
</script>

<svelte:window onkeydown={onKey} />

{#snippet icon(paths: readonly string[], size: string)}
	<svg class={size} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
		{#each paths as d (d)}
			<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6" {d} />
		{/each}
	</svg>
{/snippet}

{#snippet badge(count: number | undefined)}
	{#if count}
		<span
			class="absolute -top-1.5 -right-1.5 inline-flex min-w-5 h-5 px-1.5 items-center justify-center rounded-full bg-[var(--accent-primary)] text-[var(--on-accent)] text-xs font-bold tabular-nums border-2 border-[var(--bg-primary)] box-content"
		>
			{count}
		</span>
	{/if}
{/snippet}

{#snippet tile(item: App, docked: boolean)}
	{@const shell = 'group flex flex-col items-center gap-1.5 focus:outline-none'}
	{@const label = item.badge ? `${item.label}, ${item.badge} new` : item.label}
	{@const face = `relative w-14 h-14 rounded-2xl flex items-center justify-center border transition group-hover:scale-105 group-active:scale-95 ${
		docked
			? 'bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] border-transparent'
			: 'bg-[var(--bg-tertiary)]/90 text-[var(--text-primary)] border-[var(--border-secondary)] group-hover:border-[var(--accent-primary)]/60'
	}`}
	{#snippet inside()}
		<span class={face}>
			{@render icon(item.icon, 'w-7 h-7')}
			{@render badge(item.badge)}
		</span>
		{#if !docked}
			<span class="text-[0.7rem] text-[var(--text-primary)] [text-shadow:0_1px_3px_var(--bg-primary)]">{item.label}</span>
		{/if}
	{/snippet}
	<button type="button" onclick={() => launch(item.id)} class={shell} aria-label={label}>{@render inside()}</button>
{/snippet}

{#snippet folderTile(folder: Folder)}
	<button
		type="button"
		onclick={() => (folderId = folder.id)}
		class="group flex flex-col items-center gap-1.5 focus:outline-none"
		aria-label={folder.badge ? `${folder.label} folder, ${folder.badge} new` : `${folder.label} folder`}
	>
		<span
			class="relative w-14 h-14 rounded-2xl grid grid-cols-2 place-items-center p-1.5 border bg-[var(--bg-secondary)]/60 backdrop-blur border-[var(--border-secondary)] text-[var(--text-primary)] transition group-hover:scale-105 group-active:scale-95 group-hover:border-[var(--accent-primary)]/60"
		>
			{#each folder.apps.slice(0, 4) as inner (inner.id)}
				<span class="w-[1.15rem] h-[1.15rem] rounded-[0.35rem] bg-[var(--bg-tertiary)] flex items-center justify-center">
					{@render icon(inner.icon, 'w-3 h-3')}
				</span>
			{/each}
			{@render badge(folder.badge)}
		</span>
		<span class="text-[0.7rem] text-[var(--text-primary)] [text-shadow:0_1px_3px_var(--bg-primary)]">{folder.label}</span>
	</button>
{/snippet}

<!-- Dims the page behind the open phone; a click on it puts the phone away -->
{#if open}
	<button
		type="button"
		class="fixed inset-0 z-30 bg-[var(--bg-primary)]/60 backdrop-blur-[2px] cursor-default"
		aria-label="Put the phone away"
		onclick={close}
	></button>
{/if}

{#if handle === 'tab' && !open}
	<button
		type="button"
		onclick={() => (open = true)}
		class="fixed right-0 top-1/2 -translate-y-1/2 z-40 bg-[var(--bg-secondary)] border border-[var(--border-primary)] text-[var(--text-secondary)] p-2 rounded-l-lg shadow-md hover:bg-[var(--bg-tertiary)] transition"
		title={badges ? `Open your phone (${badges} new)` : 'Open your phone'}
		aria-label={badges ? `Open your phone, ${badges} new` : 'Open your phone'}
	>
		{#if badges}
			<span
				class="absolute -top-2.5 -left-2.5 inline-flex min-w-5 h-5 px-1.5 items-center justify-center rounded-full bg-[var(--accent-primary)] text-[var(--on-accent)] text-xs font-bold tabular-nums border-2 border-[var(--bg-secondary)] box-content"
			>
				{badges}
			</span>
		{/if}
		{@render icon(['M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z'], 'w-5 h-5')}
	</button>
{/if}

<!-- The phone itself. Closed, only its top edge shows above the bottom of the
     screen (or nothing, with the tab); open, it slides up. -->
<div
	class="phone fixed bottom-0 z-40 {anchor} w-[23.5rem] max-w-[calc(100vw-2rem)] {open ? 'phone-open' : handle === 'tab' ? 'phone-away' : ''}"
>
	<div
		class="relative h-[min(47rem,calc(100vh-5.5rem))] rounded-[2.75rem] bg-[var(--bg-tertiary)] border border-[var(--border-secondary)] p-2.5 shadow-[0_30px_80px_-10px_var(--bg-primary)]"
	>
		<div class="relative h-full rounded-[2.2rem] bg-[var(--bg-primary)] border border-[var(--border-primary)] overflow-hidden flex flex-col">
			{#if !open && handle === 'peek'}
				<!-- Asleep: the lock screen's top is the handle that wakes it -->
				<button
					type="button"
					onclick={() => (open = true)}
					class="group absolute inset-0 z-10 flex items-start justify-between gap-3 px-6 pt-3.5 text-left bg-[var(--bg-primary)] hover:bg-[var(--bg-secondary)] transition"
					aria-label={badges ? `Open your phone, ${badges} new` : 'Open your phone'}
				>
					<span class="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
						{@render icon(['M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z'], 'w-4 h-4')}
						Phone
					</span>
					<span class="flex items-center gap-2">
						{#if badges}
							<span
								class="inline-flex min-w-5 h-5 px-1.5 items-center justify-center rounded-full bg-[var(--accent-primary)] text-[var(--on-accent)] text-xs font-bold tabular-nums"
							>
								{badges}
							</span>
						{/if}
						<svg class="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--text-primary)] group-hover:-translate-y-0.5 transition" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 15l7-7 7 7" />
						</svg>
					</span>
				</button>
			{/if}

			<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
			<div class="contents" inert={!open} aria-hidden={!open} onclick={onLink}>
				<!-- Wallpaper: wherever you are, far out of focus -->
				{#if wallpaper && !app}
					{#key wallpaper}
						<img
							src={wallpaper}
							alt=""
							class="absolute inset-0 w-full h-full object-cover scale-125 blur-xl opacity-50"
							onerror={(e) => ((e.currentTarget as HTMLImageElement).style.display = 'none')}
						/>
					{/key}
					<div class="absolute inset-0 bg-gradient-to-b from-[var(--bg-primary)]/50 via-transparent to-[var(--bg-primary)]/80"></div>
				{/if}

				<!-- Status bar -->
				<div class="relative flex items-center justify-between px-7 pt-3 pb-1 text-xs font-semibold tabular-nums flex-shrink-0">
					<span class={PHASE_TEXT[phase.id]}>{timeLabel(game.hour, game.minute)}</span>
					<span class="absolute left-1/2 -translate-x-1/2 top-2.5 w-20 h-5 rounded-full bg-[var(--bg-tertiary)] border border-[var(--border-primary)]"></span>
					<span class="text-[var(--text-secondary)] truncate max-w-[7.5rem]">{game.cityName}</span>
				</div>

				{#if app === null}
					<!-- Home screen -->
					<div class="relative flex-1 min-h-0 flex flex-col px-5 pt-5 pb-3 animate-slide-up">
						<div class="text-center">
							<p class="text-6xl font-semibold tabular-nums leading-none {PHASE_TEXT[phase.id]}">
								{timeLabel(game.hour, game.minute)}
							</p>
							<p class="text-sm text-[var(--text-primary)] mt-2">
								{weekdayLabel(game.day)} · Day {game.day} · <span class={PHASE_TEXT[phase.id]}>{phase.label}</span>
							</p>
						</div>

						{#if upcoming.length > 0}
							<button
								type="button"
								onclick={() => launch('calendar')}
								class="mt-5 w-full text-left px-4 py-3 rounded-2xl bg-[var(--bg-primary)]/70 backdrop-blur border border-[var(--border-primary)] hover:border-[var(--accent-primary)]/50 transition"
							>
								<p class="text-[0.65rem] uppercase tracking-[0.15em] text-[var(--text-muted)]">Up next</p>
								<p class="text-sm font-semibold text-[var(--text-primary)] mt-1 truncate">{upcoming[0].title}</p>
								<p class="text-xs text-[var(--text-secondary)] mt-0.5 truncate tabular-nums">{upcoming[0].detail}</p>
							</button>
						{/if}

						<div class="flex-1 min-h-0 overflow-y-auto mt-6 -mx-1 px-1">
							<div class="grid grid-cols-4 gap-y-5 justify-items-center pt-2">
								{#each homeItems as item ('app' in item ? item.app.id : `folder:${item.folder.id}`)}
									{#if 'app' in item}
										{@render tile(item.app, false)}
									{:else}
										{@render folderTile(item.folder)}
									{/if}
								{/each}
							</div>
						</div>

						<div
							class="mt-3 flex items-center justify-around px-3 py-3 rounded-[1.75rem] bg-[var(--bg-secondary)]/70 backdrop-blur border border-[var(--border-primary)]"
						>
							{#each dock as item (item.id)}
								{@render tile(item, true)}
							{/each}
						</div>

						{#if openFolder}
							<!-- An open folder: its apps over the blurred home screen; a click
							     outside closes it, as does Escape or the home bar -->
							<div class="absolute inset-0 z-20 flex flex-col items-center justify-center px-6 animate-folder-open" role="group" aria-label="{openFolder.label} folder">
								<button
									type="button"
									class="absolute inset-0 bg-[var(--bg-primary)]/55 backdrop-blur-md cursor-default"
									aria-label="Close the folder"
									onclick={() => (folderId = null)}
								></button>
								<h3 class="relative text-2xl font-semibold text-[var(--text-primary)] mb-4 [text-shadow:0_1px_6px_var(--bg-primary)]">
									{openFolder.label}
								</h3>
								<div
									class="relative w-full grid grid-cols-3 gap-y-5 justify-items-center px-4 py-6 rounded-[2rem] bg-[var(--bg-secondary)]/75 backdrop-blur border border-[var(--border-secondary)]"
								>
									{#each openFolder.apps as item (item.id)}
										{@render tile(item, false)}
									{/each}
								</div>
							</div>
						{/if}
					</div>
				{:else}
					<!-- An app -->
					<div class="relative flex items-center gap-2 px-4 {inThread ? 'py-2' : 'pt-3 pb-3'} border-b border-[var(--border-primary)] flex-shrink-0">
						<button
							type="button"
							onclick={back}
							class="p-2 -ml-1 rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)] transition"
							aria-label="Back"
						>
							<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
								<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
							</svg>
						</button>
						{#if unknownId !== null}
							<!-- A number you don't have: no name, no face -->
							<div class="w-9 h-9 rounded-full flex items-center justify-center bg-[var(--bg-tertiary)] text-[var(--text-muted)] flex-shrink-0" aria-hidden="true">
								<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
									<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
								</svg>
							</div>
							<div class="min-w-0 leading-tight">
								<h2 class="text-[0.95rem] font-semibold text-[var(--text-primary)] truncate tabular-nums">{unknownNumber}</h2>
								<p class="text-[0.7rem] text-[var(--text-muted)] truncate">{unknownView?.state === 'blocked' ? 'Blocked' : 'Not in your contacts'}</p>
							</div>
						{:else if threadId !== null}
							<!-- A thread: who it's with, as a messaging app heads it -->
							{@const face = thread?.character.image ?? contacts.find((c) => c.characterId === threadId)?.image}
							{#if face}
								<img src={face} alt="" class="w-9 h-9 rounded-full object-cover object-top flex-shrink-0" />
							{:else}
								<div class="w-9 h-9 rounded-full flex items-center justify-center bg-[var(--bg-tertiary)] text-[var(--text-primary)] text-sm font-bold flex-shrink-0">
									{threadName.charAt(0).toUpperCase()}
								</div>
							{/if}
							<div class="min-w-0 leading-tight">
								<h2 class="text-[0.95rem] font-semibold text-[var(--text-primary)] truncate">{threadName}</h2>
								{#if thread}
									<p class="text-[0.7rem] text-[var(--text-muted)] truncate" title="{Math.round(thread.relationship)} points">
										{relationshipLevel(thread.relationship).label}
									</p>
								{/if}
							</div>
						{:else}
							<h2 class="text-lg font-semibold text-[var(--text-primary)] truncate">{appLabel}</h2>
						{/if}
					</div>

					{#if unknownId !== null}
						<!-- A number you don't have -->
						<div class="relative flex-1 min-h-0 animate-slide-up">
							{#if !unknownView}
								<div class="flex justify-center py-10" role="status" aria-label="Loading">
									<div class="w-6 h-6 border-2 border-[var(--text-primary)] border-t-transparent rounded-full animate-spin"></div>
								</div>
							{:else}
								{#key unknownView.id}
									<UnknownThread data={unknownView} onSaved={(id) => openThread(id)} onChanged={loadContacts} />
								{/key}
							{/if}
						</div>
					{:else if threadId !== null}
						<!-- A text thread: its own scroller and input, edge to edge -->
						<div class="relative flex-1 min-h-0 animate-slide-up">
							{#if !thread}
								<div class="flex justify-center py-10" role="status" aria-label="Loading">
									<div class="w-6 h-6 border-2 border-[var(--text-primary)] border-t-transparent rounded-full animate-spin"></div>
								</div>
							{:else}
								{#key thread.conversationId}
									<TextThread data={thread} embedded onRemoved={closeThread} />
								{/key}
							{/if}
						</div>
					{:else}
					{#key app}
						<div class="relative flex-1 min-h-0 overflow-y-auto px-4 py-5 space-y-7 animate-slide-up">
							{#if notice}
								<div class="p-3 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/10 text-[var(--text-primary)] text-sm" role="status">{notice}</div>
							{/if}
							{#if problem}
								<div class="p-3 rounded-xl border border-[var(--error)]/40 bg-[var(--error)]/10 text-[var(--error)] text-sm" role="alert">{problem}</div>
							{/if}
							{#if isBig(app)}
								{#if !appData[app]}
									<div class="flex justify-center py-10" role="status" aria-label="Loading">
										<div class="w-6 h-6 border-2 border-[var(--text-primary)] border-t-transparent rounded-full animate-spin"></div>
									</div>
								{:else if app === 'markets'}
									<MarketsApp bind:this={bigApp} data={appData.markets} embedded />
								{:else if app === 'hopium'}
									<HopiumApp bind:this={bigApp} data={appData.hopium} embedded />
								{:else if app === 'middleman'}
									<MiddlemanApp bind:this={bigApp} data={appData.middleman} />
								{:else if app === 'spark'}
									<SparkApp data={appData.spark} embedded />
								{:else if app === 'casino'}
									<CasinoApp bind:this={bigApp} data={appData.casino} embedded />
								{:else if app === 'mail'}
									<MailApp bind:this={bigApp} data={appData.mail} />
								{:else}
									<LensApp bind:this={bigApp} data={appData.lens} embedded />
								{/if}
							{:else if app === 'messages'}
								{#if unknown.length > 0}
									<section>
										<h2 class={HEADING}>Unknown numbers</h2>
										<div class={LIST}>
											{#each unknown as item (item.id)}
												<button
													type="button"
													onclick={() => openUnknown(item.id)}
													class="w-full text-left flex items-center gap-3 px-3 py-2.5 border-b border-[var(--border-primary)] last:border-b-0 hover:bg-[var(--bg-tertiary)] transition {item.state === 'blocked' ? 'opacity-60' : ''}"
												>
													<div class="w-11 h-11 rounded-full flex items-center justify-center bg-[var(--bg-tertiary)] text-[var(--text-muted)] flex-shrink-0" aria-hidden="true">
														<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
															<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
														</svg>
													</div>
													<div class="min-w-0 flex-1">
														<div class="flex items-baseline justify-between gap-2">
															<p class="text-sm font-semibold text-[var(--text-primary)] truncate tabular-nums">
																{item.number}
																{#if item.state === 'blocked'}
																	<span class="ml-1 text-[0.65rem] font-normal uppercase tracking-wider text-[var(--text-muted)]">Blocked</span>
																{/if}
															</p>
															{#if item.lastText?.hour != null}
																<span class="text-xs tabular-nums flex-shrink-0 {PHASE_TEXT[phaseAt(item.lastText.hour).id]}">
																	{item.lastText.day === game.day ? '' : `${weekdayLabel(item.lastText.day ?? 1).slice(0, 3)} `}{timeLabel(item.lastText.hour, item.lastText.minute ?? 0)}
																</span>
															{/if}
														</div>
														<p class="text-xs truncate mt-0.5 {item.unread > 0 && item.state !== 'blocked' ? 'text-[var(--text-primary)] font-semibold' : 'text-[var(--text-muted)]'}">
															{#if item.lastText}{item.lastText.mine ? 'You: ' : ''}{item.lastText.content}{/if}
														</p>
													</div>
													{#if item.unread > 0 && item.state !== 'blocked'}
														<span
															class="inline-flex min-w-5 h-5 px-1.5 items-center justify-center rounded-full bg-[var(--accent-primary)] text-[var(--on-accent)] text-xs font-bold tabular-nums flex-shrink-0"
															aria-label="{item.unread} unread"
														>
															{item.unread}
														</span>
													{/if}
												</button>
											{/each}
										</div>
									</section>
								{/if}
								{#if contacts.length === 0 && unknown.length > 0}
									<!-- Only strangers so far -->
								{:else if contacts.length === 0}
									<p class={EMPTY}>No numbers yet. Get to know people around the city, and some may swap numbers with you.</p>
								{:else}
									{#if unknown.length > 0}<h2 class={HEADING}>Contacts</h2>{/if}
									<div class={LIST}>
										{#each contacts as contact (contact.characterId)}
											<!-- Someone who's right here (your encounter) isn't texted: no link -->
											<svelte:element
												this={contact.nearby ? 'div' : 'a'}
												href={contact.nearby ? undefined : `/phone/${contact.characterId}`}
												title={contact.nearby ? `${contact.name} is right here. Talk to them in person.` : undefined}
												class="flex items-center gap-3 px-3 py-2.5 border-b border-[var(--border-primary)] last:border-b-0 transition {contact.nearby
													? 'opacity-60'
													: 'hover:bg-[var(--bg-tertiary)]'}"
											>
												{#if contact.image}
													<img src={contact.image} alt="" class="w-11 h-11 rounded-full object-cover object-top flex-shrink-0" />
												{:else}
													<div class="w-11 h-11 rounded-full flex items-center justify-center bg-[var(--bg-tertiary)] text-[var(--text-primary)] font-bold flex-shrink-0">
														{contact.name.charAt(0).toUpperCase()}
													</div>
												{/if}
												<div class="min-w-0 flex-1">
													<div class="flex items-baseline justify-between gap-2">
														<p class="text-sm font-semibold text-[var(--text-primary)] truncate">
															{contact.name}
															<span class="ml-1 text-[0.65rem] font-normal uppercase tracking-wider text-[var(--text-muted)]">{relationshipLevel(contact.relationship ?? 0).label}</span>
														</p>
														{#if contact.lastText?.hour != null}
															<span class="text-xs tabular-nums flex-shrink-0 {PHASE_TEXT[phaseAt(contact.lastText.hour).id]}">
																{contact.lastText.day === game.day ? '' : `${weekdayLabel(contact.lastText.day ?? 1).slice(0, 3)} `}{timeLabel(contact.lastText.hour, contact.lastText.minute ?? 0)}
															</span>
														{/if}
													</div>
													<p class="text-xs truncate mt-0.5 {contact.unread > 0 && !contact.nearby
														? 'text-[var(--text-primary)] font-semibold'
														: 'text-[var(--text-muted)]'}">
														{#if contact.nearby}
															Here with you
														{:else if contact.lastText}
															{contact.lastText.mine ? 'You: ' : ''}{parseSdImage(contact.lastText.content) ? 'Photo' : contact.lastText.content.split('\n').filter(Boolean).at(-1)}
														{:else}
															{contact.met}
														{/if}
													</p>
												</div>
												{#if contact.unread > 0 && !contact.nearby}
													<span
														class="inline-flex min-w-5 h-5 px-1.5 items-center justify-center rounded-full bg-[var(--accent-primary)] text-[var(--on-accent)] text-xs font-bold tabular-nums flex-shrink-0"
														aria-label="{contact.unread} unread"
													>
														{contact.unread}
													</span>
												{/if}
											</svelte:element>
										{/each}
									</div>
								{/if}
								{#if blocked.length > 0}
									<section>
										<h2 class={HEADING}>Blocked</h2>
										<div class={LIST}>
											{#each blocked as person (person.characterId)}
												<div class="flex items-center gap-3 px-3 py-2.5 border-b border-[var(--border-primary)] last:border-b-0">
													{#if person.image}
														<img src={person.image} alt="" class="w-9 h-9 rounded-full object-cover object-top flex-shrink-0 opacity-60" />
													{:else}
														<div class="w-9 h-9 rounded-full flex items-center justify-center bg-[var(--bg-tertiary)] text-[var(--text-muted)] font-bold flex-shrink-0">
															{person.name.charAt(0).toUpperCase()}
														</div>
													{/if}
													<p class="min-w-0 flex-1 text-sm text-[var(--text-secondary)] truncate">{person.name}</p>
													<button
														type="button"
														onclick={() => unblock(person.characterId)}
														disabled={unblocking !== null}
														class="px-3 py-1 rounded-full text-xs text-[var(--text-primary)] border border-[var(--border-primary)] hover:bg-[var(--bg-tertiary)] disabled:opacity-40 transition flex-shrink-0"
													>
														{unblocking === person.characterId ? 'Unblocking…' : 'Unblock'}
													</button>
												</div>
											{/each}
										</div>
									</section>
								{/if}
							{:else if app === 'activity'}
								{#if data.lately.length === 0}
									<p class={EMPTY}>Nothing yet. What happens in your life shows up here.</p>
								{:else}
									<LifeFeed events={data.lately} day={game.day} />
								{/if}
							{:else if app === 'calendar'}
								{#if upcoming.length === 0}
									<p class={EMPTY}>Nothing coming up. Shifts, meetups, jobs and rent show here.</p>
								{:else}
									<section>
										<h2 class={HEADING}>Coming up</h2>
										<div class={LIST}>
											{#each upcoming as item (`${item.title}:${item.day}:${item.hour}`)}
												<svelte:element
													this={item.href ? 'a' : 'div'}
													href={item.href}
													class="block px-4 py-2.5 border-b border-[var(--border-primary)] last:border-b-0 {item.href ? 'hover:bg-[var(--bg-tertiary)] transition' : ''}"
												>
													<p class="text-sm text-[var(--text-primary)] truncate">{item.title}</p>
													<p class="text-xs text-[var(--text-muted)] mt-0.5 truncate tabular-nums">{item.detail}</p>
												</svelte:element>
											{/each}
										</div>
									</section>
								{/if}
								<HolidaysPanel {game} />
							{:else if app === 'wallet'}
								<section class="text-center pt-2">
									<p class="text-[0.7rem] uppercase tracking-[0.15em] text-[var(--text-muted)]">Cash</p>
									<p class="text-4xl font-semibold text-[var(--text-primary)] tabular-nums mt-1">{formatMoney(game.money)}</p>
									{#if myHome}
										<p class="text-xs text-[var(--text-secondary)] mt-2 tabular-nums">
											Rent {formatMoney(rentShare)} due {game.rentDueDay === game.day ? 'today' : game.rentDueDay === game.day + 1 ? 'tomorrow' : weekdayLabel(game.rentDueDay)}
										</p>
									{/if}
									{#if game.savings > 0 || game.loanBalance > 0}
										<!-- The bank lives in Markets -->
										<button type="button" onclick={() => launch('markets')} class="text-xs text-[var(--text-muted)] mt-1 tabular-nums hover:text-[var(--text-primary)] transition">
											{game.savings > 0 ? `${formatMoney(game.savings)} saved` : ''}{game.savings > 0 && game.loanBalance > 0 ? ' · ' : ''}{game.loanBalance > 0 ? `${formatMoney(game.loanBalance)} owed on credit` : ''} ›
										</button>
									{/if}
								</section>
								<HousingPanel {game} part="owed" />
								<PortfolioCard portfolio={data.portfolio} tickets={data.lottery} day={game.day} />
							{:else if app === 'news'}
								<WhatsOnPanel {game} headline={data.headline} gossip={data.gossip} recaps={data.recaps} />
							{:else if app === 'career'}
								{#if myJob}
									<CareerPanel {game} part="mine" />
									{#if data.office}
										<OfficeCard view={data.office} day={game.day} />
									{/if}
								{:else}
									<p class={EMPTY}>You're unemployed. Jobs are found by asking at the places that have them.</p>
								{/if}
							{:else if app === 'skills'}
								<SkillsPanel skills={game.skills} day={game.day} hour={game.hour} enrollments={data.enrollments} />
							{:else if app === 'people'}
								{#if data.peopleView.everyone.length === 0}
									<p class={EMPTY}>Nobody yet. Everyone you meet shows here, with what you find out about them.</p>
								{/if}
								<PeoplePanel view={data.peopleView} memories={data.memories} day={game.day} />
							{:else if app === 'business'}
								{#if data.business.owned.length === 0}
									<p class={EMPTY}>You don't own a business. Keystone Realty lists the ones for sale.</p>
								{:else}
									<BusinessCard business={data.business} gameId={game.id} />
								{/if}
							{:else if app === 'property'}
								{#if data.property.owned.length === 0}
									<p class={EMPTY}>You don't own any property. Keystone Realty sells places to let out, and they pay you rent every Monday.</p>
								{:else}
									<PropertyCard property={data.property} />
								{/if}
							{:else if app === 'reputation'}
								<UnderworldCard {game} view={data.underworld} />
							{:else if app === 'fights'}
								<FightClubCard view={data.fightClub} />
							{:else if app === 'delivery'}
								<DeliveryPanel {game} part="app" />
							{:else if app === 'goals'}
								<GoalsPanel {game} goals={data.goals} />
							{:else if app === 'memories'}
								<!-- What the characters remember: the same summaries their prompts recall -->
								{#if data.memories.length === 0}
									<p class={EMPTY}>Nothing yet. Conversations are remembered once they end.</p>
								{:else}
									<div class={LIST}>
										{#each data.memories as memory (memory.key)}
											<div class="border-b border-[var(--border-primary)] last:border-b-0">
												<button
													type="button"
													onclick={() => (openMemory = openMemory === memory.key ? null : memory.key)}
													aria-expanded={openMemory === memory.key}
													class="w-full text-left px-4 py-2.5 hover:bg-[var(--bg-tertiary)] transition"
												>
													<div class="flex items-start justify-between gap-2">
														<div class="min-w-0 flex-1">
															<p class="text-sm text-[var(--text-primary)] truncate">{memory.characterName}</p>
															<p class="text-xs text-[var(--text-muted)] mt-0.5 truncate">{memory.heading}</p>
														</div>
														<span class="text-[var(--text-muted)] text-xs flex-shrink-0 mt-0.5 transition-transform {openMemory === memory.key ? 'rotate-90' : ''}">›</span>
													</div>
												</button>
												{#if openMemory === memory.key}
													<div class="px-4 pb-3">
														<p class="text-sm text-[var(--text-secondary)] leading-relaxed">{memory.summary}</p>
														<a href={memory.href} class="inline-block mt-2 text-xs text-[var(--text-muted)] hover:text-[var(--accent-primary)] transition">
															Read the conversation →
														</a>
													</div>
												{/if}
											</div>
										{/each}
									</div>
								{/if}
							{/if}
						</div>
					{/key}
					{/if}
				{/if}

				<!-- Home bar: back to the home screen, then away -->
				<button
					type="button"
					onclick={home}
					class="group relative flex-shrink-0 w-full pt-2 pb-2.5 flex justify-center"
					aria-label={app ? 'Home screen' : 'Put the phone away'}
				>
					<span class="w-28 h-1.5 rounded-full bg-[var(--text-muted)] group-hover:bg-[var(--text-primary)] transition"></span>
				</button>
			</div>
		</div>
	</div>
</div>

<style>
	/* Closed, the phone sits below the screen with its top edge showing */
	.phone {
		transform: translateY(calc(100% - 3.75rem));
		transition: transform 0.35s cubic-bezier(0.2, 0.9, 0.3, 1);
	}
	.phone-away {
		transform: translateY(105%);
		visibility: hidden;
		transition:
			transform 0.35s cubic-bezier(0.2, 0.9, 0.3, 1),
			visibility 0s 0.35s;
	}
	.phone:not(.phone-open):not(.phone-away):hover {
		transform: translateY(calc(100% - 4.25rem));
	}
	.phone-open {
		transform: translateY(-1.25rem);
	}
	/* A folder grows open from the middle, as on a real phone */
	@keyframes folder-open {
		from {
			transform: scale(0.85);
			opacity: 0;
		}
		to {
			transform: scale(1);
			opacity: 1;
		}
	}
	.animate-folder-open {
		animation: folder-open 0.2s ease-out;
	}
	@media (prefers-reduced-motion: reduce) {
		.phone {
			transition: none;
		}
		.animate-folder-open {
			animation: none;
		}
	}
</style>

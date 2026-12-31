import { db } from '../db';
import { games, lifeEvents, mailboxes, mails } from '../db/schema';
import type { Game, Mail, NewMail } from '../db/schema';
import { and, asc, desc, eq, gt, isNotNull, lt, lte, ne, sql } from 'drizzle-orm';
import { gameService, type ActionResult } from './gameService';
import { GameActionError } from './gameActionError';
import { computerService } from './computerService';
import { employmentService } from './employmentService';
import { encounterService, NO_ENCOUNTER } from './encounterService';
import { lifeService, registerCatchUp } from './lifeService';
import { memoryService } from './memoryService';
import { personaService } from './personaService';
import { reputationService } from './reputationService';
import { socialService } from './socialService';
import { textService } from './textService';
import { getLocation } from '$lib/game/city';
import { MINUTES_PER_DAY, addMinutes, durationLabel } from '$lib/game/clock';
import { absMinutes, getCareer, jobAtRank, jobFor, shiftLabel, workdaysLabel } from '$lib/game/jobs';
import {
	ANSWER_DAYS,
	BANK_SENDER,
	FILTERED,
	JOB_LATE_MINUTES,
	MAILS,
	MAILS_PER_DAY,
	MAIL_WEIGHTS,
	NO_SHOW_STANDING,
	REPORT_XP,
	brandPay,
	fillMail,
	getMail,
	jobPay,
	jobStart,
	mailFits,
	noticeFor,
	recruiterOffer,
	whenLabel,
	type MailAction,
	type MailDef,
	type MailFolder,
	type MailJobView,
	type MailKind,
	type MailNotice,
	type MailView
} from '$lib/game/mail';
import { formatMoney } from '$lib/game/money';
import { STARVING_AT, spendTime } from '$lib/game/needs';
import { nextTextGap } from '$lib/game/textPacing';
import { skimAmount } from '$lib/game/unknownNumbers';

const cents = (n: number) => Math.round(n * 100) / 100;
const nowOf = (game: Pick<Game, 'day' | 'hour' | 'minute'>) => absMinutes(game.day, game.hour, game.minute);
const between = (min: number, max: number) => min + Math.random() * (max - min);

function blockedOf(box: { blocked: string }): string[] {
	try {
		return JSON.parse(box.blocked);
	} catch {
		return [];
	}
}

/** A mail another system sends you. */
export interface OutgoingMail {
	/** What it is, for telling mails apart ("rent-paid"). */
	mailId: string;
	from: string;
	address: string;
	subject: string;
	body: string;
	/** When it comes, absMinutes; now if left out. */
	at?: number;
	/** Money that comes with it, paid in as it arrives. */
	pays?: number;
}

/**
 * Your email ($lib/game/mail.ts): the catch-up `mail` writes the notices from
 * the life's feed, brings the rest at its own pace, lets offers lapse and
 * settles what a mail does as it arrives (money in, a skimmed card). Reading,
 * answering and filing take no time; doing the work you agreed to does.
 * Which mails are fakes stays on the server.
 */
class MailService {
	// ── Sending ────────────────────────────────────────────────────────────

	private async box(gameId: number) {
		const [row] = await db.select().from(mailboxes).where(eq(mailboxes.gameId, gameId)).limit(1);
		return row ?? null;
	}

	/** Where a mail lands: spam if you've sent its sender there. */
	private folderFor(address: string, blocked: readonly string[], filtered = false): MailFolder {
		return filtered || blocked.includes(address) ? 'spam' : 'inbox';
	}

	/** Send a mail from any system (`{name}` and `{city}` are filled in). */
	async send(game: Game, userId: number, mail: OutgoingMail): Promise<void> {
		const box = await this.box(game.id);
		const words = await this.words(game, userId);
		await db.insert(mails).values({
			gameId: game.id,
			mailId: mail.mailId,
			fromName: fillMail(mail.from, words),
			address: mail.address,
			subject: fillMail(mail.subject, words),
			body: fillMail(mail.body, words),
			folder: this.folderFor(mail.address, box ? blockedOf(box) : []),
			sentAt: mail.at ?? nowOf(game),
			...(mail.pays ? { amount: mail.pays, effect: 'pay' as const } : {})
		});
	}

	private async words(game: Game, userId: number): Promise<Record<string, string>> {
		return { name: (await personaService.getActiveUserInfo(userId)).name, city: game.cityName };
	}

	/** Notices for every feed line since the last look, a day's lines for one notice in one mail. */
	private async writeNotices(game: Game, eventId: number, words: Record<string, string>, blocked: string[]): Promise<void> {
		const events = await db
			.select()
			.from(lifeEvents)
			.where(and(eq(lifeEvents.gameId, game.id), gt(lifeEvents.id, eventId)))
			.orderBy(asc(lifeEvents.id));
		if (events.length === 0) return;
		// Claimed first (compare-and-set), so two catch-ups at once can't both write them
		const claimed = await db
			.update(mailboxes)
			.set({ eventId: events[events.length - 1].id })
			.where(and(eq(mailboxes.gameId, game.id), eq(mailboxes.eventId, eventId)))
			.returning({ id: mailboxes.gameId });
		if (claimed.length === 0) return;

		const grouped = new Map<string, { notice: MailNotice; at: number; lines: string[] }>();
		for (const event of events) {
			const notice = noticeFor(event);
			if (!notice) continue;
			const key = `${notice.id}:${event.day}`;
			const group = grouped.get(key) ?? { notice, at: absMinutes(event.day, event.hour, event.minute), lines: [] };
			group.lines.push(event.text);
			grouped.set(key, group);
		}
		if (grouped.size === 0) return;
		await db.insert(mails).values(
			[...grouped.values()].map(({ notice, at, lines }) => ({
				gameId: game.id,
				mailId: notice.id,
				fromName: notice.from,
				address: notice.address,
				subject: notice.subject,
				body: [`Dear ${words.name},`, notice.opening, ...lines, notice.closing, notice.from].join('\n\n'),
				folder: this.folderFor(notice.address, blocked),
				sentAt: at
			}))
		);
	}

	/** One mail for this moment, of a sort drawn by MAIL_WEIGHTS; the one of it you've gone longest without. */
	private async compose(game: Game, at: number, words: Record<string, string>, blocked: string[]): Promise<NewMail | null> {
		const last = new Map<string, number>();
		for (const row of await db
			.select({ mailId: mails.mailId, at: sql<number>`max(${mails.sentAt})` })
			.from(mails)
			.where(eq(mails.gameId, game.id))
			.groupBy(mails.mailId)) {
			last.set(row.mailId, row.at);
		}
		const kinds = Object.keys(MAIL_WEIGHTS) as MailKind[];
		while (kinds.length > 0) {
			let roll = Math.random() * kinds.reduce((sum, k) => sum + MAIL_WEIGHTS[k], 0);
			const kind = kinds.find((k) => (roll -= MAIL_WEIGHTS[k]) < 0) ?? kinds[0];
			const pool = MAILS.filter((m) => m.kind === kind && mailFits(m, game) && !(m.once && last.has(m.id)))
				.map((def) => ({ def, order: last.get(def.id) ?? -Math.random() }))
				.sort((a, b) => a.order - b.order);
			for (const { def } of pool) {
				const mail = await this.write(game, def, at, words, blocked);
				if (mail) return mail;
			}
			// Nothing of that sort for this life now: draw another
			kinds.splice(kinds.indexOf(kind), 1);
		}
		return null;
	}

	/** Write one of MAILS for this life, or null when it doesn't work out (no free day, no such job). */
	private async write(game: Game, def: MailDef, at: number, words: Record<string, string>, blocked: string[]): Promise<NewMail | null> {
		const filled = def.fill ? def.fill(game) : {};
		if (!filled) return null;
		const all: Record<string, string> = { ...words, ...filled };
		const set: Partial<NewMail> = {};
		const lapses = at + ANSWER_DAYS * MINUTES_PER_DAY;

		if (def.kind === 'job' && def.job) {
			set.state = 'open';
			set.amount = jobPay(def.job, game.skills);
			if (def.job.locationId) {
				const agreed = await this.accepted(game.id);
				const taken = agreed.filter((m) => m.startAt !== null).map((m) => Math.floor(m.startAt! / MINUTES_PER_DAY) + 1);
				const start = jobStart(def.job, game, at, taken);
				if (start === null) return null;
				set.startAt = start;
				set.answerBy = start;
				set.endAt = start + JOB_LATE_MINUTES;
				all.when = whenLabel(start);
				all.place = getLocation(def.job.locationId).name;
			} else {
				set.endAt = lapses;
				set.answerBy = lapses;
			}
		} else if (def.kind === 'survey' && def.job) {
			set.state = 'open';
			set.amount = jobPay(def.job, game.skills);
			set.answerBy = lapses;
		} else if (def.kind === 'brand') {
			set.state = 'open';
			set.amount = brandPay(game.followers);
			set.answerBy = lapses;
			all.followers = game.followers.toLocaleString('en-US');
		} else if (def.kind === 'recruiter') {
			const job = recruiterOffer(game);
			if (!job) return null;
			const current = jobFor(game);
			set.state = 'open';
			set.answerBy = lapses;
			set.career = `${job.id}:${job.rank}`;
			all.title = job.title;
			all.place = getLocation(job.locationId).name;
			all.wage = formatMoney(job.hourlyPay);
			all.days = workdaysLabel(job);
			all.shift = shiftLabel(job);
			all.instead = current ? `, though you'd be leaving your job as ${current.title}` : '';
		} else if (def.kind === 'windfall' && def.pays) {
			set.state = 'open';
			set.amount = Math.round(between(def.pays.min, def.pays.max));
			set.answerBy = lapses;
		} else if (def.kind === 'phish') {
			set.state = 'open';
			set.amount = def.fee ?? 0;
			set.answerBy = lapses;
		}
		if (set.amount) all.pay = formatMoney(set.amount);
		all.due = whenLabel(lapses);

		return {
			gameId: game.id,
			mailId: def.id,
			fromName: fillMail(def.from, all),
			address: def.address,
			subject: fillMail(def.subject, all),
			body: fillMail(def.body, all),
			folder: this.folderFor(def.address, blocked, Math.random() < FILTERED[def.kind]),
			sentAt: at,
			...set
		};
	}

	// ── The catch-up ───────────────────────────────────────────────────────

	async catchUp(game: Game, userId: number): Promise<Partial<Game> | void> {
		const now = nowOf(game);
		const box = await this.box(game.id);
		if (!box) return this.open(game, userId, now);
		const words = await this.words(game, userId);
		const blocked = blockedOf(box);

		await this.writeNotices(game, box.eventId, words, blocked);

		let next = box.nextAt;
		while (next <= now) {
			const after = next + (nextTextGap(MAILS_PER_DAY) ?? MINUTES_PER_DAY);
			const claimed = await db
				.update(mailboxes)
				.set({ nextAt: after })
				.where(and(eq(mailboxes.gameId, game.id), eq(mailboxes.nextAt, next)))
				.returning({ id: mailboxes.gameId });
			if (claimed.length === 0) break;
			const mail = await this.compose(game, next, words, blocked);
			if (mail) await db.insert(mails).values(mail);
			next = after;
		}

		await this.lapse(game, now, words);
		return this.settle(game, now);
	}

	/** A life's first mail: the address is set up, and the feed so far isn't written up. */
	private async open(game: Game, userId: number, now: number): Promise<void> {
		const [latest] = await db
			.select({ id: lifeEvents.id })
			.from(lifeEvents)
			.where(eq(lifeEvents.gameId, game.id))
			.orderBy(desc(lifeEvents.id))
			.limit(1);
		const made = await db
			.insert(mailboxes)
			.values({ gameId: game.id, eventId: latest?.id ?? 0, nextAt: now + Math.round((nextTextGap(MAILS_PER_DAY) ?? 0) / 4) })
			.onConflictDoNothing()
			.returning({ id: mailboxes.gameId });
		if (made.length === 0) return;
		await this.send(game, userId, {
			mailId: 'welcome',
			from: 'CityMail',
			address: 'hello@citymail.city',
			subject: 'Your new address is ready',
			body: [
				'Dear {name},',
				"Welcome to CityMail. Your landlord, your bank and your work will write to you here, and so will people with something to offer. Some of it is good. Some of it is Gary.",
				"A word about strangers. Real firms in {city} know your name, write from an address ending in .city, and never ask you to pay to be paid. If a mail gets those wrong, don't press its button. Report it.",
				"Look in Spam now and then. The filter means well.",
				'CityMail'
			].join('\n\n')
		});
	}

	/** Offers nobody answered go; jobs you agreed to and didn't do let someone down. */
	private async lapse(game: Game, now: number, words: Record<string, string>): Promise<void> {
		await db
			.update(mails)
			.set({ state: 'expired' })
			.where(and(eq(mails.gameId, game.id), eq(mails.state, 'open'), isNotNull(mails.answerBy), lt(mails.answerBy, now)));
		const missed = await db
			.update(mails)
			.set({ state: 'missed' })
			.where(and(eq(mails.gameId, game.id), eq(mails.state, 'accepted'), lt(mails.endAt, now)))
			.returning();
		for (const mail of missed) {
			await reputationService.bump(game, 'standing', NO_SHOW_STANDING, 'let down a client');
			const at = addMinutes(1, 0, 0, mail.endAt!);
			await lifeService.log(game, 'mail', `You said yes to ${mail.fromName} and never delivered. Word gets around.`, 'bad', at);
			await db.insert(mails).values({
				gameId: game.id,
				mailId: 'no-show',
				fromName: mail.fromName,
				address: mail.address,
				subject: `Re: ${mail.subject}`,
				body: `${words.name},\n\n${mail.startAt !== null ? 'We waited an hour for you, then we found someone else.' : "The deadline has been and gone, and there's nothing here from you. We found someone else."}\n\nWe won't be sending the money, obviously.\n\n${mail.fromName}`,
				sentAt: mail.endAt!
			});
		}
	}

	/** What mails do as they arrive: money you were promised, or a card that's been skimmed. */
	private async settle(game: Game, now: number): Promise<Partial<Game> | void> {
		const due = await db
			.select()
			.from(mails)
			.where(and(eq(mails.gameId, game.id), isNotNull(mails.effect), lte(mails.sentAt, now)))
			.orderBy(asc(mails.sentAt));
		let money = game.money;
		for (const mail of due) {
			const skimmed = mail.effect === 'skim' ? skimAmount(money) : 0;
			// Claimed once, so it can't pay (or drain) twice
			const claimed = await db
				.update(mails)
				.set({ effect: null, body: fillMail(mail.body, { amount: formatMoney(skimmed) }) })
				.where(and(eq(mails.id, mail.id), isNotNull(mails.effect)))
				.returning({ id: mails.id });
			if (claimed.length === 0) continue;
			const at = addMinutes(1, 0, 0, mail.sentAt);
			if (mail.effect === 'pay') {
				money = cents(money + mail.amount);
				await lifeService.log(game, 'mail', `${mail.fromName} sent you ${formatMoney(mail.amount)}. It was real.`, 'good', at);
			} else if (skimmed > 0) {
				money = cents(money - skimmed);
				await lifeService.log(game, 'scam', `Charges you don't recognise on your card: ${formatMoney(skimmed)} gone. The email you answered was a fake.`, 'bad', at);
			}
		}
		if (money !== game.money) return { money };
	}

	// ── Reading ────────────────────────────────────────────────────────────

	private accepted(gameId: number): Promise<Mail[]> {
		return db
			.select()
			.from(mails)
			.where(and(eq(mails.gameId, gameId), eq(mails.state, 'accepted')))
			.orderBy(asc(mails.endAt));
	}

	/** Unread in the inbox, for the badge. */
	async unread(game: Game): Promise<number> {
		const rows = await db
			.select({ id: mails.id })
			.from(mails)
			.where(and(eq(mails.gameId, game.id), eq(mails.folder, 'inbox'), eq(mails.read, false), lte(mails.sentAt, nowOf(game))));
		return rows.length;
	}

	/** Jobs you've said yes to, soonest first. */
	async jobs(game: Game): Promise<MailJobView[]> {
		return (await this.accepted(game.id)).flatMap((mail) => {
			const job = getMail(mail.mailId)?.job;
			if (!job) return [];
			return {
				id: mail.id,
				title: mail.subject,
				from: mail.fromName,
				locationId: job.locationId,
				startAt: mail.startAt,
				endAt: mail.endAt!,
				minutes: job.minutes,
				pay: mail.amount,
				label: job.label
			};
		});
	}

	/** Every mail that has come, newest first. Nothing in it says which are fakes. */
	async view(game: Game): Promise<MailView[]> {
		const rows = await db
			.select()
			.from(mails)
			.where(and(eq(mails.gameId, game.id), ne(mails.folder, 'gone'), lte(mails.sentAt, nowOf(game))))
			.orderBy(desc(mails.sentAt), desc(mails.id));
		return rows.map((mail) => ({
			id: mail.id,
			from: mail.fromName,
			address: mail.address,
			subject: mail.subject,
			body: mail.body,
			folder: mail.folder,
			read: mail.read,
			state: mail.state,
			sentAt: mail.sentAt,
			status: this.statusOf(mail),
			actions: this.actionsOf(mail, game)
		}));
	}

	private statusOf(mail: Mail): string | null {
		switch (mail.state) {
			case 'open':
				return mail.answerBy === null ? null : `Answer by ${whenLabel(mail.answerBy)}`;
			case 'accepted':
				return mail.startAt !== null
					? `You said yes. Be there ${whenLabel(mail.startAt)}, an hour late at most.`
					: `You said yes. Done on your computer by ${whenLabel(mail.endAt!)}.`;
			case 'done':
				return 'Done';
			case 'declined':
				return 'You said no';
			case 'expired':
				return 'This offer has passed';
			case 'missed':
				return 'You let them down';
			case 'reported':
				return 'You reported this one, and it was a fake';
			default:
				return null;
		}
	}

	private actionsOf(mail: Mail, game: Game): MailAction[] {
		const def = getMail(mail.mailId);
		if (!def) return [];
		if (mail.state === 'accepted' && def.job) {
			const problem = this.workProblem(mail, def, game);
			return [
				{
					id: 'work',
					label: `Do it · ${durationLabel(def.job.minutes)}`,
					passes: { label: def.job.label, minutes: def.job.minutes },
					...(problem ? { problem } : {})
				}
			];
		}
		if (mail.state !== 'open') return [];
		switch (def.kind) {
			case 'job':
				return [
					{ id: 'accept', label: `Say yes · ${formatMoney(mail.amount)}` },
					{ id: 'decline', label: 'No, thanks' }
				];
			case 'brand':
				return [
					{ id: 'accept', label: `Post it · ${formatMoney(mail.amount)}` },
					{ id: 'decline', label: 'No, thanks' }
				];
			case 'recruiter':
				return [
					{ id: 'accept', label: 'Take the job' },
					{ id: 'decline', label: 'No, thanks' }
				];
			case 'survey':
				return [
					{
						id: 'work',
						label: `Fill it in · ${durationLabel(def.job!.minutes)}`,
						passes: { label: def.job!.label, minutes: def.job!.minutes }
					}
				];
			// The same button on the real ones and the fakes; only a fee shows
			case 'windfall':
				return [{ id: 'accept', label: def.button! }];
			case 'phish':
				return [{ id: 'accept', label: mail.amount > 0 ? `${def.button} · ${formatMoney(mail.amount)}` : def.button! }];
			default:
				return [];
		}
	}

	/** Why you can't do an agreed job right now, or null. */
	private workProblem(mail: Mail, def: MailDef, game: Game): string | null {
		const now = nowOf(game);
		if (def.kind === 'job' && def.job!.locationId === null) {
			try {
				computerService.assertAtComputer(game);
			} catch (error) {
				return error instanceof Error ? error.message : 'You need your computer';
			}
		} else if (def.job!.locationId !== null) {
			const place = getLocation(def.job!.locationId);
			if (now < mail.startAt!) return `It starts ${whenLabel(mail.startAt!)}`;
			if (game.locationId !== place.id) return `It's at ${place.name}`;
		}
		if (game.hunger >= STARVING_AT) return "You're too hungry to work. Eat something first.";
		return null;
	}

	// ── What you do with it ────────────────────────────────────────────────

	private async find(gameId: number, userId: number, mailId: unknown): Promise<{ game: Game; mail: Mail } | null> {
		const found = await gameService.getGameById(gameId, userId);
		if (!found) return null;
		// Anything that has lapsed by now lapses before you answer it
		const game = await lifeService.catchUp(found, userId);
		const [mail] =
			typeof mailId === 'number' && Number.isInteger(mailId)
				? await db
						.select()
						.from(mails)
						.where(and(eq(mails.id, mailId), eq(mails.gameId, gameId), lte(mails.sentAt, nowOf(game))))
						.limit(1)
				: [];
		if (!mail) throw new GameActionError('No such mail', 404);
		return { game, mail };
	}

	/** Take it from one state to the next, once: a 409 if it had already moved on. */
	private async claim(mail: Mail, state: Mail['state']): Promise<void> {
		const claimed = await db
			.update(mails)
			.set({ state, read: true })
			.where(and(eq(mails.id, mail.id), eq(mails.state, mail.state)))
			.returning({ id: mails.id });
		if (claimed.length === 0) throw new GameActionError("You've already answered that", 409);
	}

	async read(gameId: number, userId: number, mailId: unknown) {
		const found = await this.find(gameId, userId, mailId);
		if (!found) return null;
		await db.update(mails).set({ read: true }).where(eq(mails.id, found.mail.id));
		return { ok: true };
	}

	/** Mark everything in a folder read. */
	async readAll(gameId: number, userId: number, folder: unknown) {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		if (folder !== 'inbox' && folder !== 'spam') throw new GameActionError('No such folder', 400);
		await db
			.update(mails)
			.set({ read: true })
			.where(and(eq(mails.gameId, gameId), eq(mails.folder, folder), lte(mails.sentAt, nowOf(game))));
		return { ok: true };
	}

	/** Say yes, or press the button. Takes no time. */
	async accept(gameId: number, userId: number, mailId: unknown): Promise<{ game: Game; notice: string } | null> {
		const found = await this.find(gameId, userId, mailId);
		if (!found) return null;
		const { game, mail } = found;
		const def = getMail(mail.mailId);
		if (!def || mail.state !== 'open') throw new GameActionError('There is nothing to answer', 409);

		switch (def.kind) {
			case 'job': {
				if (mail.startAt !== null) {
					const clash = (await this.accepted(gameId)).find(
						(m) => m.startAt !== null && m.startAt < mail.startAt! + def.job!.minutes && mail.startAt! < m.startAt + (getMail(m.mailId)?.job?.minutes ?? 0)
					);
					if (clash) throw new GameActionError(`You've already promised that time to ${clash.fromName}`, 409);
				}
				await this.claim(mail, 'accepted');
				return {
					game,
					notice: mail.startAt !== null ? `You said yes. It's in your calendar for ${whenLabel(mail.startAt)}.` : `You said yes. It's due by ${whenLabel(mail.endAt!)}.`
				};
			}
			case 'brand': {
				await this.claim(mail, 'done');
				await socialService.post(gameId, userId, def.caption, false);
				const updated = await this.pay(game, mail.amount);
				await lifeService.log(updated, 'social', `${mail.fromName} paid you ${formatMoney(mail.amount)} for a post on Lens.`, 'good');
				return { game: updated, notice: `Posted, and ${formatMoney(mail.amount)} is yours.` };
			}
			case 'recruiter': {
				const [careerId, rank] = (mail.career ?? '').split(':');
				const career = getCareer(careerId);
				if (!career) throw new GameActionError('That job is gone', 409);
				if (game.jobId === career.id) throw new GameActionError('You already work there', 409);
				await this.claim(mail, 'done');
				const updated = await employmentService.startAt(game, userId, career.id, Number(rank));
				const job = jobAtRank(career, Number(rank));
				return { game: updated, notice: `You start as ${job.title} at ${getLocation(job.locationId).name}. ${workdaysLabel(job)}, ${shiftLabel(job)}.` };
			}
			case 'windfall': {
				await this.claim(mail, 'done');
				await db.insert(mails).values({
					gameId,
					mailId: `${def.id}-paid`,
					fromName: mail.fromName,
					address: mail.address,
					subject: `Re: ${mail.subject}`,
					body: `Thank you for your answer. ${formatMoney(mail.amount)} has been paid into your account today.\n\n${mail.fromName}`,
					amount: mail.amount,
					effect: 'pay',
					sentAt: nowOf(game) + Math.round(between(MINUTES_PER_DAY / 2, MINUTES_PER_DAY * 2))
				});
				return { game, notice: "Sent. They'll be in touch." };
			}
			case 'phish': {
				if (game.money < mail.amount) throw new GameActionError(`You don't have ${formatMoney(mail.amount)}`, 409);
				await this.claim(mail, 'done');
				const updated = mail.amount > 0 ? await this.pay(game, -mail.amount) : game;
				if (mail.amount > 0) await lifeService.log(updated, 'scam', `You sent ${formatMoney(mail.amount)} to ${mail.fromName}.`, 'neutral');
				await db.insert(mails).values({
					gameId,
					mailId: 'bank-skim',
					fromName: BANK_SENDER.from,
					address: BANK_SENDER.address,
					subject: 'Unusual activity on your card',
					body: `Dear ${(await personaService.getActiveUserInfo(userId)).name},\n\nSomeone used your card details for {amount} of charges before we stopped the card. We've sent you a new one, but we can't get the money back.\n\nWe traced it to an email from ${mail.address}: ${def.con}. The address gives them away more often than not.\n\n${BANK_SENDER.from}`,
					effect: 'skim',
					sentAt: nowOf(game) + Math.round(between(MINUTES_PER_DAY / 2, MINUTES_PER_DAY))
				});
				return { game: updated, notice: "Sent. They'll be in touch." };
			}
			default:
				throw new GameActionError('There is nothing to answer', 409);
		}
	}

	private async pay(game: Game, amount: number): Promise<Game> {
		const [updated] = await db
			.update(games)
			.set({ money: sql`round(${games.money} + ${amount}, 2)`, updatedAt: new Date() })
			.where(eq(games.id, game.id))
			.returning();
		return updated;
	}

	async decline(gameId: number, userId: number, mailId: unknown) {
		const found = await this.find(gameId, userId, mailId);
		if (!found) return null;
		if (found.mail.state !== 'open') throw new GameActionError('There is nothing to answer', 409);
		await this.claim(found.mail, 'declined');
		return { game: found.game, notice: 'You said no.' };
	}

	/** Do a job you agreed to, or fill in a survey: its minutes, then the pay and what you learned. */
	async work(gameId: number, userId: number, mailId: unknown): Promise<(ActionResult & { notice: string }) | null> {
		const found = await this.find(gameId, userId, mailId);
		if (!found) return null;
		const { game, mail } = found;
		const def = getMail(mail.mailId);
		const ready = def?.job && mail.state === (def.kind === 'survey' ? 'open' : 'accepted');
		if (!def?.job || !ready) throw new GameActionError("There's nothing to do", 409);
		if (game.encounterConversationId !== null) throw new GameActionError("You're talking to someone in person. Finish that first.", 409);
		const problem = this.workProblem(mail, def, game);
		if (problem) throw new GameActionError(problem, 409);
		await this.claim(mail, 'done');

		const { skill, xp, minutes } = def.job;
		const gained = skill && xp ? await lifeService.gainSkill(game, skill, xp) : null;
		const spent = spendTime(game, minutes);
		const [updated] = await db
			.update(games)
			.set({
				money: cents(game.money + mail.amount),
				...(gained ? { skills: gained.skills } : {}),
				...(spent.passedOut === null ? await encounterService.roll(userId, game.id, game.locationId, 'waited', spent.set) : NO_ENCOUNTER),
				...spent.set,
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		await lifeService.log(updated, 'mail', `${mail.fromName} paid you ${formatMoney(mail.amount)}${def.kind === 'survey' ? ' for a survey' : ' for a job well done'}.`, 'good');
		memoryService.summariseEnded(gameId, userId);
		textService.missedMeetups(gameId, userId);
		gameService.maybeTextFirst(updated, userId, spent.passedOut);
		return {
			game: await lifeService.catchUp(updated, userId),
			passedOut: spent.passedOut,
			notice: `Done. ${mail.fromName} paid you ${formatMoney(mail.amount)}.`
		};
	}

	/**
	 * Report a mail. A fake is caught (a little logic); anything else goes to
	 * spam, and so does whatever its sender writes from now on.
	 */
	async report(gameId: number, userId: number, mailId: unknown): Promise<{ game: Game; notice: string } | null> {
		const found = await this.find(gameId, userId, mailId);
		if (!found) return null;
		const { game, mail } = found;
		const def = getMail(mail.mailId);
		if (def?.kind === 'phish' && (mail.state === 'open' || mail.state === 'expired')) {
			await this.claim(mail, 'reported');
			await db.update(mails).set({ folder: 'trash' }).where(eq(mails.id, mail.id));
			const { skills } = await lifeService.gainSkill(game, 'logic', REPORT_XP);
			const [updated] = await db.update(games).set({ skills, updatedAt: new Date() }).where(eq(games.id, gameId)).returning();
			return { game: updated, notice: `Well spotted: it was ${def.con}. +${REPORT_XP} logic XP.` };
		}
		await db.update(mails).set({ folder: 'spam', read: true }).where(eq(mails.id, mail.id));
		await this.block(gameId, mail.address, true);
		return { game, notice: `Mail from ${mail.fromName} goes to Spam from now on.` };
	}

	private async block(gameId: number, address: string, on: boolean): Promise<void> {
		const box = await this.box(gameId);
		if (!box) return;
		const rest = blockedOf(box).filter((a) => a !== address);
		await db
			.update(mailboxes)
			.set({ blocked: JSON.stringify(on ? [...rest, address] : rest) })
			.where(eq(mailboxes.gameId, gameId));
	}

	/** To the trash, or back to the inbox (which lets its sender out of spam). */
	async move(gameId: number, userId: number, mailId: unknown, folder: unknown) {
		const found = await this.find(gameId, userId, mailId);
		if (!found) return null;
		const { game, mail } = found;
		if (folder !== 'inbox' && folder !== 'trash') throw new GameActionError('No such folder', 400);
		await db.update(mails).set({ folder, read: true }).where(eq(mails.id, mail.id));
		if (folder === 'inbox' && mail.folder === 'spam') await this.block(gameId, mail.address, false);
		return { game, notice: folder === 'trash' ? 'Moved to the trash.' : 'Moved to your inbox.' };
	}

	/** Empty the trash. The rows stay ('gone'), so what comes once in a life still does. */
	async emptyTrash(gameId: number, userId: number) {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		await db
			.update(mails)
			.set({ folder: 'gone' })
			.where(and(eq(mails.gameId, gameId), eq(mails.folder, 'trash')));
		return { game, notice: 'Trash emptied.' };
	}
}

export const mailService = new MailService();

registerCatchUp('mail', (game, userId) => mailService.catchUp(game, userId));

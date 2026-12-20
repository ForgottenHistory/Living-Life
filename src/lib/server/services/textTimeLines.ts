import type { Message } from '../db/schema';
import { parseSdImage, photoLine } from '$lib/sdImage';
import { durationLabel, minutesBetween, TEXT_GAP_MINUTES, timeLabel, weekdayLabel } from '$lib/game/clock';

type Moment = { day: number; hour: number; minute: number };

/** "Tuesday (day 2), 08:10" */
export function stampLabel(t: Moment): string {
	return `${weekdayLabel(t.day)} (day ${t.day}), ${timeLabel(t.hour, t.minute)}`;
}

/** An encounter remembered in a text thread's timeline: when it began, where, and its summary. */
export interface InPerson {
	/** Null for encounters from before the time and place were recorded. */
	day: number | null;
	hour: number | null;
	minute: number | null;
	place: string | null;
	summary: string;
}

function sentAt(m: Message): Moment | null {
	return m.sentDay !== null && m.sentHour !== null && m.sentMinute !== null
		? { day: m.sentDay, hour: m.sentHour, minute: m.sentMinute }
		: null;
}

function momentOf(e: InPerson): Moment | null {
	return e.day !== null && e.hour !== null && e.minute !== null ? { day: e.day, hour: e.hour, minute: e.minute } : null;
}

const toMinutes = (t: Moment) => (t.day * 24 + t.hour) * 60 + t.minute;

/** A marker line in the timeline (role 'system': printed without a name). */
function marker(content: string, n: number, like: Message | undefined): Message {
	return {
		id: -n - 1,
		conversationId: like?.conversationId ?? 0,
		role: 'system',
		content,
		swipes: null,
		currentSwipe: 0,
		senderName: null,
		senderAvatar: null,
		reasoning: null,
		reaction: null,
		sentDay: null,
		sentHour: null,
		sentMinute: null,
		createdAt: like?.createdAt ?? new Date()
	};
}

/**
 * A text thread as one timeline, for the reply prompt and the summary prompt:
 *
 * - "[Thursday (day 4), 19:45]" before the first text;
 * - "[TIME PASSED - 13 hours later, now Friday (day 5), 08:15]" before a text
 *   sent TEXT_GAP_MINUTES or more after whatever came before it (Cupid-AI's
 *   TIME GAP markers, in game time);
 * - "[IN PERSON - Monday (day 1), 17:00, The Office]" and its summary, where an
 *   encounter happened between texts (or before them), so a meeting isn't
 *   invisible between two texts. Pass `inPerson` oldest first.
 *
 * Photos read as "[Photo: <what's in it>]".
 *
 * Markers are role 'system', which the transcript prints without a name. Own
 * module so textService and memoryService share it without importing each other.
 */
export function buildTimeline(history: Message[], inPerson: InPerson[] = []): Message[] {
	const out: Message[] = [];
	// Meetings without a time go first; the rest in order
	const pending = [...inPerson].sort((a, b) => {
		const ma = momentOf(a);
		const mb = momentOf(b);
		return (ma ? toMinutes(ma) : -1) - (mb ? toMinutes(mb) : -1);
	});
	let last: Moment | null = null;

	// Puts a meeting in; returns when it was, if known
	const meet = (e: InPerson, like: Message | undefined): Moment | null => {
		const at = momentOf(e);
		const when = at ? stampLabel(at) : 'earlier';
		out.push(marker(`[IN PERSON - ${[when, e.place].filter(Boolean).join(', ')}]\n${e.summary}`, out.length, like));
		return at;
	};

	for (const message of history) {
		const at = sentAt(message);
		// Meetings that began before this text
		while (pending.length > 0) {
			const e = pending[0];
			const eAt = momentOf(e);
			if (at && eAt && toMinutes(eAt) > toMinutes(at)) break;
			if (!at && eAt) break;
			last = meet(pending.shift()!, message) ?? last;
		}
		if (at) {
			const gap: number | null = last ? minutesBetween(last, at) : null;
			if (gap === null) {
				out.push(marker(`[${stampLabel(at)}]`, out.length, message));
			} else if (gap >= TEXT_GAP_MINUTES) {
				out.push(marker(`[TIME PASSED - ${durationLabel(gap)} later, now ${stampLabel(at)}]`, out.length, message));
			}
			last = at;
		}
		// A photo reads as what's in it, not as its file
		out.push(parseSdImage(message.content) ? { ...message, content: photoLine(message.content) } : message);
	}
	// Meetings since the last text
	for (const e of pending) meet(e, history.at(-1));
	return out;
}

/** The thread with its time markers only (no meetings): for summarising a stretch of texts. */
export function withTimeLines(history: Message[]): Message[] {
	return buildTimeline(history);
}

/**
 * Cupid-AI's closing TIME GAP reminder, for the end of the reply prompt's
 * transcript: when your latest texts came after a gap or a meeting since the
 * texts before them, say so plainly, so the reply doesn't pick up the old
 * topic as if no time had passed. Null when there's nothing to point out.
 */
export function timePassedNote(history: Message[], inPerson: InPerson[], userName: string): string | null {
	// Your latest run of texts, and the one before it. Notices (a planned
	// meetup) aren't texts.
	history = history.filter((m) => m.role !== 'system');
	let start = history.length;
	while (start > 0 && history[start - 1].role === 'user') start--;
	if (start === history.length || start === 0) return null;
	const before = sentAt(history[start - 1]);
	const latest = sentAt(history[start]);
	if (!before || !latest) return null;

	const gap = minutesBetween(before, latest);
	const met = inPerson.filter((e) => {
		const at = momentOf(e);
		return at && toMinutes(at) >= toMinutes(before) && toMinutes(at) <= toMinutes(latest);
	});
	if (gap < TEXT_GAP_MINUTES && met.length === 0) return null;

	const parts = [`[TIME PASSED: ${userName}'s latest text came ${durationLabel(gap)} after the texts before it.`];
	if (met.length > 0) {
		const where = met.map((e) => e.place ?? 'somewhere').join(', then ');
		parts.push(`In between, they met in person (${where}): that happened, and the texts go on from there.`);
	}
	parts.push(
		"Answer for the time it is now, and don't carry on as if nothing could have changed. But gaps between texts are normal: " +
			"don't comment on how long the reply took or act like they should have been online, unless the gap actually matters " +
			"(they said they'd text back sooner, something was urgent, a plan fell in between).]"
	);
	return parts.join(' ');
}

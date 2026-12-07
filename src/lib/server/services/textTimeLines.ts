import type { Message } from '../db/schema';
import { durationLabel, minutesBetween, TEXT_GAP_MINUTES, timeLabel, weekdayLabel } from '$lib/game/clock';

/** "Tuesday (day 2), 08:10" */
export function stampLabel(t: { day: number; hour: number; minute: number }): string {
	return `${weekdayLabel(t.day)} (day ${t.day}), ${timeLabel(t.hour, t.minute)}`;
}

/**
 * A text thread with a time line ("[Tuesday (day 2), 08:15 - 13 hours later]",
 * role 'system') before the first text and before any sent TEXT_GAP_MINUTES or
 * more after the one before. For the reply prompt and the summary prompt, so
 * both know when things were said. Own module so textService and memoryService
 * share it without importing each other.
 */
export function withTimeLines(history: Message[]): Message[] {
	const out: Message[] = [];
	let last: { day: number; hour: number; minute: number } | null = null;
	for (const message of history) {
		if (message.sentDay !== null && message.sentHour !== null && message.sentMinute !== null) {
			const at = { day: message.sentDay, hour: message.sentHour, minute: message.sentMinute };
			const gap = last ? minutesBetween(last, at) : null;
			if (gap === null || gap >= TEXT_GAP_MINUTES) {
				const later = gap === null ? '' : ` - ${durationLabel(gap)} later`;
				out.push({ ...message, id: -out.length - 1, role: 'system', content: `[${stampLabel(at)}${later}]` });
			}
			last = at;
		}
		out.push(message);
	}
	return out;
}

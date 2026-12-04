/**
 * A move the rules don't allow (travelling somewhere closed, to where you
 * already are). Carries the HTTP status so endpoints can pass it straight on.
 *
 * Its own module so every game service can throw it without importing each
 * other.
 */
export class GameActionError extends Error {
	constructor(
		message: string,
		public status: number
	) {
		super(message);
	}
}

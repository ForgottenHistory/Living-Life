// Replies still being written, kept outside the threads: leaving a thread (for
// another app, or another thread) doesn't stop its request, so opening it again
// picks it up where it is, typing dots and all.

export interface TextOutcome {
	ok: boolean;
	/** 0 when the request never got through. */
	status: number;
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	result: any;
}

export interface TextRequest {
	/** Never rejects. */
	done: Promise<TextOutcome>;
	/** Set once it's in. */
	outcome: TextOutcome | null;
}

const requests = new Map<string, TextRequest>();

async function ask(url: string, body?: object): Promise<TextOutcome> {
	try {
		const response = await fetch(url, {
			method: 'POST',
			headers: body ? { 'Content-Type': 'application/json' } : undefined,
			body: body ? JSON.stringify(body) : undefined
		});
		return { ok: response.ok, status: response.status, result: await response.json().catch(() => ({})) };
	} catch (error) {
		console.error('Text request failed:', error);
		return { ok: false, status: 0, result: {} };
	}
}

/** Ask for a reply; `thread` names the thread it's for. */
export function startTextRequest(thread: string, url: string, body?: object): TextRequest {
	const request: TextRequest = { done: ask(url, body), outcome: null };
	request.done.then((outcome) => (request.outcome = outcome));
	requests.set(thread, request);
	return request;
}

/** The thread's request that no open thread has shown the end of yet. */
export function getTextRequest(thread: string): TextRequest | null {
	return requests.get(thread) ?? null;
}

/** An open thread has shown how it came out. */
export function clearTextRequest(thread: string, request: TextRequest): void {
	if (requests.get(thread) === request) requests.delete(thread);
}

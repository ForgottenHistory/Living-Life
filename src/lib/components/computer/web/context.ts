import { getContext, setContext } from 'svelte';

/** What the parts of a page can ask of the browser. */
export interface Browser {
	/** Go to an address, or search for what isn't one. */
	go: (typed: string) => void;
	/** Look again at the page you're on, without time passing. */
	refresh: () => Promise<void>;
	/** Call one of the web's endpoints; null (and the error shown) when it fails. */
	call: <T>(action: string, body: object) => Promise<T | null>;
	/** Say something at the bottom of the window. */
	say: (text: string) => void;
	/** The page you're on. */
	address: () => string;
}

const KEY = Symbol('web-browser');
export const setBrowser = (browser: Browser) => setContext(KEY, browser);
export const getBrowser = () => getContext<Browser>(KEY);

// Whether the left sidebar and the top bar are hidden. Kept here between pages
// (every page mounts its own MainLayout) and in cookies for the server's first
// render (read in the root +layout.server.ts), so hidden bars start hidden.

export interface BarsState {
	sidebarCollapsed: boolean;
	topbarCollapsed: boolean;
}

const YEAR_SECONDS = 60 * 60 * 24 * 365;

let last: BarsState | null = null;

/** The bars as they were on the last page, else as the server read them. */
export function barsState(fromServer: BarsState | undefined): BarsState {
	return last ?? fromServer ?? { sidebarCollapsed: false, topbarCollapsed: false };
}

export function saveBars(state: BarsState) {
	last = { ...state };
	for (const [key, value] of Object.entries(state)) {
		document.cookie = `${key}=${value}; path=/; max-age=${YEAR_SECONDS}; SameSite=Lax`;
	}
}

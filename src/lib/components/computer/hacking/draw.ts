/** Several `--hack-<name>` colours, for canvases, which can't use custom properties. */
export function hackColors<T extends string>(names: readonly T[]): Record<T, string> {
	const style = getComputedStyle(document.documentElement);
	return Object.fromEntries(names.map((n) => [n, style.getPropertyValue(`--hack-${n}`).trim()])) as Record<T, string>;
}

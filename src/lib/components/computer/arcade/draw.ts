/**
 * Shared bits for the arcade's canvases: the `--arcade-*` colours (canvases
 * can't use custom properties, so they're read once), the frame loop, and
 * the overlays every game draws.
 */

/** An `--arcade-<name>` colour, as the stylesheet has it. */
export function arcadeColor(name: string): string {
	return getComputedStyle(document.documentElement).getPropertyValue(`--arcade-${name}`).trim();
}

/** Several at once, by name. */
export function arcadeColors<T extends string>(names: readonly T[]): Record<T, string> {
	const style = getComputedStyle(document.documentElement);
	return Object.fromEntries(names.map((n) => [n, style.getPropertyValue(`--arcade-${n}`).trim()])) as Record<T, string>;
}

/**
 * Run `step(dt)` every frame (dt in seconds, capped so a stalled tab doesn't
 * leap ahead). Returns the function that stops it.
 */
export function frameLoop(step: (dt: number) => void): () => void {
	let last = 0;
	let frame = 0;
	const tick = (now: number) => {
		const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
		last = now;
		step(dt);
		frame = requestAnimationFrame(tick);
	};
	frame = requestAnimationFrame(tick);
	return () => cancelAnimationFrame(frame);
}

/** The score in the top corner. */
export function drawScore(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, align: CanvasTextAlign = 'left') {
	ctx.font = '800 18px ui-sans-serif, system-ui, sans-serif';
	ctx.textAlign = align;
	ctx.textBaseline = 'top';
	ctx.fillStyle = color;
	ctx.fillText(text, x, y);
}

/** A dimmed screen with a line or two in the middle: paused, ready, game over. */
export function drawOverlay(ctx: CanvasRenderingContext2D, w: number, h: number, title: string, sub: string, colors: { ink: string; text: string; accent: string }) {
	ctx.save();
	ctx.globalAlpha = 0.7;
	ctx.fillStyle = colors.ink;
	ctx.fillRect(0, 0, w, h);
	ctx.globalAlpha = 1;
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	ctx.fillStyle = colors.accent;
	ctx.font = '900 26px ui-sans-serif, system-ui, sans-serif';
	ctx.fillText(title, w / 2, h / 2 - 14);
	ctx.fillStyle = colors.text;
	ctx.font = '600 14px ui-sans-serif, system-ui, sans-serif';
	ctx.fillText(sub, w / 2, h / 2 + 16);
	ctx.restore();
}

/** A rounded rectangle path. */
export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
	ctx.beginPath();
	ctx.roundRect(x, y, w, h, r);
}

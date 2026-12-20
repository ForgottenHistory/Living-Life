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

/** Whether the player asked for less motion: no screen shake then, fewer particles. */
export function reducedMotion(): boolean {
	return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface Particle {
	x: number;
	y: number;
	vx: number;
	vy: number;
	life: number;
	max: number;
	size: number;
	color: string;
	gravity: number;
}

interface Popup {
	x: number;
	y: number;
	text: string;
	color: string;
	life: number;
	max: number;
	size: number;
}

/**
 * The flash every game shares: bursts of sparks, score pop-ups that float up
 * and fade, and a screen shake. Call `update(dt)` each frame, `shakeOffset()`
 * before drawing the field and `draw(ctx)` after it.
 */
export class Effects {
	private particles: Particle[] = [];
	private popups: Popup[] = [];
	private shakeTime = 0;
	private shakeSize = 0;
	private calm = reducedMotion();
	private outline = arcadeColor('ink');

	/** Sparks flying out from a point. */
	burst(x: number, y: number, color: string, count = 14, speed = 180, options: { gravity?: number; size?: number; life?: number } = {}) {
		const n = this.calm ? Math.ceil(count / 3) : count;
		for (let i = 0; i < n; i++) {
			const angle = Math.random() * Math.PI * 2;
			const v = speed * (0.35 + Math.random() * 0.65);
			const life = (options.life ?? 0.6) * (0.6 + Math.random() * 0.4);
			this.particles.push({
				x,
				y,
				vx: Math.cos(angle) * v,
				vy: Math.sin(angle) * v,
				life,
				max: life,
				size: (options.size ?? 3) * (0.6 + Math.random() * 0.6),
				color,
				gravity: options.gravity ?? 300
			});
		}
	}

	/** A line of text that floats up and fades: "+15", "DOUBLE!". */
	popup(x: number, y: number, text: string, color: string, size = 18, life = 0.9) {
		this.popups.push({ x, y, text, color, life, max: life, size });
	}

	/** Shake the screen for a moment, `size` pixels at most. */
	shake(size: number, time = 0.25) {
		if (this.calm) return;
		this.shakeSize = Math.max(this.shakeSize, size);
		this.shakeTime = Math.max(this.shakeTime, time);
	}

	update(dt: number) {
		for (const p of this.particles) {
			p.life -= dt;
			p.vy += p.gravity * dt;
			p.x += p.vx * dt;
			p.y += p.vy * dt;
		}
		this.particles = this.particles.filter((p) => p.life > 0);
		for (const p of this.popups) {
			p.life -= dt;
			p.y -= 40 * dt;
		}
		this.popups = this.popups.filter((p) => p.life > 0);
		if (this.shakeTime > 0) {
			this.shakeTime -= dt;
			if (this.shakeTime <= 0) this.shakeSize = 0;
		}
	}

	/** Where to draw the field from this frame (0, 0 when still). */
	shakeOffset(): { x: number; y: number } {
		if (this.shakeTime <= 0) return { x: 0, y: 0 };
		return { x: (Math.random() * 2 - 1) * this.shakeSize, y: (Math.random() * 2 - 1) * this.shakeSize };
	}

	draw(ctx: CanvasRenderingContext2D) {
		ctx.save();
		for (const p of this.particles) {
			ctx.globalAlpha = Math.max(0, p.life / p.max);
			ctx.fillStyle = p.color;
			ctx.beginPath();
			ctx.arc(p.x, p.y, p.size * (0.4 + 0.6 * (p.life / p.max)), 0, Math.PI * 2);
			ctx.fill();
		}
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		for (const p of this.popups) {
			const t = p.life / p.max;
			ctx.globalAlpha = Math.min(1, t * 2);
			// Pops in a little big, then settles
			const scale = t > 0.8 ? 1 + (t - 0.8) * 2 : 1;
			ctx.font = `900 ${Math.round(p.size * scale)}px ui-sans-serif, system-ui, sans-serif`;
			ctx.lineWidth = 4;
			ctx.strokeStyle = this.outline;
			ctx.strokeText(p.text, p.x, p.y);
			ctx.fillStyle = p.color;
			ctx.fillText(p.text, p.x, p.y);
		}
		ctx.restore();
	}
}

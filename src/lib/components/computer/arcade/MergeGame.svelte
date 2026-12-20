<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import Stage from './Stage.svelte';
	import { arcadeColors, drawOverlay, drawScore, frameLoop } from './draw';

	/**
	 * Orchard Drop: drop fruit into a jar; two of the same kind that touch
	 * merge into the next one up, scoring as they do. The two biggest merge
	 * into nothing for a bonus. A fruit resting above the line for a moment
	 * ends the round.
	 */
	let { score = $bindable(0), onFinish }: { score?: number; onFinish: (score: number) => void } = $props();

	const W = 360;
	const H = 560;
	const LINE_Y = 96;
	const DROP_Y = 52;
	const RADII = [13, 17, 22, 27, 33, 40, 47, 55, 64, 74, 86];
	const MAX_TIER = RADII.length - 1;
	/** Points for making a fruit of each tier (triangular numbers). */
	const POINTS = RADII.map((_, t) => ((t + 1) * (t + 2)) / 2);
	const MAX_BONUS = 100;
	/** Tiers the jar hands you, weighted to the small ones. */
	const SPAWN = [0, 0, 1, 1, 2, 2, 3, 4];
	const GRAVITY = 1500;
	const SUBSTEPS = 8;
	const RESTITUTION = 0.15;
	const DROP_COOLDOWN = 0.5;
	const OVERFLOW_SECONDS = 2;
	const AIM_SPEED = 320;

	interface Fruit {
		x: number;
		y: number;
		vx: number;
		vy: number;
		tier: number;
		age: number;
		gone: boolean;
	}

	let ctx = $state<CanvasRenderingContext2D | null>(null);
	let focused = $state(false);
	let colors: Record<string, string> = {};
	let fruit: Fruit[] = [];
	let current = SPAWN[Math.floor(Math.random() * SPAWN.length)];
	let next = SPAWN[Math.floor(Math.random() * SPAWN.length)];
	let aim = W / 2;
	let cooldown = 0;
	let overflow = 0;
	let over = false;
	const held = { left: false, right: false };
	let stop: (() => void) | null = null;

	const radius = (tier: number) => RADII[tier];
	const clampAim = (x: number) => Math.max(radius(current), Math.min(W - radius(current), x));

	function drop() {
		if (over || cooldown > 0) return;
		fruit.push({ x: clampAim(aim), y: DROP_Y, vx: 0, vy: 0, tier: current, age: 0, gone: false });
		current = next;
		next = SPAWN[Math.floor(Math.random() * SPAWN.length)];
		cooldown = DROP_COOLDOWN;
	}

	function physics(h: number) {
		for (const f of fruit) {
			const r = radius(f.tier);
			f.vy += GRAVITY * h;
			f.x += f.vx * h;
			f.y += f.vy * h;
			if (f.x - r < 0) {
				f.x = r;
				f.vx = Math.abs(f.vx) * RESTITUTION;
			} else if (f.x + r > W) {
				f.x = W - r;
				f.vx = -Math.abs(f.vx) * RESTITUTION;
			}
			if (f.y + r > H) {
				f.y = H - r;
				f.vy = -Math.abs(f.vy) * RESTITUTION;
				f.vx *= 0.97;
			}
		}
		const born: Fruit[] = [];
		for (let i = 0; i < fruit.length; i++) {
			const a = fruit[i];
			if (a.gone) continue;
			for (let j = i + 1; j < fruit.length; j++) {
				const b = fruit[j];
				if (b.gone) continue;
				const ra = radius(a.tier);
				const rb = radius(b.tier);
				const dx = b.x - a.x;
				const dy = b.y - a.y;
				const d = Math.hypot(dx, dy);
				if (d >= ra + rb || d === 0) continue;
				if (a.tier === b.tier) {
					a.gone = b.gone = true;
					if (a.tier === MAX_TIER) score += MAX_BONUS;
					else {
						score += POINTS[a.tier + 1];
						born.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, vx: (a.vx + b.vx) / 2, vy: (a.vy + b.vy) / 2, tier: a.tier + 1, age: 1, gone: false });
					}
					break;
				}
				const nx = dx / d;
				const ny = dy / d;
				const overlap = ra + rb - d;
				const ma = ra * ra;
				const mb = rb * rb;
				a.x -= nx * overlap * (mb / (ma + mb));
				a.y -= ny * overlap * (mb / (ma + mb));
				b.x += nx * overlap * (ma / (ma + mb));
				b.y += ny * overlap * (ma / (ma + mb));
				const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
				if (vn < 0) {
					const impulse = (-(1 + RESTITUTION) * vn) / (1 / ma + 1 / mb);
					a.vx -= (impulse / ma) * nx;
					a.vy -= (impulse / ma) * ny;
					b.vx += (impulse / mb) * nx;
					b.vy += (impulse / mb) * ny;
				}
			}
		}
		if (born.length > 0 || fruit.some((f) => f.gone)) fruit = [...fruit.filter((f) => !f.gone), ...born];
		for (const f of fruit) {
			f.vx *= 0.999;
			f.vy *= 0.999;
		}
	}

	function update(dt: number) {
		if (held.left) aim -= AIM_SPEED * dt;
		if (held.right) aim += AIM_SPEED * dt;
		aim = clampAim(aim);
		cooldown = Math.max(0, cooldown - dt);
		const h = dt / SUBSTEPS;
		for (let s = 0; s < SUBSTEPS; s++) physics(h);
		for (const f of fruit) f.age += dt;
		// Overflow: a fruit that's been in a while, resting with its top over the line
		const spilling = fruit.some((f) => f.age > 1 && f.y - radius(f.tier) < LINE_Y && Math.abs(f.vy) < 40);
		overflow = spilling ? overflow + dt : 0;
		if (overflow >= OVERFLOW_SECONDS) {
			over = true;
			onFinish(score);
		}
	}

	function drawFruit(c: CanvasRenderingContext2D, x: number, y: number, tier: number, alpha = 1) {
		const r = radius(tier);
		c.save();
		c.globalAlpha = alpha;
		c.fillStyle = colors[`fruit-${tier}`];
		c.beginPath();
		c.arc(x, y, r, 0, Math.PI * 2);
		c.fill();
		// Shine
		c.globalAlpha = alpha * 0.35;
		c.fillStyle = colors.text;
		c.beginPath();
		c.arc(x - r * 0.35, y - r * 0.4, r * 0.28, 0, Math.PI * 2);
		c.fill();
		// A little face
		c.globalAlpha = alpha * 0.8;
		c.fillStyle = colors.ink;
		const eye = Math.max(1.6, r * 0.09);
		c.beginPath();
		c.arc(x - r * 0.25, y + r * 0.05, eye, 0, Math.PI * 2);
		c.arc(x + r * 0.25, y + r * 0.05, eye, 0, Math.PI * 2);
		c.fill();
		c.lineWidth = Math.max(1.2, r * 0.06);
		c.strokeStyle = colors.ink;
		c.beginPath();
		c.arc(x, y + r * 0.2, r * 0.14, 0.15 * Math.PI, 0.85 * Math.PI);
		c.stroke();
		// A leaf on top
		c.globalAlpha = alpha;
		c.fillStyle = colors.green;
		c.beginPath();
		c.ellipse(x + r * 0.18, y - r * 0.95, r * 0.22, r * 0.1, -0.5, 0, Math.PI * 2);
		c.fill();
		c.restore();
	}

	function draw() {
		const c = ctx;
		if (!c) return;
		c.fillStyle = colors.field;
		c.fillRect(0, 0, W, H);
		// The overflow line, redder as the jar spills
		c.save();
		c.setLineDash([8, 8]);
		c.lineWidth = 2;
		c.strokeStyle = overflow > 0 ? colors.red : colors.grid;
		c.beginPath();
		c.moveTo(0, LINE_Y);
		c.lineTo(W, LINE_Y);
		c.stroke();
		c.restore();
		for (const f of fruit) drawFruit(c, f.x, f.y, f.tier);
		if (!over) {
			// Where it will fall
			const x = clampAim(aim);
			c.save();
			c.globalAlpha = 0.25;
			c.strokeStyle = colors.text;
			c.beginPath();
			c.moveTo(x, DROP_Y);
			c.lineTo(x, H);
			c.stroke();
			c.restore();
			drawFruit(c, x, DROP_Y, current, cooldown > 0 ? 0.4 : 1);
		}
		drawScore(c, score.toLocaleString('en-US'), 12, 10, colors.yellow);
		c.save();
		c.font = '700 11px ui-sans-serif, system-ui, sans-serif';
		c.fillStyle = colors['text-dim'];
		c.textAlign = 'right';
		c.textBaseline = 'top';
		c.fillText('NEXT', W - 46, 14);
		c.restore();
		const nr = Math.min(radius(next), 16);
		c.save();
		c.translate(W - 22, 22);
		c.scale(nr / radius(next), nr / radius(next));
		drawFruit(c, 0, 0, next);
		c.restore();
		if (!focused && !over) drawOverlay(c, W, H, 'Paused', 'Click to carry on', { ink: colors.ink, text: colors.text, accent: colors.cyan });
	}

	function onKey(event: KeyboardEvent, down: boolean) {
		if (event.key === 'ArrowLeft' || event.key === 'a') held.left = down;
		else if (event.key === 'ArrowRight' || event.key === 'd') held.right = down;
		else if (down && (event.key === ' ' || event.key === 'ArrowDown')) drop();
	}

	function onPointer(x: number, _y: number, kind: 'move' | 'down' | 'up') {
		aim = x;
		if (kind === 'down') drop();
	}

	onMount(() => {
		colors = arcadeColors([
			'field', 'grid', 'ink', 'text', 'text-dim', 'yellow', 'cyan', 'red', 'green',
			...RADII.map((_, t) => `fruit-${t}`)
		]);
		stop = frameLoop((dt) => {
			if (focused && !over) update(dt);
			draw();
		});
	});

	onDestroy(() => stop?.());
</script>

<Stage width={W} height={H} bind:ctx bind:focused {onKey} {onPointer} />

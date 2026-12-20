<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import Stage from './Stage.svelte';
	import { Effects, arcadeColors, drawOverlay, drawScore, frameLoop } from './draw';
	import * as sfx from './sounds.svelte';

	/**
	 * Orchard Drop: drop fruit into a jar; two of the same kind that touch
	 * merge into the next one up, scoring as they do. The two biggest merge
	 * into nothing for a bonus. A fruit resting above the line for a moment
	 * ends the round.
	 *
	 * The fruit are discs that spin: contact with each other, the floor and
	 * the walls passes on friction, so they roll down slopes and off one
	 * another instead of sliding, and their faces turn as they go.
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
	/** Share of the slip at a contact that friction takes out each substep: grip. */
	const GRIP_FRUIT = 0.35;
	const GRIP_FLOOR = 0.5;
	/** Spin lost per second in the air (a little, so a lone fruit settles). */
	const SPIN_DAMPING = 0.4;
	/** A landing faster than this thumps. */
	const BUMP_SPEED = 260;

	interface Fruit {
		x: number;
		y: number;
		vx: number;
		vy: number;
		/** Rotation, and spin (radians a second). */
		angle: number;
		spin: number;
		tier: number;
		age: number;
		gone: boolean;
		/** When it's landed, so the first hard landing thumps once. */
		landed: boolean;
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
	let fx: Effects | null = null;
	let warnTimer = 0;

	const radius = (tier: number) => RADII[tier];
	const clampAim = (x: number) => Math.max(radius(current), Math.min(W - radius(current), x));

	function drop() {
		if (over || cooldown > 0) return;
		fruit.push({ x: clampAim(aim), y: DROP_Y, vx: 0, vy: 0, angle: (Math.random() - 0.5) * 0.6, spin: 0, tier: current, age: 0, gone: false, landed: false });
		sfx.drop();
		current = next;
		next = SPAWN[Math.floor(Math.random() * SPAWN.length)];
		cooldown = DROP_COOLDOWN;
	}

	/** Mass and moment of a fruit: discs, mass by area. */
	const mass = (f: Fruit) => radius(f.tier) ** 2;
	const inertia = (f: Fruit) => 0.5 * mass(f) * radius(f.tier) ** 2;

	/**
	 * Friction against something that doesn't move (floor, walls): `slip` is
	 * how fast the fruit's rim moves along the surface at the contact, and
	 * `lever` which way a push along the surface turns it (±radius). Takes
	 * GRIP of the slip out, shared between sliding and spinning.
	 */
	function rub(f: Fruit, axis: 'x' | 'y', slip: number, lever: number, grip: number) {
		const m = mass(f);
		const k = 1 / m + (lever * lever) / inertia(f);
		const j = (-slip / k) * grip;
		if (axis === 'x') f.vx += j / m;
		else f.vy += j / m;
		f.spin += (lever * j) / inertia(f);
	}

	function physics(h: number) {
		for (const f of fruit) {
			const r = radius(f.tier);
			f.vy += GRAVITY * h;
			f.x += f.vx * h;
			f.y += f.vy * h;
			f.angle += f.spin * h;
			f.spin *= 1 - SPIN_DAMPING * h;
			if (f.x - r < 0) {
				f.x = r;
				f.vx = Math.abs(f.vx) * RESTITUTION;
				// The rim at the left wall moves at vy - spin·r
				rub(f, 'y', f.vy - f.spin * r, -r, GRIP_FLOOR);
			} else if (f.x + r > W) {
				f.x = W - r;
				f.vx = -Math.abs(f.vx) * RESTITUTION;
				rub(f, 'y', f.vy + f.spin * r, r, GRIP_FLOOR);
			}
			if (f.y + r > H) {
				if (!f.landed && f.vy > BUMP_SPEED) sfx.bump(f.tier, f.vy);
				f.landed = true;
				f.y = H - r;
				f.vy = -Math.abs(f.vy) * RESTITUTION;
				// The rim on the floor moves at vx - spin·r: rolling makes it zero
				rub(f, 'x', f.vx - f.spin * r, -r, GRIP_FLOOR);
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
					const mx = (a.x + b.x) / 2;
					const my = (a.y + b.y) / 2;
					const gained = a.tier === MAX_TIER ? MAX_BONUS : POINTS[a.tier + 1];
					score += gained;
					if (a.tier < MAX_TIER) {
						born.push({
							x: mx,
							y: my,
							vx: (a.vx + b.vx) / 2,
							vy: (a.vy + b.vy) / 2,
							angle: (a.angle + b.angle) / 2,
							spin: (a.spin + b.spin) / 2,
							tier: a.tier + 1,
							age: 1,
							gone: false,
							landed: true
						});
					}
					const tier = Math.min(a.tier + 1, MAX_TIER);
					fx?.burst(mx, my, colors[`fruit-${tier}`], 10 + tier * 3, 120 + tier * 25, { size: 2.5 + tier * 0.3 });
					fx?.burst(mx, my, colors.text, 4 + tier, 90, { size: 2, life: 0.4 });
					fx?.popup(mx, my - radius(tier) * 0.6, `+${gained}`, colors.yellow, 14 + tier * 1.5);
					if (tier >= 5) fx?.shake(1 + tier * 0.6, 0.15 + tier * 0.03);
					sfx.merge(tier);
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
					if (vn < -BUMP_SPEED && !b.landed) sfx.bump(b.tier, -vn);
				}
				a.landed = b.landed = true;
				// Friction along the contact: the two rims rub, passing on spin
				const tx = -ny;
				const ty = nx;
				const slip = (b.vx - a.vx) * tx + (b.vy - a.vy) * ty - b.spin * rb - a.spin * ra;
				const ia = inertia(a);
				const ib = inertia(b);
				const k = 1 / ma + 1 / mb + (ra * ra) / ia + (rb * rb) / ib;
				const jt = (-slip / k) * GRIP_FRUIT;
				a.vx -= (jt / ma) * tx;
				a.vy -= (jt / ma) * ty;
				b.vx += (jt / mb) * tx;
				b.vy += (jt / mb) * ty;
				a.spin -= (jt * ra) / ia;
				b.spin -= (jt * rb) / ib;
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
		fx?.update(dt);
		// Overflow: a fruit that's been in a while, resting with its top over the line
		const spilling = fruit.some((f) => f.age > 1 && f.y - radius(f.tier) < LINE_Y && Math.abs(f.vy) < 40);
		overflow = spilling ? overflow + dt : 0;
		// Beep faster as it's about to spill
		if (overflow > 0) {
			warnTimer -= dt;
			if (warnTimer <= 0) {
				sfx.warn();
				warnTimer = 0.5 - 0.35 * (overflow / OVERFLOW_SECONDS);
			}
		} else warnTimer = 0;
		if (overflow >= OVERFLOW_SECONDS) {
			over = true;
			sfx.gameOver();
			onFinish(score);
		}
	}

	function drawFruit(c: CanvasRenderingContext2D, x: number, y: number, tier: number, alpha = 1, angle = 0) {
		const r = radius(tier);
		c.save();
		c.globalAlpha = alpha;
		// The shine stays where the light is; the face and the leaf turn with the fruit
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
		// A little face, turned with the fruit
		c.translate(x, y);
		c.rotate(angle);
		c.translate(-x, -y);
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
		// A rim of shade on the side away from the light
		c.save();
		c.globalAlpha = alpha * 0.18;
		c.fillStyle = colors.ink;
		c.beginPath();
		c.arc(x, y, r, -0.1 * Math.PI, 0.9 * Math.PI);
		c.arc(x - r * 0.12, y - r * 0.12, r * 0.92, 0.9 * Math.PI, -0.1 * Math.PI, true);
		c.fill();
		c.restore();
	}

	function draw() {
		const c = ctx;
		if (!c) return;
		const shake = fx?.shakeOffset() ?? { x: 0, y: 0 };
		c.save();
		c.translate(shake.x, shake.y);
		c.fillStyle = colors.field;
		c.fillRect(-10, -10, W + 20, H + 20);
		// A soft glow at the bottom of the jar
		const glow = c.createRadialGradient(W / 2, H, 10, W / 2, H, H * 0.8);
		glow.addColorStop(0, colors.grid);
		glow.addColorStop(1, colors.field);
		c.fillStyle = glow;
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
		for (const f of fruit) drawFruit(c, f.x, f.y, f.tier, 1, f.angle);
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
		fx?.draw(c);
		c.restore();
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
		fx = new Effects();
		stop = frameLoop((dt) => {
			if (focused && !over) update(dt);
			draw();
		});
	});

	onDestroy(() => stop?.());
</script>

<Stage width={W} height={H} bind:ctx bind:focused {onKey} {onPointer} />

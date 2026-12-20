<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import Stage from './Stage.svelte';
	import { arcadeColors, drawOverlay, drawScore, frameLoop, roundRect } from './draw';

	/**
	 * Rooftop Run: run across the rooftops at night, jumping the gaps between
	 * them and the crates on them. It speeds up as you go; the score is the
	 * distance in metres. Holding jump jumps higher.
	 */
	let { score = $bindable(0), onFinish }: { score?: number; onFinish: (score: number) => void } = $props();

	const W = 640;
	const H = 320;
	const ROOF_Y = 250;
	const RUNNER_X = 110;
	const RUNNER_W = 24;
	const RUNNER_H = 34;
	const GRAVITY = 2300;
	const JUMP_V = 780;
	/** Letting go of jump early cuts the rise to this. */
	const SHORT_JUMP_V = 320;
	/** A moment after running off an edge when you can still jump. */
	const COYOTE = 0.08;
	const SPEED_START = 270;
	const SPEED_GAIN = 7;
	const PX_PER_METRE = 20;
	/** Crates are this much smaller to hit than they look, so a near miss is a miss. */
	const FORGIVE = 4;

	interface Roof {
		x: number;
		w: number;
		crates: { x: number; w: number; h: number }[];
	}

	let ctx = $state<CanvasRenderingContext2D | null>(null);
	let focused = $state(false);
	let colors: Record<string, string> = {};
	let distance = 0;
	let speed = SPEED_START;
	let y = ROOF_Y;
	let vy = 0;
	let grounded = true;
	let sinceGround = 0;
	let jumpHeld = false;
	let started = false;
	let over = false;
	let roofs: Roof[] = [{ x: -50, w: 900, crates: [] }];
	let stars: { x: number; y: number; r: number }[] = [];
	let skyline: { x: number; w: number; h: number }[] = [];
	let stop: (() => void) | null = null;

	const rand = (min: number, max: number) => min + Math.random() * (max - min);

	/** Build roofs ahead until the screen's right edge is covered. */
	function extend() {
		let last = roofs[roofs.length - 1];
		while (last.x + last.w < distance + W * 2) {
			// The widest gap is a share of how far a full jump carries at this speed
			const reach = speed * ((2 * JUMP_V) / GRAVITY);
			const gap = rand(60, Math.max(70, reach * 0.55));
			const w = rand(320, 760);
			const roof: Roof = { x: last.x + last.w + gap, w, crates: [] };
			let cx = roof.x + rand(90, 200);
			while (cx < roof.x + w - 90) {
				if (Math.random() < 0.55) {
					const cw = rand(24, 40);
					roof.crates.push({ x: cx, w: cw, h: rand(24, 46) });
				}
				cx += rand(speed * 0.8, speed * 1.6);
			}
			roofs.push(roof);
			last = roof;
		}
		roofs = roofs.filter((r) => r.x + r.w > distance - 100);
	}

	function roofUnder(): Roof | undefined {
		const left = distance + RUNNER_X;
		return roofs.find((r) => left + RUNNER_W > r.x && left < r.x + r.w);
	}

	function jump() {
		if (over) return;
		started = true;
		if (grounded || sinceGround < COYOTE) {
			vy = -JUMP_V;
			grounded = false;
			sinceGround = COYOTE;
		}
	}

	function update(dt: number) {
		if (!started) return;
		speed += SPEED_GAIN * dt;
		distance += speed * dt;
		score = Math.floor(distance / PX_PER_METRE);
		extend();
		if (!jumpHeld && vy < -SHORT_JUMP_V) vy = -SHORT_JUMP_V;
		const roof = roofUnder();
		const wasAbove = y <= ROOF_Y;
		vy += GRAVITY * dt;
		y += vy * dt;
		if (roof && wasAbove && y >= ROOF_Y) {
			y = ROOF_Y;
			vy = 0;
			grounded = true;
			sinceGround = 0;
		} else {
			if (grounded && !(roof && y >= ROOF_Y - 0.5)) grounded = false;
			if (!grounded) sinceGround += dt;
		}
		// Crates
		const left = distance + RUNNER_X;
		for (const r of roofs)
			for (const c of r.crates) {
				if (left + RUNNER_W - FORGIVE > c.x && left + FORGIVE < c.x + c.w && y - FORGIVE > ROOF_Y - c.h) {
					over = true;
					onFinish(score);
					return;
				}
			}
		if (y - RUNNER_H > H) {
			over = true;
			onFinish(score);
		}
	}

	function draw() {
		const c = ctx;
		if (!c) return;
		const sky = c.createLinearGradient(0, 0, 0, H);
		sky.addColorStop(0, colors['bg-from']);
		sky.addColorStop(1, colors['bg-to']);
		c.fillStyle = sky;
		c.fillRect(0, 0, W, H);
		c.fillStyle = colors.text;
		for (const s of stars) {
			c.globalAlpha = 0.6;
			c.beginPath();
			c.arc((((s.x - distance * 0.05) % W) + W) % W, s.y, s.r, 0, Math.PI * 2);
			c.fill();
		}
		c.globalAlpha = 1;
		// The moon
		c.fillStyle = colors.yellow;
		c.beginPath();
		c.arc(W - 90, 60, 22, 0, Math.PI * 2);
		c.fill();
		// The far skyline, slower
		const span = skyline.reduce((a, b) => a + b.w, 0);
		c.fillStyle = colors.grid;
		let sx = -((distance * 0.3) % span);
		while (sx < W) {
			for (const b of skyline) {
				if (sx + b.w > 0 && sx < W) c.fillRect(sx, H - b.h, b.w - 4, b.h);
				sx += b.w;
			}
		}
		// Roofs and crates
		for (const r of roofs) {
			const x = r.x - distance;
			c.fillStyle = colors.ink;
			c.fillRect(x, ROOF_Y, r.w, H - ROOF_Y);
			c.save();
			c.globalAlpha = 0.55;
			c.fillStyle = colors.purple;
			c.fillRect(x, ROOF_Y, r.w, H - ROOF_Y);
			c.restore();
			c.fillStyle = colors.pink;
			c.fillRect(x, ROOF_Y, r.w, 4);
			for (const cr of r.crates) {
				c.fillStyle = colors.orange;
				roundRect(c, cr.x - distance, ROOF_Y - cr.h, cr.w, cr.h, 3);
				c.fill();
				c.strokeStyle = colors.ink;
				c.lineWidth = 2;
				c.beginPath();
				c.moveTo(cr.x - distance + 4, ROOF_Y - cr.h + 4);
				c.lineTo(cr.x - distance + cr.w - 4, ROOF_Y - 4);
				c.stroke();
			}
		}
		// The runner, legs going while on the ground
		const ry = y - RUNNER_H;
		c.fillStyle = colors.cyan;
		roundRect(c, RUNNER_X, ry, RUNNER_W, RUNNER_H - 8, 6);
		c.fill();
		c.fillStyle = colors.ink;
		c.fillRect(RUNNER_X + 14, ry + 8, 4, 4);
		const stride = grounded ? Math.sin(distance / 12) * 5 : 3;
		c.strokeStyle = colors.cyan;
		c.lineWidth = 4;
		c.lineCap = 'round';
		c.beginPath();
		c.moveTo(RUNNER_X + 7, y - 8);
		c.lineTo(RUNNER_X + 7 + stride, y - 1);
		c.moveTo(RUNNER_X + 17, y - 8);
		c.lineTo(RUNNER_X + 17 - stride, y - 1);
		c.stroke();
		drawScore(c, `${score.toLocaleString('en-US')} m`, 14, 12, colors.yellow);
		if (!focused && !over) drawOverlay(c, W, H, 'Paused', 'Click to carry on', { ink: colors.ink, text: colors.text, accent: colors.cyan });
		else if (!started && !over) drawOverlay(c, W, H, 'Ready', 'Space, ↑ or a click to jump and start', { ink: colors.ink, text: colors.text, accent: colors.purple });
	}

	function onKey(event: KeyboardEvent, down: boolean) {
		if (event.key !== ' ' && event.key !== 'ArrowUp' && event.key !== 'w') return;
		jumpHeld = down;
		if (down && !event.repeat) jump();
	}

	function onPointer(_x: number, _y: number, kind: 'move' | 'down' | 'up') {
		if (kind === 'down') {
			jumpHeld = true;
			jump();
		} else if (kind === 'up') jumpHeld = false;
	}

	onMount(() => {
		colors = arcadeColors(['bg-from', 'bg-to', 'grid', 'ink', 'text', 'yellow', 'cyan', 'pink', 'purple', 'orange']);
		stars = Array.from({ length: 40 }, () => ({ x: rand(0, W), y: rand(0, ROOF_Y - 80), r: rand(0.6, 1.6) }));
		skyline = Array.from({ length: 12 }, () => ({ x: 0, w: rand(40, 90), h: rand(60, 150) }));
		extend();
		stop = frameLoop((dt) => {
			if (focused && !over) update(dt);
			draw();
		});
	});

	onDestroy(() => stop?.());
</script>

<Stage width={W} height={H} bind:ctx bind:focused {onKey} {onPointer} />

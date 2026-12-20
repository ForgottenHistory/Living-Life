<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import Stage from './Stage.svelte';
	import { Effects, arcadeColors, drawOverlay, drawScore, frameLoop, roundRect } from './draw';
	import * as sfx from './sounds.svelte';

	/**
	 * Coil: steer a snake around a walled board eating fruit. Each bite scores
	 * and makes it longer and a little faster; hitting a wall or yourself ends
	 * the round. Every fifth fruit is golden and worth more.
	 */
	let { score = $bindable(0), onFinish }: { score?: number; onFinish: (score: number) => void } = $props();

	const COLS = 20;
	const ROWS = 20;
	const CELL = 22;
	const TOP = 36;
	const W = COLS * CELL;
	const H = ROWS * CELL + TOP;
	const FOOD_POINTS = 10;
	const GOLDEN_POINTS = 50;
	const GOLDEN_EVERY = 5;
	/** Seconds per step at the start, and how much quicker each bite makes it. */
	const STEP_START = 0.15;
	const STEP_FACTOR = 0.98;
	const START_LENGTH = 4;

	type Dir = { x: number; y: number };

	let ctx = $state<CanvasRenderingContext2D | null>(null);
	let focused = $state(false);
	let colors: Record<string, string> = {};
	let body: { x: number; y: number }[] = Array.from({ length: START_LENGTH }, (_, i) => ({ x: 6 - i, y: 10 }));
	let dir: Dir = { x: 1, y: 0 };
	/** Turns pressed between steps, so two quick presses both count. */
	let queue: Dir[] = [];
	let food = { x: 14, y: 10 };
	let eaten = 0;
	let stepEvery = STEP_START;
	let timer = 0;
	let over = false;
	let started = false;
	let stop: (() => void) | null = null;
	let fx: Effects | null = null;
	/** Seconds since it started, for the fruit's pulse. */
	let clock = 0;

	const golden = () => (eaten + 1) % GOLDEN_EVERY === 0;

	function placeFood() {
		const free: { x: number; y: number }[] = [];
		for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (!body.some((b) => b.x === x && b.y === y)) free.push({ x, y });
		if (free.length > 0) food = free[Math.floor(Math.random() * free.length)];
	}

	function step() {
		const turn = queue.shift();
		if (turn) {
			dir = turn;
			sfx.turn();
		}
		const head = { x: body[0].x + dir.x, y: body[0].y + dir.y };
		const eats = head.x === food.x && head.y === food.y;
		// The tail moves out of the way this step unless it grows
		const rest = eats ? body : body.slice(0, -1);
		if (head.x < 0 || head.x >= COLS || head.y < 0 || head.y >= ROWS || rest.some((b) => b.x === head.x && b.y === head.y)) {
			over = true;
			sfx.crash();
			fx?.shake(6, 0.35);
			const hx = Math.max(0, Math.min(COLS - 1, head.x)) * CELL + CELL / 2;
			const hy = TOP + Math.max(0, Math.min(ROWS - 1, head.y)) * CELL + CELL / 2;
			fx?.burst(hx, hy, colors.lime, 24, 220);
			setTimeout(() => onFinish(score), 600);
			return;
		}
		body = [head, ...rest];
		if (eats) {
			const wasGolden = golden();
			const gained = wasGolden ? GOLDEN_POINTS : FOOD_POINTS;
			const fx0 = food.x * CELL + CELL / 2;
			const fy0 = TOP + food.y * CELL + CELL / 2;
			fx?.burst(fx0, fy0, wasGolden ? colors.yellow : colors.pink, wasGolden ? 26 : 12, wasGolden ? 220 : 140, { gravity: 0, life: 0.5 });
			fx?.popup(fx0, fy0 - 14, `+${gained}`, wasGolden ? colors.yellow : colors.text, wasGolden ? 22 : 16);
			if (wasGolden) fx?.shake(2, 0.12);
			sfx.eat(body.length, wasGolden);
			score += gained;
			eaten++;
			stepEvery *= STEP_FACTOR;
			placeFood();
		}
	}

	function update(dt: number) {
		clock += dt;
		fx?.update(dt);
		if (!started) return;
		timer += dt;
		while (timer >= stepEvery && !over) {
			timer -= stepEvery;
			step();
		}
	}

	function draw() {
		const c = ctx;
		if (!c) return;
		const shake = fx?.shakeOffset() ?? { x: 0, y: 0 };
		c.fillStyle = colors.ink;
		c.fillRect(0, 0, W, H);
		c.save();
		c.translate(shake.x, shake.y);
		c.fillStyle = colors.field;
		c.fillRect(0, TOP, W, H - TOP);
		c.fillStyle = colors.grid;
		for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if ((x + y) % 2 === 0) c.fillRect(x * CELL, TOP + y * CELL, CELL, CELL);
		// Fruit
		const foodX = food.x * CELL + CELL / 2;
		const foodY = TOP + food.y * CELL + CELL / 2;
		const pulse = 1 + Math.sin(clock * 6) * 0.08;
		if (golden()) {
			c.save();
			c.globalAlpha = 0.25 + Math.sin(clock * 6) * 0.1;
			c.fillStyle = colors.yellow;
			c.beginPath();
			c.arc(foodX, foodY, CELL * 0.75, 0, Math.PI * 2);
			c.fill();
			c.restore();
		}
		c.fillStyle = golden() ? colors.yellow : colors.pink;
		c.beginPath();
		c.arc(foodX, foodY, CELL * 0.38 * pulse, 0, Math.PI * 2);
		c.fill();
		c.fillStyle = colors.green;
		c.beginPath();
		c.ellipse(foodX + 3, foodY - CELL * 0.38, 4, 2, -0.5, 0, Math.PI * 2);
		c.fill();
		// The snake, head brightest
		body.forEach((b, i) => {
			c.save();
			c.globalAlpha = 1 - (i / body.length) * 0.45;
			c.fillStyle = i === 0 ? colors.lime : colors.green;
			roundRect(c, b.x * CELL + 1, TOP + b.y * CELL + 1, CELL - 2, CELL - 2, i === 0 ? 7 : 5);
			c.fill();
			c.restore();
		});
		const head = body[0];
		c.fillStyle = colors.ink;
		for (const side of [-1, 1]) {
			const ex = head.x * CELL + CELL / 2 + dir.x * 4 + -dir.y * side * 4;
			const ey = TOP + head.y * CELL + CELL / 2 + dir.y * 4 + dir.x * side * 4;
			c.beginPath();
			c.arc(ex, ey, 2.2, 0, Math.PI * 2);
			c.fill();
		}
		fx?.draw(c);
		c.restore();
		drawScore(c, score.toLocaleString('en-US'), 12, 9, colors.yellow);
		c.font = '700 12px ui-sans-serif, system-ui, sans-serif';
		c.fillStyle = colors['text-dim'];
		c.textAlign = 'right';
		c.textBaseline = 'top';
		c.fillText(`Length ${body.length}`, W - 12, 12);
		if (!focused && !over) drawOverlay(c, W, H, 'Paused', 'Click to carry on', { ink: colors.ink, text: colors.text, accent: colors.cyan });
		else if (!started && !over) drawOverlay(c, W, H, 'Ready', 'Press an arrow key to start', { ink: colors.ink, text: colors.text, accent: colors.lime });
	}

	const DIRS: Record<string, Dir> = {
		arrowup: { x: 0, y: -1 },
		w: { x: 0, y: -1 },
		arrowdown: { x: 0, y: 1 },
		s: { x: 0, y: 1 },
		arrowleft: { x: -1, y: 0 },
		a: { x: -1, y: 0 },
		arrowright: { x: 1, y: 0 },
		d: { x: 1, y: 0 }
	};

	function onKey(event: KeyboardEvent, down: boolean) {
		const turn = DIRS[event.key.toLowerCase()];
		if (!down || !turn || over) return;
		event.preventDefault();
		const last = queue[queue.length - 1] ?? dir;
		// No turning back on yourself, and no repeats
		if ((turn.x === -last.x && turn.y === -last.y) || (turn.x === last.x && turn.y === last.y)) {
			started = true;
			return;
		}
		started = true;
		if (queue.length < 2) queue.push(turn);
	}

	onMount(() => {
		colors = arcadeColors(['field', 'grid', 'ink', 'text', 'text-dim', 'yellow', 'cyan', 'pink', 'lime', 'green']);
		fx = new Effects();
		stop = frameLoop((dt) => {
			if (focused && !over) update(dt);
			else if (over) fx?.update(dt);
			draw();
		});
	});

	onDestroy(() => stop?.());
</script>

<Stage width={W} height={H} bind:ctx bind:focused {onKey} />

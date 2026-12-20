<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import Stage from './Stage.svelte';
	import { Effects, arcadeColors, drawOverlay, drawScore, frameLoop, roundRect } from './draw';
	import * as sfx from './sounds.svelte';

	/**
	 * Stackfall: pieces of four blocks fall into a well ten wide and twenty
	 * deep. Fill a row to clear it; more rows at once score more, times the
	 * level, which goes up every ten rows and drops pieces faster. A piece
	 * that can't come in ends the round.
	 */
	let { score = $bindable(0), onFinish }: { score?: number; onFinish: (score: number) => void } = $props();

	const COLS = 10;
	const ROWS = 20;
	const CELL = 26;
	const WELL_W = COLS * CELL;
	const SIDE = 110;
	const W = WELL_W + SIDE;
	const H = ROWS * CELL;
	/** Points per rows cleared at once, times the level. */
	const LINE_POINTS = [0, 100, 300, 500, 800];
	const LINES_PER_LEVEL = 10;
	/** Seconds per row at level 1, and how much faster each level falls. */
	const FALL_START = 0.8;
	const FALL_FACTOR = 0.85;
	const SOFT_DROP_POINTS = 1;
	const HARD_DROP_POINTS = 2;
	const SOFT_FALL = 0.04;
	/** How long a landed piece waits before it locks, so it can still slide. */
	const LOCK_DELAY = 0.45;
	/** Held left/right: the wait before it repeats, and the repeat. */
	const REPEAT_DELAY = 0.17;
	const REPEAT_EVERY = 0.05;

	// The seven pieces, each as its four rotations' cells, and its colour
	type PieceId = 'I' | 'O' | 'T' | 'S' | 'Z' | 'J' | 'L';
	const SHAPES: Record<PieceId, number[][]> = {
		I: [[0, 1], [1, 1], [2, 1], [3, 1]],
		O: [[1, 0], [2, 0], [1, 1], [2, 1]],
		T: [[1, 0], [0, 1], [1, 1], [2, 1]],
		S: [[1, 0], [2, 0], [0, 1], [1, 1]],
		Z: [[0, 0], [1, 0], [1, 1], [2, 1]],
		J: [[0, 0], [0, 1], [1, 1], [2, 1]],
		L: [[2, 0], [0, 1], [1, 1], [2, 1]]
	};
	const SIZE: Record<PieceId, number> = { I: 4, O: 4, T: 3, S: 3, Z: 3, J: 3, L: 3 };
	const TINT: Record<PieceId, string> = { I: 'cyan', O: 'yellow', T: 'purple', S: 'lime', Z: 'red', J: 'blue', L: 'orange' };

	function rotated(id: PieceId, turns: number): number[][] {
		let cells = SHAPES[id];
		const n = SIZE[id];
		for (let t = 0; t < ((turns % 4) + 4) % 4; t++) cells = cells.map(([x, y]) => [n - 1 - y, x]);
		return cells;
	}

	interface Piece {
		id: PieceId;
		turns: number;
		x: number;
		y: number;
	}

	let ctx = $state<CanvasRenderingContext2D | null>(null);
	let focused = $state(false);
	let colors: Record<string, string> = {};
	const well: (PieceId | null)[][] = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
	let bag: PieceId[] = [];
	let piece: Piece = { id: 'O', turns: 0, x: 0, y: -1 };
	let nextId: PieceId | null = null;
	let lines = 0;
	let level = 1;
	let fallTimer = 0;
	let lockTimer = 0;
	let softDrop = false;
	let over = false;
	let flash: { rows: number[]; t: number } | null = null;
	const repeat = { dir: 0, wait: 0 };
	let stop: (() => void) | null = null;
	let fx: Effects | null = null;
	const CLEAR_NAMES = ['', '', 'DOUBLE!', 'TRIPLE!', 'STACKFALL!'];

	function fromBag(): PieceId {
		if (bag.length === 0) {
			bag = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
			for (let i = bag.length - 1; i > 0; i--) {
				const j = Math.floor(Math.random() * (i + 1));
				[bag[i], bag[j]] = [bag[j], bag[i]];
			}
		}
		return bag.pop()!;
	}

	function fits(p: Piece): boolean {
		return rotated(p.id, p.turns).every(([cx, cy]) => {
			const x = p.x + cx;
			const y = p.y + cy;
			return x >= 0 && x < COLS && y < ROWS && (y < 0 || well[y][x] === null);
		});
	}

	function spawn() {
		const id = nextId ?? fromBag();
		nextId = fromBag();
		piece = { id, turns: 0, x: Math.floor((COLS - SIZE[id]) / 2), y: -1 };
		lockTimer = 0;
		fallTimer = 0;
		if (!fits(piece)) {
			over = true;
			sfx.gameOver();
			onFinish(score);
		}
	}

	function move(dx: number): boolean {
		const moved = { ...piece, x: piece.x + dx };
		if (!fits(moved)) return false;
		piece = moved;
		lockTimer = 0;
		sfx.move();
		return true;
	}

	function rotate() {
		// Try in place, then nudged sideways (off a wall), then up one
		for (const [kx, ky] of [[0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0], [0, -1]]) {
			const turned = { ...piece, turns: piece.turns + 1, x: piece.x + kx, y: piece.y + ky };
			if (fits(turned)) {
				piece = turned;
				lockTimer = 0;
				sfx.rotate();
				return;
			}
		}
	}

	function lock() {
		for (const [cx, cy] of rotated(piece.id, piece.turns)) {
			const y = piece.y + cy;
			if (y < 0) {
				over = true;
				sfx.gameOver();
				onFinish(score);
				return;
			}
			well[y][piece.x + cx] = piece.id;
		}
		const full = well.map((row, y) => (row.every((c) => c !== null) ? y : -1)).filter((y) => y >= 0);
		if (full.length === 0) sfx.lock();
		if (full.length > 0) {
			const gained = LINE_POINTS[full.length] * level;
			score += gained;
			lines += full.length;
			const before = level;
			level = 1 + Math.floor(lines / LINES_PER_LEVEL);
			flash = { rows: full, t: 0.18 };
			sfx.clear(full.length);
			// Sparks along each cleared row, in the colours of its blocks
			for (const y of full)
				for (let x = 0; x < COLS; x++) fx?.burst(x * CELL + CELL / 2, y * CELL + CELL / 2, colors[TINT[well[y][x]!]], 4, 160, { size: 3 });
			const midY = (full[0] + full[full.length - 1] + 1) / 2 * CELL;
			fx?.popup(WELL_W / 2, midY - 14, `+${gained.toLocaleString('en-US')}`, colors.yellow, 20);
			if (CLEAR_NAMES[full.length]) fx?.popup(WELL_W / 2, midY + 12, CLEAR_NAMES[full.length], colors.pink, 16 + full.length * 3, 1.2);
			fx?.shake(2 + full.length * 1.5, 0.2 + full.length * 0.05);
			if (level > before) {
				sfx.levelUp();
				fx?.popup(WELL_W / 2, H / 3, `LEVEL ${level}`, colors.cyan, 26, 1.4);
			}
			for (const y of full) {
				well.splice(y, 1);
				well.unshift(Array(COLS).fill(null));
			}
		}
		spawn();
	}

	function hardDrop() {
		let dropped = 0;
		while (fits({ ...piece, y: piece.y + 1 })) {
			piece = { ...piece, y: piece.y + 1 };
			dropped++;
		}
		score += dropped * HARD_DROP_POINTS;
		if (dropped > 0) {
			sfx.slam();
			fx?.shake(2.5, 0.12);
			for (const [cx, cy] of rotated(piece.id, piece.turns)) fx?.burst((piece.x + cx) * CELL + CELL / 2, (piece.y + cy + 1) * CELL, colors[TINT[piece.id]], 2, 90, { gravity: 120, size: 2 });
		}
		lock();
	}

	function update(dt: number) {
		fx?.update(dt);
		if (flash) {
			flash.t -= dt;
			if (flash.t <= 0) flash = null;
		}
		if (repeat.dir !== 0) {
			repeat.wait -= dt;
			while (repeat.wait <= 0) {
				move(repeat.dir);
				repeat.wait += REPEAT_EVERY;
			}
		}
		const below = { ...piece, y: piece.y + 1 };
		if (!fits(below)) {
			lockTimer += dt;
			if (lockTimer >= LOCK_DELAY) lock();
			return;
		}
		fallTimer += dt;
		const every = softDrop ? SOFT_FALL : FALL_START * FALL_FACTOR ** (level - 1);
		while (fallTimer >= every && fits({ ...piece, y: piece.y + 1 })) {
			fallTimer -= every;
			piece = { ...piece, y: piece.y + 1 };
			if (softDrop) score += SOFT_DROP_POINTS;
		}
	}

	function cell(c: CanvasRenderingContext2D, x: number, y: number, tint: string, size = CELL, alpha = 1) {
		c.save();
		c.globalAlpha = alpha;
		c.fillStyle = colors[tint];
		roundRect(c, x + 1, y + 1, size - 2, size - 2, 5);
		c.fill();
		c.globalAlpha = alpha * 0.3;
		c.fillStyle = colors.text;
		roundRect(c, x + 4, y + 4, size - 8, (size - 8) / 3, 3);
		c.fill();
		c.restore();
	}

	function draw() {
		const c = ctx;
		if (!c) return;
		const shake = fx?.shakeOffset() ?? { x: 0, y: 0 };
		c.fillStyle = colors.field;
		c.fillRect(0, 0, W, H);
		c.save();
		c.translate(shake.x, shake.y);
		c.strokeStyle = colors.grid;
		c.lineWidth = 1;
		for (let x = 1; x < COLS; x++) {
			c.beginPath();
			c.moveTo(x * CELL + 0.5, 0);
			c.lineTo(x * CELL + 0.5, H);
			c.stroke();
		}
		for (let y = 1; y < ROWS; y++) {
			c.beginPath();
			c.moveTo(0, y * CELL + 0.5);
			c.lineTo(WELL_W, y * CELL + 0.5);
			c.stroke();
		}
		for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (well[y][x]) cell(c, x * CELL, y * CELL, TINT[well[y][x]!]);
		if (flash) {
			c.save();
			c.globalAlpha = Math.max(0, flash.t / 0.18) * 0.6;
			c.fillStyle = colors.text;
			c.fillRect(0, 0, WELL_W, H);
			c.restore();
		}
		if (!over && piece) {
			// The shadow where it will land
			let ghost = piece;
			while (fits({ ...ghost, y: ghost.y + 1 })) ghost = { ...ghost, y: ghost.y + 1 };
			for (const [cx, cy] of rotated(ghost.id, ghost.turns)) if (ghost.y + cy >= 0) cell(c, (ghost.x + cx) * CELL, (ghost.y + cy) * CELL, TINT[piece.id], CELL, 0.2);
			for (const [cx, cy] of rotated(piece.id, piece.turns)) if (piece.y + cy >= 0) cell(c, (piece.x + cx) * CELL, (piece.y + cy) * CELL, TINT[piece.id]);
		}
		fx?.draw(c);
		c.restore();
		// The side panel
		c.fillStyle = colors.ink;
		c.fillRect(WELL_W, 0, SIDE, H);
		const sx = WELL_W + 14;
		const label = (text: string, y: number) => {
			c.font = '700 11px ui-sans-serif, system-ui, sans-serif';
			c.fillStyle = colors['text-dim'];
			c.textAlign = 'left';
			c.textBaseline = 'top';
			c.fillText(text, sx, y);
		};
		label('SCORE', 14);
		drawScore(c, score.toLocaleString('en-US'), sx, 30, colors.yellow);
		label('ROWS', 66);
		drawScore(c, String(lines), sx, 82, colors.cyan);
		label('LEVEL', 118);
		drawScore(c, String(level), sx, 134, colors.pink);
		label('NEXT', 176);
		if (nextId) for (const [cx, cy] of rotated(nextId, 0)) cell(c, sx + cx * 18, 196 + cy * 18, TINT[nextId], 18);
		if (!focused && !over) drawOverlay(c, WELL_W, H, 'Paused', 'Click to carry on', { ink: colors.ink, text: colors.text, accent: colors.cyan });
	}

	function onKey(event: KeyboardEvent, down: boolean) {
		if (over) return;
		const key = event.key.toLowerCase();
		if (key === 'arrowleft' || key === 'arrowright') {
			const dir = key === 'arrowleft' ? -1 : 1;
			if (down && !event.repeat) {
				move(dir);
				repeat.dir = dir;
				repeat.wait = REPEAT_DELAY;
			} else if (!down && repeat.dir === dir) repeat.dir = 0;
		} else if (key === 'arrowdown') softDrop = down;
		else if (down && !event.repeat && (key === 'arrowup' || key === 'x')) rotate();
		else if (down && !event.repeat && key === ' ') hardDrop();
	}

	onMount(() => {
		colors = arcadeColors(['field', 'grid', 'ink', 'text', 'text-dim', 'yellow', 'cyan', 'pink', 'purple', 'lime', 'red', 'blue', 'orange']);
		fx = new Effects();
		spawn();
		stop = frameLoop((dt) => {
			if (focused && !over) update(dt);
			draw();
		});
	});

	onDestroy(() => stop?.());
</script>

<Stage width={W} height={H} bind:ctx bind:focused {onKey} />

<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import Stage from './Stage.svelte';
	import { Effects, arcadeColors, drawOverlay, drawScore, frameLoop, roundRect } from './draw';
	import * as sfx from './sounds.svelte';

	/**
	 * Brickbreak: keep the ball in play with the paddle and break the wall.
	 * Higher rows are worth more; clearing the wall builds a new one with a
	 * faster ball. Where the ball meets the paddle sets its angle. Bricks
	 * broken in a run, without the ball touching the paddle, score more each.
	 * Three balls a round.
	 */
	let { score = $bindable(0), onFinish }: { score?: number; onFinish: (score: number) => void } = $props();

	const W = 440;
	const H = 540;
	const COLS = 10;
	const ROWS = 6;
	const MARGIN = 14;
	const GAP = 4;
	const BRICK_W = (W - MARGIN * 2 - GAP * (COLS - 1)) / COLS;
	const BRICK_H = 18;
	const WALL_TOP = 64;
	const PADDLE_W = 84;
	const PADDLE_H = 12;
	const PADDLE_Y = H - 40;
	const PADDLE_SPEED = 520;
	const BALL_R = 7;
	/** Ball speed at the first wall, and how much faster each wall and each paddle hit makes it. */
	const SPEED_START = 340;
	const SPEED_PER_WALL = 1.12;
	const SPEED_PER_HIT = 1.015;
	/** The widest the ball leaves the paddle, off its very edge. */
	const MAX_ANGLE = Math.PI / 3;
	const BALLS = 3;
	const POINTS_PER_ROW = 10;
	const SUBSTEPS = 4;
	const ROW_TINTS = ['pink', 'red', 'orange', 'yellow', 'lime', 'cyan'];

	let ctx = $state<CanvasRenderingContext2D | null>(null);
	let focused = $state(false);
	let colors: Record<string, string> = {};
	let bricks: { x: number; y: number; row: number; alive: boolean }[] = [];
	let paddleX = W / 2;
	let ball = { x: W / 2, y: PADDLE_Y - BALL_R, vx: 0, vy: 0 };
	let launched = false;
	let wall = 1;
	let speed = SPEED_START;
	let balls = BALLS;
	let over = false;
	const held = { left: false, right: false };
	let stop: (() => void) | null = null;
	let fx: Effects | null = null;
	/** Where the ball has just been, for its trail. */
	let trail: { x: number; y: number }[] = [];
	/** Bricks broken without touching the paddle: each one in a row scores a bit more. */
	let combo = 0;

	function buildWall() {
		bricks = [];
		for (let row = 0; row < ROWS; row++)
			for (let col = 0; col < COLS; col++)
				bricks.push({ x: MARGIN + col * (BRICK_W + GAP), y: WALL_TOP + row * (BRICK_H + GAP), row, alive: true });
	}

	function resetBall() {
		launched = false;
		speed = SPEED_START * SPEED_PER_WALL ** (wall - 1);
		ball = { x: paddleX, y: PADDLE_Y - BALL_R, vx: 0, vy: 0 };
	}

	function launch() {
		if (launched || over) return;
		launched = true;
		sfx.launch();
		const angle = (Math.random() - 0.5) * (MAX_ANGLE / 2);
		ball.vx = speed * Math.sin(angle);
		ball.vy = -speed * Math.cos(angle);
	}

	function hitBricks() {
		for (const b of bricks) {
			if (!b.alive) continue;
			const nx = Math.max(b.x, Math.min(ball.x, b.x + BRICK_W));
			const ny = Math.max(b.y, Math.min(ball.y, b.y + BRICK_H));
			if ((ball.x - nx) ** 2 + (ball.y - ny) ** 2 > BALL_R * BALL_R) continue;
			b.alive = false;
			combo++;
			// Each brick in a run without touching the paddle adds a row's worth more
			const gained = (ROWS - b.row + combo - 1) * POINTS_PER_ROW;
			score += gained;
			sfx.brick(b.row);
			const tintColor = colors[ROW_TINTS[b.row % ROW_TINTS.length]];
			fx?.burst(b.x + BRICK_W / 2, b.y + BRICK_H / 2, tintColor, 12, 170, { size: 2.5 });
			fx?.popup(b.x + BRICK_W / 2, b.y, combo > 1 ? `+${gained} · ${combo} in a row` : `+${gained}`, combo > 2 ? colors.pink : colors.yellow, combo > 2 ? 16 : 13, 0.7);
			fx?.shake(1.5, 0.08);
			// Bounce off the side it went in less deep on
			const overlapX = Math.min(ball.x + BALL_R - b.x, b.x + BRICK_W - (ball.x - BALL_R));
			const overlapY = Math.min(ball.y + BALL_R - b.y, b.y + BRICK_H - (ball.y - BALL_R));
			if (overlapX < overlapY) ball.vx = -ball.vx;
			else ball.vy = -ball.vy;
			return;
		}
	}

	function update(dt: number) {
		fx?.update(dt);
		if (held.left) paddleX -= PADDLE_SPEED * dt;
		if (held.right) paddleX += PADDLE_SPEED * dt;
		paddleX = Math.max(PADDLE_W / 2, Math.min(W - PADDLE_W / 2, paddleX));
		if (!launched) {
			ball.x = paddleX;
			return;
		}
		const h = dt / SUBSTEPS;
		for (let s = 0; s < SUBSTEPS; s++) {
			ball.x += ball.vx * h;
			ball.y += ball.vy * h;
			if (ball.x - BALL_R < 0) {
				ball.x = BALL_R;
				ball.vx = Math.abs(ball.vx);
				sfx.wall();
			} else if (ball.x + BALL_R > W) {
				ball.x = W - BALL_R;
				ball.vx = -Math.abs(ball.vx);
				sfx.wall();
			}
			if (ball.y - BALL_R < 0) {
				ball.y = BALL_R;
				ball.vy = Math.abs(ball.vy);
				sfx.wall();
			}
			// The paddle: the angle comes from where it hits
			if (
				ball.vy > 0 &&
				ball.y + BALL_R >= PADDLE_Y &&
				ball.y - BALL_R <= PADDLE_Y + PADDLE_H &&
				Math.abs(ball.x - paddleX) <= PADDLE_W / 2 + BALL_R
			) {
				speed *= SPEED_PER_HIT;
				const offset = Math.max(-1, Math.min(1, (ball.x - paddleX) / (PADDLE_W / 2)));
				ball.vx = speed * Math.sin(offset * MAX_ANGLE);
				ball.vy = -speed * Math.cos(offset * MAX_ANGLE);
				ball.y = PADDLE_Y - BALL_R;
				combo = 0;
				sfx.paddle();
				fx?.burst(ball.x, PADDLE_Y, colors.purple, 6, 100, { gravity: 200, size: 2 });
			}
			hitBricks();
			if (ball.y - BALL_R > H) {
				balls--;
				combo = 0;
				trail = [];
				fx?.shake(5, 0.3);
				if (balls <= 0) {
					over = true;
					sfx.gameOver();
					setTimeout(() => onFinish(score), 500);
				} else {
					sfx.lost();
					resetBall();
				}
				return;
			}
		}
		trail.push({ x: ball.x, y: ball.y });
		if (trail.length > 10) trail.shift();
		if (bricks.every((b) => !b.alive)) {
			sfx.fanfare(true);
			fx?.popup(W / 2, H / 2, `WALL ${wall} CLEARED!`, colors.yellow, 26, 1.6);
			for (let i = 0; i < 6; i++) fx?.burst(40 + Math.random() * (W - 80), 80 + Math.random() * 120, colors[ROW_TINTS[i]], 16, 220);
			trail = [];
			wall++;
			buildWall();
			resetBall();
		}
	}

	function draw() {
		const c = ctx;
		if (!c) return;
		const shake = fx?.shakeOffset() ?? { x: 0, y: 0 };
		c.fillStyle = colors.field;
		c.fillRect(0, 0, W, H);
		c.save();
		c.translate(shake.x, shake.y);
		for (const b of bricks) {
			if (!b.alive) continue;
			c.fillStyle = colors[ROW_TINTS[b.row % ROW_TINTS.length]];
			roundRect(c, b.x, b.y, BRICK_W, BRICK_H, 4);
			c.fill();
			c.save();
			c.globalAlpha = 0.3;
			c.fillStyle = colors.text;
			roundRect(c, b.x + 3, b.y + 3, BRICK_W - 6, 4, 2);
			c.fill();
			c.restore();
		}
		c.fillStyle = colors.purple;
		roundRect(c, paddleX - PADDLE_W / 2, PADDLE_Y, PADDLE_W, PADDLE_H, 6);
		c.fill();
		// The ball's trail, fading
		trail.forEach((p, i) => {
			c.globalAlpha = (i / trail.length) * 0.35;
			c.fillStyle = colors.cyan;
			c.beginPath();
			c.arc(p.x, p.y, BALL_R * (0.4 + 0.6 * (i / trail.length)), 0, Math.PI * 2);
			c.fill();
		});
		c.globalAlpha = 1;
		c.fillStyle = colors.text;
		c.beginPath();
		c.arc(ball.x, ball.y, BALL_R, 0, Math.PI * 2);
		c.fill();
		fx?.draw(c);
		c.restore();
		drawScore(c, score.toLocaleString('en-US'), 12, 14, colors.yellow);
		// Balls left, and which wall
		for (let i = 0; i < balls; i++) {
			c.fillStyle = colors.cyan;
			c.beginPath();
			c.arc(W - 16 - i * 18, 24, 6, 0, Math.PI * 2);
			c.fill();
		}
		c.font = '700 12px ui-sans-serif, system-ui, sans-serif';
		c.fillStyle = colors['text-dim'];
		c.textAlign = 'center';
		c.textBaseline = 'top';
		c.fillText(`Wall ${wall}`, W / 2, 18);
		if (!focused && !over) drawOverlay(c, W, H, 'Paused', 'Click to carry on', { ink: colors.ink, text: colors.text, accent: colors.cyan });
		else if (!launched && !over) {
			c.font = '600 14px ui-sans-serif, system-ui, sans-serif';
			c.fillStyle = colors.text;
			c.textAlign = 'center';
			c.fillText('Click or press Space to launch', W / 2, PADDLE_Y - 60);
		}
	}

	function onKey(event: KeyboardEvent, down: boolean) {
		if (event.key === 'ArrowLeft' || event.key === 'a') held.left = down;
		else if (event.key === 'ArrowRight' || event.key === 'd') held.right = down;
		else if (down && (event.key === ' ' || event.key === 'ArrowUp')) launch();
	}

	function onPointer(x: number, _y: number, kind: 'move' | 'down' | 'up') {
		paddleX = x;
		if (kind === 'down') launch();
	}

	onMount(() => {
		colors = arcadeColors(['field', 'ink', 'text', 'text-dim', 'yellow', 'cyan', 'pink', 'red', 'orange', 'lime', 'purple']);
		fx = new Effects();
		buildWall();
		stop = frameLoop((dt) => {
			if (focused && !over) update(dt);
			else if (over) fx?.update(dt);
			draw();
		});
	});

	onDestroy(() => stop?.());
</script>

<Stage width={W} height={H} bind:ctx bind:focused {onKey} {onPointer} />

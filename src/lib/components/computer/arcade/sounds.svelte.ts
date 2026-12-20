/**
 * The arcade's sounds, made in the browser with the Web Audio API (no sound
 * files), chiptune style: blips, pops, sweeps and little fanfares. Same
 * approach as the casino's (`apps/casino/sounds.svelte.ts`): one
 * AudioContext, started on the first sound (always after a click or a key,
 * so the browser allows it). Muting is kept in localStorage.
 */

const MUTE_KEY = 'arcadeMuted';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;

export const arcadeSound = $state({
	muted: typeof localStorage !== 'undefined' && localStorage.getItem(MUTE_KEY) === '1'
});

export function toggleArcadeMute() {
	arcadeSound.muted = !arcadeSound.muted;
	localStorage.setItem(MUTE_KEY, arcadeSound.muted ? '1' : '0');
	if (!arcadeSound.muted) blip();
}

/** The context, or null when muted or there's no audio. */
function audio(): AudioContext | null {
	if (arcadeSound.muted || typeof window === 'undefined') return null;
	if (!ctx) {
		const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
		if (!Ctx) return null;
		ctx = new Ctx();
		master = ctx.createGain();
		master.gain.value = 0.4;
		const comp = ctx.createDynamicsCompressor();
		master.connect(comp).connect(ctx.destination);
		noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
		const data = noise.getChannelData(0);
		for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
	}
	if (ctx.state === 'suspended') ctx.resume();
	return ctx;
}

interface ToneOptions {
	type?: OscillatorType;
	gain?: number;
	/** Seconds from now. */
	at?: number;
	dur?: number;
	/** Glide to this frequency over the tone. */
	to?: number;
	attack?: number;
}

function tone(freq: number, { type = 'square', gain = 0.1, at = 0, dur = 0.1, to, attack = 0.004 }: ToneOptions = {}) {
	const a = audio();
	if (!a || !master) return;
	const t = a.currentTime + at;
	const osc = a.createOscillator();
	const env = a.createGain();
	osc.type = type;
	osc.frequency.setValueAtTime(freq, t);
	if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
	env.gain.setValueAtTime(0.0001, t);
	env.gain.exponentialRampToValueAtTime(gain, t + attack);
	env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
	osc.connect(env).connect(master);
	osc.start(t);
	osc.stop(t + dur + 0.02);
}

interface NoiseOptions {
	at?: number;
	dur?: number;
	gain?: number;
	filter?: BiquadFilterType;
	freq?: number;
	to?: number;
	q?: number;
}

function hiss({ at = 0, dur = 0.05, gain = 0.2, filter = 'highpass', freq = 2000, to, q = 1 }: NoiseOptions = {}) {
	const a = audio();
	if (!a || !master || !noise) return;
	const t = a.currentTime + at;
	const src = a.createBufferSource();
	src.buffer = noise;
	const f = a.createBiquadFilter();
	f.type = filter;
	f.frequency.setValueAtTime(freq, t);
	if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
	f.Q.value = q;
	const env = a.createGain();
	env.gain.setValueAtTime(gain, t);
	env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
	src.connect(f).connect(env).connect(master);
	src.start(t, Math.random() * 0.5);
	src.stop(t + dur + 0.02);
}

/** A note `semitones` above C5. */
const NOTE = (semitones: number) => 523.25 * Math.pow(2, semitones / 12);

// ---- The hub

/** A button or a menu move. */
export function blip() {
	tone(NOTE(7), { dur: 0.05, gain: 0.07 });
	tone(NOTE(12), { dur: 0.05, gain: 0.06, at: 0.04 });
}

/** A round starting: a quick count-in. */
export function start() {
	[0, 4, 7, 12].forEach((s, i) => tone(NOTE(s), { dur: 0.09, gain: 0.08, at: i * 0.07 }));
}

/** A round over: notes falling. */
export function gameOver() {
	[7, 4, 0, -5].forEach((s, i) => tone(NOTE(s), { type: 'triangle', dur: i === 3 ? 0.45 : 0.14, gain: 0.14, at: i * 0.13 }));
	tone(NOTE(-17), { type: 'square', dur: 0.5, gain: 0.05, at: 0.39 });
}

/** A new best this week, or the top of a board: a fanfare. */
export function fanfare(big = false) {
	const steps = big ? [0, 4, 7, 12, 7, 12, 16, 19, 24] : [0, 4, 7, 12, 16];
	steps.forEach((s, i) => {
		tone(NOTE(s), { dur: 0.12, gain: 0.08, at: i * 0.08 });
		tone(NOTE(s) * 2, { type: 'triangle', dur: 0.15, gain: 0.05, at: i * 0.08 });
	});
	const end = steps.length * 0.08;
	for (const s of [12, 16, 19]) tone(NOTE(s), { type: 'triangle', dur: 0.7, gain: 0.06, at: end, attack: 0.02 });
}

// ---- Orchard Drop

/** A fruit let go. */
export function drop() {
	tone(700, { type: 'sine', dur: 0.12, gain: 0.12, to: 300 });
}

/** A fruit landing hard: a soft bump, heavier for bigger fruit. */
export function bump(tier: number, force: number) {
	const g = Math.min(0.18, 0.03 + force * 0.0002);
	tone(220 - tier * 12, { type: 'sine', dur: 0.08, gain: g, to: 90 });
}

/** Two fruit merging: a pop and a pluck, higher up the scale for bigger fruit. */
export function merge(tier: number) {
	hiss({ dur: 0.05, gain: 0.12, filter: 'bandpass', freq: 1800, q: 2 });
	const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 28];
	const n = NOTE(scale[Math.min(tier, scale.length - 1)] - 5);
	tone(n, { type: 'triangle', dur: 0.2, gain: 0.14 });
	tone(n * 1.5, { type: 'sine', dur: 0.18, gain: 0.07, at: 0.04 });
	if (tier >= 6) fanfare(tier >= 9);
}

/** The jar about to spill: a warning beep. */
export function warn() {
	tone(880, { type: 'square', dur: 0.06, gain: 0.05 });
}

// ---- Stackfall

export function move() {
	tone(400, { type: 'square', dur: 0.025, gain: 0.035 });
}

export function rotate() {
	tone(600, { type: 'square', dur: 0.04, gain: 0.05, to: 900 });
}

/** A piece locking into place. */
export function lock() {
	tone(140, { type: 'triangle', dur: 0.08, gain: 0.14, to: 80 });
	hiss({ dur: 0.03, gain: 0.08, filter: 'lowpass', freq: 1200 });
}

/** Slammed straight down. */
export function slam() {
	hiss({ dur: 0.12, gain: 0.14, filter: 'bandpass', freq: 3000, to: 400, q: 1.5 });
	tone(110, { type: 'sine', dur: 0.15, gain: 0.25, to: 50 });
}

/** Rows cleared: a sweep, bigger for more rows. */
export function clear(rows: number) {
	hiss({ dur: 0.25 + rows * 0.05, gain: 0.12, filter: 'bandpass', freq: 500, to: 6000, q: 2 });
	const steps = [0, 4, 7, 12, 16, 19, 24].slice(0, 2 + rows);
	steps.forEach((s, i) => tone(NOTE(s), { dur: 0.1, gain: 0.07, at: i * 0.05 }));
	if (rows >= 4) fanfare(true);
}

export function levelUp() {
	[0, 7, 12, 19, 24].forEach((s, i) => tone(NOTE(s), { type: 'triangle', dur: 0.12, gain: 0.1, at: i * 0.06 }));
}

// ---- Coil

/** A bite: a chirp, a step higher the longer the snake. */
export function eat(length: number, golden: boolean) {
	const n = NOTE((length % 12) - 3);
	tone(n, { dur: 0.06, gain: 0.08 });
	tone(n * 2, { dur: 0.08, gain: 0.06, at: 0.05 });
	if (golden) [0, 4, 7, 12].forEach((s, i) => tone(NOTE(s + 12), { type: 'triangle', dur: 0.1, gain: 0.07, at: 0.1 + i * 0.05 }));
}

export function turn() {
	tone(300, { type: 'square', dur: 0.02, gain: 0.025 });
}

/** Hitting a wall, a block, or yourself. */
export function crash() {
	hiss({ dur: 0.35, gain: 0.25, filter: 'lowpass', freq: 2500, to: 150 });
	tone(180, { type: 'sawtooth', dur: 0.35, gain: 0.1, to: 40 });
}

// ---- Brickbreak

export function paddle() {
	tone(330, { type: 'square', dur: 0.05, gain: 0.08 });
}

export function wall() {
	tone(220, { type: 'square', dur: 0.03, gain: 0.04 });
}

/** A brick broken: higher rows ring higher. */
export function brick(row: number) {
	tone(NOTE(12 - row * 2), { type: 'square', dur: 0.06, gain: 0.08 });
	hiss({ dur: 0.04, gain: 0.08, freq: 4000 });
}

/** A ball lost. */
export function lost() {
	tone(440, { type: 'triangle', dur: 0.4, gain: 0.12, to: 110 });
}

export function launch() {
	tone(300, { type: 'square', dur: 0.1, gain: 0.06, to: 900 });
}

// ---- Rooftop Run

export function jump() {
	tone(300, { type: 'square', dur: 0.12, gain: 0.06, to: 700 });
}

export function land() {
	hiss({ dur: 0.05, gain: 0.08, filter: 'lowpass', freq: 800 });
}

/** Every hundred metres. */
export function milestone() {
	[12, 16, 19].forEach((s, i) => tone(NOTE(s), { dur: 0.08, gain: 0.07, at: i * 0.06 }));
}

/** Falling off a roof: a long whistle down. */
export function fall() {
	tone(900, { type: 'sine', dur: 0.7, gain: 0.1, to: 120 });
}

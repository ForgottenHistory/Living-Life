/**
 * The casino's sounds, made in the browser with the Web Audio API (no sound
 * files): chips, reels, the roulette ball, cards, wins and losses. One
 * AudioContext, started on the first sound (always from a click, so the
 * browser allows it). Muting is kept in localStorage.
 */

const MUTE_KEY = 'casinoMuted';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;

export const casinoSound = $state({
	muted: typeof localStorage !== 'undefined' && localStorage.getItem(MUTE_KEY) === '1'
});

export function toggleMute() {
	casinoSound.muted = !casinoSound.muted;
	localStorage.setItem(MUTE_KEY, casinoSound.muted ? '1' : '0');
	if (!casinoSound.muted) chip();
}

/** The context, or null when muted or there's no audio. */
function audio(): AudioContext | null {
	if (casinoSound.muted || typeof window === 'undefined') return null;
	if (!ctx) {
		const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
		if (!Ctx) return null;
		ctx = new Ctx();
		master = ctx.createGain();
		master.gain.value = 0.5;
		// A touch of compression so stacked wins don't clip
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

function tone(freq: number, { type = 'sine', gain = 0.3, at = 0, dur = 0.15, to, attack = 0.005 }: ToneOptions = {}) {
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
	/** Sweep the filter to this frequency. */
	to?: number;
	q?: number;
}

function hiss({ at = 0, dur = 0.05, gain = 0.3, filter = 'highpass', freq = 2000, to, q = 1 }: NoiseOptions = {}) {
	const a = audio();
	if (!a || !master || !noise) return;
	const t = a.currentTime + at;
	const src = a.createBufferSource();
	src.buffer = noise;
	src.playbackRate.value = 0.8 + Math.random() * 0.4;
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

/** A chip set down on the felt: a bright clack. */
export function chip() {
	tone(2600, { type: 'triangle', gain: 0.25, dur: 0.05 });
	tone(3900, { type: 'triangle', gain: 0.15, dur: 0.04, at: 0.012 });
	hiss({ dur: 0.04, gain: 0.2, freq: 3000 });
}

/** A tab or a small button. */
export function click() {
	tone(1200, { type: 'square', gain: 0.06, dur: 0.03 });
}

/** The lever pulled: a clunk and a rising whirr. */
export function lever() {
	tone(180, { type: 'triangle', gain: 0.35, dur: 0.15, to: 70 });
	hiss({ dur: 0.35, gain: 0.12, filter: 'bandpass', freq: 400, to: 1800, q: 2 });
}

/** One rattle of the spinning reels (called every frame while they spin). */
export function reelTick() {
	tone(260 + Math.random() * 220, { type: 'square', gain: 0.05, dur: 0.035 });
	hiss({ dur: 0.02, gain: 0.08, freq: 4000 });
}

/** A reel slamming to a stop; each one a little higher. */
export function reelStop(index: number) {
	tone(150 + index * 30, { type: 'sine', gain: 0.5, dur: 0.14, to: 55 });
	tone(900 + index * 150, { type: 'square', gain: 0.08, dur: 0.04 });
	hiss({ dur: 0.05, gain: 0.25, filter: 'lowpass', freq: 1500 });
}

/** The ball sent spinning: a whoosh round the rim. */
export function ballLaunch() {
	hiss({ dur: 0.6, gain: 0.18, filter: 'bandpass', freq: 600, to: 3000, q: 3 });
	tone(500, { type: 'sine', gain: 0.08, dur: 0.6, to: 1400 });
}

/** The ball clicking over the frets (called every frame, slowing down). */
export function ballTick() {
	tone(2800 + Math.random() * 1400, { type: 'triangle', gain: 0.12, dur: 0.025 });
	hiss({ dur: 0.015, gain: 0.12, freq: 5000 });
}

/** The ball bouncing into its pocket and settling. */
export function ballDrop() {
	[0, 0.09, 0.16, 0.21].forEach((at, i) => {
		tone(3200 - i * 300, { type: 'triangle', gain: 0.2 - i * 0.04, dur: 0.03, at });
		hiss({ at, dur: 0.02, gain: 0.15 - i * 0.03, freq: 4500 });
	});
	tone(320, { type: 'sine', gain: 0.25, dur: 0.12, at: 0.26, to: 180 });
}

/** A card slid off the shoe. */
export function card(at = 0) {
	hiss({ at, dur: 0.12, gain: 0.35, filter: 'bandpass', freq: 1500, to: 6000, q: 0.8 });
	hiss({ at: at + 0.1, dur: 0.03, gain: 0.2, filter: 'lowpass', freq: 1200 });
}

/** A coin hitting the tray. */
export function coin(at = 0) {
	const base = 1900 + Math.random() * 600;
	tone(base, { type: 'sine', gain: 0.18, dur: 0.35, at });
	tone(base * 1.66, { type: 'sine', gain: 0.1, dur: 0.25, at });
	tone(base * 2.7, { type: 'sine', gain: 0.05, dur: 0.15, at });
}

const NOTE = (semitones: number) => 523.25 * Math.pow(2, semitones / 12);

/**
 * A win: an arpeggio that climbs, then coins. `level` 1 is a win, 2 a big win
 * (4× the stake), 3 a jackpot (20×).
 */
export function win(level: 1 | 2 | 3 = 1) {
	const steps = level === 1 ? [0, 4, 7, 12] : level === 2 ? [0, 4, 7, 12, 16, 19, 24] : [0, 4, 7, 12, 7, 12, 16, 19, 24, 28, 31, 36];
	const gap = level === 3 ? 0.07 : 0.08;
	steps.forEach((s, i) => {
		tone(NOTE(s), { type: 'square', gain: 0.1, dur: 0.18, at: i * gap });
		tone(NOTE(s) * 2, { type: 'triangle', gain: 0.08, dur: 0.22, at: i * gap });
	});
	const end = steps.length * gap;
	// The last chord rings
	for (const s of [12, 16, 19, 24]) {
		tone(NOTE(s), { type: level === 1 ? 'triangle' : 'sawtooth', gain: level === 1 ? 0.08 : 0.05, dur: level === 3 ? 1.4 : 0.7, at: end, attack: 0.02 });
	}
	const coins = level === 1 ? 6 : level === 2 ? 16 : 36;
	for (let i = 0; i < coins; i++) coin(end * 0.6 + Math.random() * (level === 3 ? 2 : 1.2));
}

/** A loss: a sad little trombone, quietly. */
export function lose() {
	tone(330, { type: 'sawtooth', gain: 0.07, dur: 0.28, to: 310 });
	tone(262, { type: 'sawtooth', gain: 0.07, dur: 0.5, at: 0.3, to: 220 });
}

/** A push: stake back, two flat notes. */
export function push() {
	tone(440, { type: 'triangle', gain: 0.1, dur: 0.15 });
	tone(440, { type: 'triangle', gain: 0.1, dur: 0.15, at: 0.18 });
}

/** The sound for a finished round, by what it came to. */
export function result(net: number, stake: number) {
	if (net > 0) win(net >= stake * 20 ? 3 : net >= stake * 4 ? 2 : 1);
	else if (net < 0) lose();
	else push();
}

/** A gem turned over in Mines: a bright chime, a step higher for each one in a row. */
export function gem(count: number) {
	// At most 24 gems on a board: two octaves up
	const base = NOTE(count);
	tone(base, { type: 'sine', gain: 0.18, dur: 0.3 });
	tone(base * 2, { type: 'triangle', gain: 0.08, dur: 0.25, at: 0.03 });
	tone(base * 3, { type: 'sine', gain: 0.05, dur: 0.2, at: 0.06 });
}

/** A mine going off, or the rocket blowing up: a thump and a long rumble. */
export function boom() {
	tone(120, { type: 'sine', gain: 0.6, dur: 0.6, to: 30 });
	tone(60, { type: 'square', gain: 0.12, dur: 0.4, to: 25 });
	hiss({ dur: 0.9, gain: 0.5, filter: 'lowpass', freq: 2500, to: 120 });
	hiss({ dur: 0.15, gain: 0.3, freq: 3000 });
}

/**
 * The rocket's engine while it climbs: a roar that rises with the multiplier.
 * Returns the controls (`set` the multiplier each frame, `stop` when it's over),
 * or null when muted.
 */
export function engine(): { set: (multiplier: number) => void; stop: () => void } | null {
	const a = audio();
	if (!a || !master || !noise) return null;
	const t = a.currentTime;
	const out = a.createGain();
	out.gain.setValueAtTime(0.0001, t);
	out.gain.exponentialRampToValueAtTime(1, t + 0.3);
	out.connect(master);
	// The roar: looping noise through a low-pass that opens up as it climbs
	const src = a.createBufferSource();
	src.buffer = noise;
	src.loop = true;
	const filter = a.createBiquadFilter();
	filter.type = 'lowpass';
	filter.frequency.value = 300;
	const roar = a.createGain();
	roar.gain.value = 0.25;
	src.connect(filter).connect(roar).connect(out);
	// The whine: a quiet tone sliding up
	const osc = a.createOscillator();
	osc.type = 'sawtooth';
	osc.frequency.value = 110;
	const whine = a.createGain();
	whine.gain.value = 0.025;
	osc.connect(whine).connect(out);
	src.start(t);
	osc.start(t);
	let stopped = false;
	return {
		set(multiplier: number) {
			if (stopped) return;
			const lift = Math.log2(Math.max(1, multiplier));
			const now = a.currentTime;
			filter.frequency.setTargetAtTime(300 + lift * 700, now, 0.1);
			osc.frequency.setTargetAtTime(110 * Math.pow(2, lift * 0.6), now, 0.1);
		},
		stop() {
			if (stopped) return;
			stopped = true;
			const now = a.currentTime;
			out.gain.cancelScheduledValues(now);
			out.gain.setValueAtTime(out.gain.value, now);
			out.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
			src.stop(now + 0.2);
			osc.stop(now + 0.2);
		}
	};
}

/** Lift-off: a deep whoosh. */
export function liftOff() {
	hiss({ dur: 0.8, gain: 0.3, filter: 'bandpass', freq: 200, to: 1500, q: 1.5 });
	tone(80, { type: 'sine', gain: 0.3, dur: 0.6, to: 160 });
}

/** A VIP level reached: a fanfare, then a jackpot's worth of coins. */
export function levelUp() {
	[0, 0, 7, 12].forEach((s, i) => tone(NOTE(s), { type: 'square', gain: 0.1, dur: i === 3 ? 0.8 : 0.14, at: i * 0.15 }));
	win(3);
}

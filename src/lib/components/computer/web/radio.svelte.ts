/**
 * Basement Radio (basement.city): four stations made up as they go with the
 * Web Audio API, no sound files. A bar is lined up a little ahead of time and
 * then the next, so it never repeats exactly. It keeps playing while you
 * browse, until you stop it or close the browser.
 */

export const STATIONS = [
	{ id: 'oz', name: 'Oz After Dark', about: 'Slow, dusty, a bit out of tune' },
	{ id: 'lift', name: 'Lift Music with Mrs Halloway', about: 'Going up. No hurry' },
	{ id: 'pirate', name: 'Pirate 4AM', about: 'Nobody knows who does this one' },
	{ id: 'numbers', name: 'The Numbers', about: 'Five notes, a gap, five notes' }
] as const;

export type StationId = (typeof STATIONS)[number]['id'];

export const radio = $state<{ station: StationId | null; volume: number }>({ station: null, volume: 0.6 });

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let out: GainNode | null = null;
let noise: AudioBuffer | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let nextBar = 0;
let bar = 0;

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const pick = <T>(items: readonly T[]) => items[Math.floor(Math.random() * items.length)];

function note(midi: number, at: number, dur: number, { type = 'sine' as OscillatorType, gain = 0.1, attack = 0.01, detune = 0, cutoff = 0 } = {}) {
	if (!ctx || !out) return;
	const osc = ctx.createOscillator();
	const env = ctx.createGain();
	osc.type = type;
	osc.frequency.value = hz(midi);
	osc.detune.value = detune;
	env.gain.setValueAtTime(0.0001, at);
	env.gain.exponentialRampToValueAtTime(gain, at + attack);
	env.gain.exponentialRampToValueAtTime(0.0001, at + dur);
	if (cutoff) {
		const filter = ctx.createBiquadFilter();
		filter.type = 'lowpass';
		filter.frequency.value = cutoff;
		osc.connect(filter).connect(env);
	} else osc.connect(env);
	env.connect(out);
	osc.start(at);
	osc.stop(at + dur + 0.05);
}

function hiss(at: number, dur: number, gain: number, freq: number, type: BiquadFilterType = 'highpass') {
	if (!ctx || !out || !noise) return;
	const src = ctx.createBufferSource();
	src.buffer = noise;
	src.loop = true;
	const filter = ctx.createBiquadFilter();
	filter.type = type;
	filter.frequency.value = freq;
	const env = ctx.createGain();
	env.gain.setValueAtTime(gain, at);
	env.gain.exponentialRampToValueAtTime(0.0001, at + dur);
	src.connect(filter).connect(env).connect(out);
	src.start(at, Math.random());
	src.stop(at + dur);
}

function kick(at: number, gain: number) {
	if (!ctx || !out) return;
	const osc = ctx.createOscillator();
	const env = ctx.createGain();
	osc.frequency.setValueAtTime(130, at);
	osc.frequency.exponentialRampToValueAtTime(42, at + 0.12);
	env.gain.setValueAtTime(gain, at);
	env.gain.exponentialRampToValueAtTime(0.0001, at + 0.28);
	osc.connect(env).connect(out);
	osc.start(at);
	osc.stop(at + 0.3);
}

/** Line up one bar at `t`; returns how long it is, in seconds. */
const BARS: Record<StationId, (t: number, n: number) => number> = {
	oz(t, n) {
		const beat = 60 / 74;
		// Dm9, G13, Cmaj9, Am9
		const chord = [[50, 65, 69, 72, 76], [43, 65, 69, 71, 76], [48, 64, 67, 71, 74], [45, 64, 67, 72, 71]][n % 4];
		chord.slice(1).forEach((m, i) => note(m, t + i * 0.018, beat * 3.6, { type: 'triangle', gain: 0.05, attack: 0.03, detune: Math.random() * 14 - 7, cutoff: 1100 }));
		note(chord[0], t, beat * 1.4, { gain: 0.16 });
		note(chord[0], t + beat * 2.5, beat, { gain: 0.12 });
		kick(t, 0.4);
		kick(t + beat * 2.58, 0.32);
		for (const b of [1, 3]) hiss(t + beat * b, 0.16, 0.08, 1700, 'bandpass');
		for (let i = 0; i < 8; i++) hiss(t + (beat / 2) * (i + (i % 2 ? 0.14 : 0)), 0.04, 0.022, 7500);
		for (let i = 0; i < 6; i++) hiss(t + Math.random() * beat * 4, 0.012, 0.05, 3000, 'bandpass');
		if (Math.random() < 0.7) for (let i = 0; i < 3; i++) note(pick([74, 76, 79, 81, 84]), t + beat * (1 + pick([0, 0.5, 1, 1.5, 2])), beat, { gain: 0.035, detune: Math.random() * 16 - 8, cutoff: 1800 });
		return beat * 4;
	},
	lift(t, n) {
		const beat = 60 / 124;
		const chord = [[48, 64, 67, 71], [45, 64, 67, 72], [50, 65, 69, 72], [43, 65, 71, 74]][n % 4];
		for (const at of [0, 1.5, 3, 4, 5.5, 7]) chord.slice(1).forEach((m) => note(m, t + at * beat, beat * 0.7, { type: 'triangle', gain: 0.032, cutoff: 1600 }));
		for (const at of [0, 3, 4, 7]) note(at % 4 ? chord[0] + 7 : chord[0], t + at * beat, beat * 0.9, { gain: 0.14 });
		for (let i = 0; i < 16; i++) hiss(t + (beat / 2) * i, 0.03, i % 4 === 2 ? 0.03 : 0.014, 6500);
		let step = 0;
		while (step < 7) {
			note(pick(chord.slice(1)) + 12, t + step * beat, beat * 1.3, { gain: 0.055, attack: 0.02 });
			step += pick([0.5, 1, 1, 1.5, 2]);
		}
		// Your floor
		if (n % 16 === 15) [88, 84].forEach((m, i) => note(m, t + beat * 6 + i * 0.4, 1, { gain: 0.07 }));
		return beat * 8;
	},
	pirate(t, n) {
		const beat = 60 / 132;
		const root = [33, 33, 36, 31][Math.floor(n / 4) % 4];
		for (let b = 0; b < 4; b++) {
			kick(t + b * beat, 0.5);
			hiss(t + (b + 0.5) * beat, 0.05, 0.05, 8000);
			if (b % 2) hiss(t + b * beat, 0.11, 0.07, 1500, 'bandpass');
		}
		for (let i = 0; i < 16; i++) if (Math.random() < 0.7) note(root + pick([0, 0, 0, 12, 7, 3]), t + (beat / 4) * i, beat / 4, { type: 'sawtooth', gain: 0.06, cutoff: 350 + 500 * (1 + Math.sin(n / 3)) });
		if (n % 8 > 3) [0, 3, 7].forEach((m) => note(root + 36 + m, t, beat * 4, { type: 'sawtooth', gain: 0.014, attack: 0.5, cutoff: 1400 }));
		return beat * 4;
	},
	numbers(t) {
		hiss(t, 5.5, 0.02, 900, 'bandpass');
		for (let i = 0; i < 5; i++) note(pick([69, 72, 74, 76, 79]), t + i * 0.55, 0.45, { gain: 0.1, attack: 0.02 });
		return 5.5;
	}
};

function lineUp() {
	if (!ctx || !radio.station) return;
	// A tab in the background gets its timers late: pick up from now, not from where it should have been
	if (nextBar < ctx.currentTime) nextBar = ctx.currentTime + 0.05;
	while (nextBar < ctx.currentTime + 1.5) nextBar += BARS[radio.station](nextBar, bar++);
}

function hush() {
	if (timer) clearInterval(timer);
	timer = null;
	out?.disconnect();
	out = null;
}

export function play(station: StationId) {
	hush();
	if (!ctx) {
		ctx = new AudioContext();
		master = ctx.createGain();
		master.gain.value = radio.volume;
		const comp = ctx.createDynamicsCompressor();
		master.connect(comp).connect(ctx.destination);
		noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
		const data = noise.getChannelData(0);
		for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
	}
	ctx.resume();
	out = ctx.createGain();
	out.connect(master!);
	radio.station = station;
	nextBar = ctx.currentTime + 0.05;
	bar = 0;
	lineUp();
	timer = setInterval(lineUp, 400);
}

export function stop() {
	hush();
	radio.station = null;
}

export function setVolume(volume: number) {
	radio.volume = volume;
	if (master) master.gain.value = volume;
}

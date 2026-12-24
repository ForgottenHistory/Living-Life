/**
 * Blackout's sounds, made in the browser with the Web Audio API like the
 * arcade's (`arcade/sounds.svelte.ts`): key ticks, a lock giving way, the
 * trace getting closer. Muting is kept in localStorage.
 */

const MUTE_KEY = 'hackMuted';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;

export const hackSound = $state({
	muted: typeof localStorage !== 'undefined' && localStorage.getItem(MUTE_KEY) === '1'
});

export function toggleHackMute() {
	hackSound.muted = !hackSound.muted;
	localStorage.setItem(MUTE_KEY, hackSound.muted ? '1' : '0');
	if (!hackSound.muted) tick();
}

/** The context, or null when muted or there's no audio. */
function audio(): AudioContext | null {
	if (hackSound.muted || typeof window === 'undefined' || !window.AudioContext) return null;
	if (!ctx) {
		ctx = new AudioContext();
		master = ctx.createGain();
		master.gain.value = 0.35;
		master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
	}
	if (ctx.state === 'suspended') ctx.resume();
	return ctx;
}

function tone(freq: number, { type = 'square' as OscillatorType, gain = 0.08, at = 0, dur = 0.08, to = 0 } = {}) {
	const a = audio();
	if (!a || !master) return;
	const t = a.currentTime + at;
	const osc = a.createOscillator();
	const env = a.createGain();
	osc.type = type;
	osc.frequency.setValueAtTime(freq, t);
	if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
	env.gain.setValueAtTime(0.0001, t);
	env.gain.exponentialRampToValueAtTime(gain, t + 0.004);
	env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
	osc.connect(env).connect(master);
	osc.start(t);
	osc.stop(t + dur + 0.02);
}

/** A key, or a cell picked. */
export const tick = () => tone(1400 + Math.random() * 500, { dur: 0.018, gain: 0.03 });
/** Something went through. */
export const good = () => [520, 780, 1040].forEach((f, i) => tone(f, { type: 'triangle', at: i * 0.06, dur: 0.12, gain: 0.1 }));
/** Something didn't. */
export const bad = () => tone(190, { type: 'sawtooth', dur: 0.28, gain: 0.09, to: 80 });
/** The dial-up squeal of a new line. */
export const connect = () => [300, 1200, 700, 1900, 1100].forEach((f, i) => tone(f, { type: 'sawtooth', at: i * 0.07, dur: 0.07, gain: 0.03, to: f * 1.4 }));
/** A watchdog waking up. */
export const alert = () => [0, 0.16, 0.32].forEach((at) => tone(960, { at, dur: 0.1, gain: 0.09, to: 720 }));
/** The trace's heartbeat, higher as they get closer (0-100). */
export const pulse = (trace: number) => tone(110 + trace * 2.2, { type: 'sine', dur: 0.09, gain: 0.05 + trace / 1000 });
/** They have you. */
export const traced = () => {
	for (let i = 0; i < 6; i++) tone(i % 2 ? 420 : 640, { type: 'sawtooth', at: i * 0.18, dur: 0.17, gain: 0.1 });
	tone(70, { type: 'sine', dur: 1.4, gain: 0.25, to: 30 });
};
/** Out, line dead. */
export const hangUp = () => tone(700, { type: 'triangle', dur: 0.35, gain: 0.1, to: 120 });

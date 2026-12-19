/**
 * Every module that registers a catch-up handler (lifeService.registerCatchUp),
 * imported once so the handlers are in place before any action runs. A new
 * system with a catch-up adds its import here. Rent lives in lifeService.
 */
import './lifeService';

// ── careers ──
// (end careers)

// ── skills ──
// (end skills)

// ── people ──
// (end people)

// ── city life ──
import './cityLifeService';
// (end city life)

// ── money ──
// (end money)


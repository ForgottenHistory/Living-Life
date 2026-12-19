/**
 * Every module that registers a catch-up handler (lifeService.registerCatchUp),
 * imported once so the handlers are in place before any action runs. A new
 * system with a catch-up adds its import here. Rent lives in lifeService.
 */
import './lifeService';

// ── careers ──
import './careerService';
// (end careers)

// ── skills ──
import './trainingService';
// (end skills)

// ── people ──
import './peopleService';
// (end people)

// ── city life ──
import './cityLifeService';
// (end city life)

// ── money ──
import './marketService';
// (end money)

// ── business ──
import './businessService';
// (end business)

// ── underworld ──
import './underworldService';
// (end underworld)

// ── apps ──
import './socialService';
// (end apps)

// ── goals ──
import './goalsService';
import './homeLifeService';
// (end goals)



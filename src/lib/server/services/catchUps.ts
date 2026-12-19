/**
 * Every module that registers a catch-up handler (lifeService.registerCatchUp),
 * imported once so the handlers are in place before any action runs. A new
 * system with a catch-up adds its import here. Rent lives in lifeService.
 */
import './lifeService';

import './careerService';

import './trainingService';

import './peopleService';

import './cityLifeService';

import './marketService';

import './businessService';

import './underworldService';

import './socialService';
import './datingService';

import './goalsService';
import './homeLifeService';


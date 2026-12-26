/**
 * Every module that registers a catch-up handler (lifeService.registerCatchUp),
 * imported once so the handlers are in place before any action runs. A new
 * system with a catch-up adds its import here. Rent lives in lifeService.
 */
import './lifeService';

import './careerService';

import './officeService';

import './trainingService';

import './deliveryService';

import './peopleService';

import './cityLifeService';

import './marketService';

import './businessService';

import './propertyService';

import './dropshipService';

import './underworldService';

import './fightService';

import './hackService';
import './undertowService';

import './socialService';
import './datingService';

import './memecoinService';

import './goalsService';
import './homeLifeService';

import './holidayService';

import './unknownNumberService';

import './arcadeService';

import './twistService';

import './dramaService';

// Last: Monday's payments come after the week's income, and the day's
// net worth after everything else
import './financeService';

// After everything that writes to the feed: the notices are written from it
import './mailService';

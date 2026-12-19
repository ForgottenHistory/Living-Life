import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { cityLifeService } from '$lib/server/services/cityLifeService';

// POST /api/games/[gameId]/vehicle/buy - Buy a vehicle at the dealer ({ vehicleId })
export const POST = gameAction('buy a vehicle', async ({ gameId, userId, body }) => {
	if (typeof body.vehicleId !== 'string') throw new GameActionError('vehicleId is required', 400);
	return cityLifeService.buyVehicle(gameId, userId, body.vehicleId);
});

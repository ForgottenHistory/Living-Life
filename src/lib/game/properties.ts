/**
 * Property you own and let out: a flat or a house bought at Keystone Realty
 * that pays rent every Monday. Prebuilt like the homes you live in (homes.ts),
 * but separate from them: these are investments, and you don't live there.
 * Hands-off by design: it earns less for its price than a business you run
 * (business.ts), but asks nothing of you and holds its value.
 *
 * Who rents them isn't modelled yet: they're always let. The `properties` row
 * per place you own is where a tenant would go. Shared by client and server.
 */
import { DAYS_PER_WEEK } from './clock';

export interface PropertyDef {
	/** Stored on `properties.propertyId`: renaming is free, changing an id strands saves. */
	id: string;
	name: string;
	price: number;
	/** What the tenant pays a week. */
	weeklyRent: number;
	/** Repairs, insurance and the agent's cut, a week. */
	weeklyUpkeep: number;
	/** The listing's line. */
	pitch: string;
}

/** Cheapest first. */
export const PROPERTIES: readonly PropertyDef[] = [
	{
		id: 'prop-bedsit',
		name: 'Laundrette Bedsit',
		price: 14000,
		weeklyRent: 210,
		weeklyUpkeep: 40,
		pitch: 'One room over a laundrette. Always warm, never quiet, and never empty for long.'
	},
	{
		id: 'prop-onebed',
		name: 'High Street One-Bed',
		price: 32000,
		weeklyRent: 450,
		weeklyUpkeep: 70,
		pitch: 'A tidy flat above the shops. Commuters fight over places like this.'
	},
	{
		id: 'prop-garden',
		name: 'Garden Flat',
		price: 60000,
		weeklyRent: 820,
		weeklyUpkeep: 120,
		pitch: 'Two bedrooms and a patch of lawn on a street where nobody ever seems to move away.'
	},
	{
		id: 'prop-warehouse',
		name: 'Warehouse Conversion',
		price: 110000,
		weeklyRent: 1450,
		weeklyUpkeep: 200,
		pitch: 'Brick, beams and a river view, for tenants who say "space" a lot and pay on time.'
	},
	{
		id: 'prop-terrace',
		name: 'Terraced House',
		price: 190000,
		weeklyRent: 2450,
		weeklyUpkeep: 350,
		pitch: 'Four bedrooms, a new roof and a good school round the corner. Families stay for years.'
	},
	{
		id: 'prop-block',
		name: 'Mansion Block',
		price: 420000,
		weeklyRent: 5200,
		weeklyUpkeep: 800,
		pitch: 'The whole building: six flats, one front door, and your name on the deeds.'
	}
];

/** Hours it takes to buy or sell a property (the paperwork). */
export const PROPERTY_DEAL_HOURS = 1;

/** What the agent keeps when you sell, as a share of the price. */
export const PROPERTY_SALE_FEE = 0.08;

const cents = (n: number) => Math.round(n * 100) / 100;

export function getProperty(id: string | null | undefined): PropertyDef | null {
	return PROPERTIES.find((p) => p.id === id) ?? null;
}

/** What selling it brings: the price, less the agent's fee. */
export function propertySaleValue(def: PropertyDef): number {
	return cents(def.price * (1 - PROPERTY_SALE_FEE));
}

/** What everything you own would sell for. */
export function propertiesValue(owned: readonly { propertyId: string }[]): number {
	return cents(
		owned.reduce((sum, row) => {
			const def = getProperty(row.propertyId);
			return sum + (def ? propertySaleValue(def) : 0);
		}, 0)
	);
}

export interface PropertyIncome {
	rent: number;
	upkeep: number;
	/** Rent less upkeep. */
	net: number;
}

/**
 * What a property brings in for the week starting `start` (a Monday), up to
 * the day `until`: only the days since you bought it count.
 */
export function propertyIncome(def: PropertyDef, boughtDay: number, start: number, until = start + DAYS_PER_WEEK): PropertyIncome {
	const days = Math.max(0, Math.min(until, start + DAYS_PER_WEEK) - Math.max(start, boughtDay));
	const rent = cents((def.weeklyRent * days) / DAYS_PER_WEEK);
	const upkeep = cents((def.weeklyUpkeep * days) / DAYS_PER_WEEK);
	return { rent, upkeep, net: cents(rent - upkeep) };
}

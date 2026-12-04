/**
 * "$1,000" for whole amounts, "$1,059.33" once cents are involved — pay is per
 * minute worked, so balances aren't always round.
 */
export function formatMoney(amount: number): string {
	const whole = Number.isInteger(amount);
	return `$${amount.toLocaleString('en-US', {
		minimumFractionDigits: whole ? 0 : 2,
		maximumFractionDigits: 2
	})}`;
}

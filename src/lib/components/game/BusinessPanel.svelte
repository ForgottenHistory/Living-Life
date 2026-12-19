<script lang="ts">
	import type { Game } from '$lib/server/db/schema';
	import type { BusinessView } from '$lib/server/services/businessService';
	import { getLocation, isOpenAt, openThrough } from '$lib/game/city';
	import { formatMoney } from '$lib/game/money';
	import { performanceTone } from '$lib/game/jobs';
	import { skillLabel, type SkillId } from '$lib/game/skills';
	import { REALTY_LOCATION_ID } from '$lib/game/homes';
	import {
		BUSINESSES,
		BUY_BUSINESS_HOURS,
		MANAGE_DURATIONS_HOURS,
		PRICE_LEVELS,
		UPGRADES,
		businessName,
		getBusiness,
		reputationWord,
		staffWord,
		upgradeCost,
		type BusinessDef
	} from '$lib/game/business';
	import ActionRow from './ActionRow.svelte';
	import { PRIMARY_BUTTON, SECONDARY_BUTTON, SECTION_HEADING } from './buttons';
	import { getCityActions } from './cityContext';
	import { NEED_TEXT } from './tones';

	/**
	 * Owning a business, in the city page's Do here: at Keystone Realty the
	 * listings (buy, or sell one you own); at a business you can buy, buying
	 * it; at one you own, running it: this week so far, managing a shift,
	 * prices, upgrades, staff and this week's applicants.
	 */
	let { game, business }: { game: Game; business: BusinessView } = $props();

	const city = getCityActions();

	let here = $derived(getLocation(game.locationId));
	let openNow = $derived(isOpenAt(here, game.hour));
	let atRealty = $derived(game.locationId === REALTY_LOCATION_ID);
	let hereDef = $derived(getBusiness(game.locationId));
	let mine = $derived(business.owned.find((b) => b.businessId === game.locationId) ?? null);

	function owned(id: string) {
		return business.owned.find((b) => b.businessId === id) ?? null;
	}

	function signed(n: number): string {
		return `${n >= 0 ? '+' : '−'}${formatMoney(Math.abs(n))}`;
	}

	function gainClass(n: number): string {
		return n > 0 ? 'text-[var(--success)]' : n < 0 ? 'text-[var(--error)]' : 'text-[var(--text-muted)]';
	}

	const hoursWord = (h: number) => `${h} ${h === 1 ? 'hour' : 'hours'}`;

	async function buy(def: BusinessDef) {
		if (!confirm(`Buy ${businessName(def.id)} for ${formatMoney(def.price)}?`)) return;
		const result = await city.passTime(`biz-buy:${def.id}`, 'Signing the papers…', here.name, `/api/games/${game.id}/business/buy`, {
			body: { businessId: def.id }
		});
		if (result) city.setNotice(city.passedOutNotice(result) ?? `${businessName(def.id)} is yours. Hire some staff to run it.`);
	}

	async function sell(def: BusinessDef, value: number) {
		if (!confirm(`Sell ${businessName(def.id)} for about ${formatMoney(value)}? Your staff will be let go.`)) return;
		const result = await city.passTime(`biz-sell:${def.id}`, 'Signing the papers…', here.name, `/api/games/${game.id}/business/sell`, {
			body: { businessId: def.id }
		});
		if (result) city.setNotice(city.passedOutNotice(result) ?? `You sold ${businessName(def.id)} for ${formatMoney(result.received)}.`);
	}

	async function manage(def: BusinessDef, hours: number) {
		const result = await city.passTime(`biz-manage:${hours}`, 'Running the place…', here.name, `/api/games/${game.id}/business/manage`, {
			body: { businessId: def.id, hours }
		});
		if (!result) return;
		const level = result.levelUp ? ` ${skillLabel(result.skill as SkillId)} went up to level ${result.levelUp}!` : '';
		city.setNotice(city.passedOutNotice(result) ?? `You ran ${businessName(def.id)} for ${hoursWord(hours)}; this week's takings will show it.${level}`);
	}

	async function setPrice(def: BusinessDef, level: string) {
		await city.act(`biz-price:${level}`, `/api/games/${game.id}/business/price`, { businessId: def.id, level });
	}

	async function upgrade(def: BusinessDef, upgradeId: string, label: string) {
		if (!confirm(`${label} for ${formatMoney(upgradeCost(def, upgradeId as never))}?`)) return;
		const result = await city.act(`biz-upgrade:${upgradeId}`, `/api/games/${game.id}/business/upgrade`, { businessId: def.id, upgradeId });
		if (result) city.setNotice(`${label} done at ${businessName(def.id)}.`);
	}

	async function hire(def: BusinessDef, characterId: number, name: string) {
		const result = await city.act(`biz-hire:${characterId}`, `/api/games/${game.id}/business/hire`, { businessId: def.id, characterId });
		if (result) city.setNotice(`${name} starts at ${businessName(def.id)}.`);
	}

	async function fire(staffId: number, name: string) {
		if (!confirm(`Let ${name} go?`)) return;
		await city.act(`biz-fire:${staffId}`, `/api/games/${game.id}/business/fire`, { staffId });
	}

	async function raise(staffId: number, give: boolean) {
		await city.act(`biz-raise:${staffId}`, `/api/games/${game.id}/business/raise`, { staffId, give });
	}
</script>

{#if atRealty}
	<h3 class={SECTION_HEADING}>Businesses for sale</h3>
	{#each BUSINESSES as def (def.id)}
		{@const yours = owned(def.id)}
		<ActionRow
			title="{businessName(def.id)}{yours ? ' · Yours' : ''}"
			detail={yours
				? `Worth about ${formatMoney(yours.saleValue)} to a buyer`
				: `${formatMoney(def.price)} · takes ${def.staffNeeded} staff · ${skillLabel(def.skill)} helps`}
			highlight={yours !== null}
		>
			{#if !openNow}
				<span class="text-xs text-[var(--text-muted)]">Closed</span>
			{:else if yours}
				<button onclick={() => sell(def, yours.saleValue)} disabled={city.busy() !== null} class={SECONDARY_BUTTON}>
					{city.busy() === `biz-sell:${def.id}` ? 'Selling…' : `Sell · ${hoursWord(BUY_BUSINESS_HOURS)}`}
				</button>
			{:else if game.money < def.price}
				<span class="text-xs text-[var(--text-muted)]">You can't afford it</span>
			{:else}
				<button onclick={() => buy(def)} disabled={city.busy() !== null} class={PRIMARY_BUTTON}>
					{city.busy() === `biz-buy:${def.id}` ? 'Buying…' : `Buy · ${hoursWord(BUY_BUSINESS_HOURS)}`}
				</button>
			{/if}
			{#snippet below()}
				{#if !yours}<p class="text-sm text-[var(--text-secondary)] mt-2">{def.pitch}</p>{/if}
			{/snippet}
		</ActionRow>
	{/each}
{:else if hereDef && !mine}
	<ActionRow title="Buy {here.name}" detail="{formatMoney(hereDef.price)} · the owner would sell · takes {hereDef.staffNeeded} staff">
		{#if !openNow}
			<span class="text-xs text-[var(--text-muted)]">Closed</span>
		{:else if game.money < hereDef.price}
			<span class="text-xs text-[var(--text-muted)]">You can't afford it</span>
		{:else}
			<button onclick={() => buy(hereDef)} disabled={city.busy() !== null} class={PRIMARY_BUTTON}>
				{city.busy() === `biz-buy:${hereDef.id}` ? 'Buying…' : `Buy · ${hoursWord(BUY_BUSINESS_HOURS)}`}
			</button>
		{/if}
		{#snippet below()}
			<p class="text-sm text-[var(--text-secondary)] mt-2">{hereDef.pitch}</p>
		{/snippet}
	</ActionRow>
{:else if hereDef && mine}
	{@const week = mine.projection}
	<h3 class={SECTION_HEADING}>Your business</h3>
	<ActionRow
		title="{here.name} · Yours"
		detail="This week, projected: takings {formatMoney(week.revenue)} · costs {formatMoney(week.goods + week.overheads + week.wages)}"
		highlight
	>
		<span class="text-sm font-semibold tabular-nums {gainClass(week.profit)}">{signed(week.profit)}</span>
		{#snippet below()}
			<p class="text-xs text-[var(--text-muted)] mt-2 tabular-nums">
				Reputation <span class={NEED_TEXT[performanceTone(mine.reputation)]}>{Math.round(mine.reputation)} · {reputationWord(mine.reputation)}</span>
				· staff {mine.staff.length}/{hereDef.staffNeeded}
				{#if week.factors.events > 1.005}· events +{Math.round((week.factors.events - 1) * 100)}%{/if}
				{#if Math.abs(week.factors.news - 1) > 0.005}· news {week.factors.news > 1 ? '+' : '−'}{Math.round(Math.abs(week.factors.news - 1) * 100)}%{/if}
				{#if week.factors.manage > 0}· your shifts +{Math.round(week.factors.manage * 100)}%{/if}
				{#if mine.owed > 0}· <span class="text-[var(--error)]">owes {formatMoney(mine.owed)}</span>{/if}
			</p>
			<p class="text-xs text-[var(--text-muted)] mt-1">Settled each Monday into your money; projected with things as they are now.</p>
		{/snippet}
	</ActionRow>

	<ActionRow title="Manage a shift" detail="Run the floor yourself: more takings this week, {skillLabel(hereDef.skill).toLowerCase()} experience">
		{#each MANAGE_DURATIONS_HOURS as hours (hours)}
			{@const fits = openThrough(here, game.hour, game.minute, hours * 60)}
			<button onclick={() => manage(hereDef, hours)} disabled={city.busy() !== null || !fits} title={fits ? '' : 'Closes before then'} class={SECONDARY_BUTTON}>
				{city.busy() === `biz-manage:${hours}` ? '…' : `${hours} h`}
			</button>
		{/each}
	</ActionRow>

	<ActionRow title="Prices" detail={PRICE_LEVELS.find((p) => p.id === mine.priceLevel)?.blurb}>
		{#each PRICE_LEVELS as level (level.id)}
			{#if level.id === mine.priceLevel}
				<span class="px-4 py-2 rounded-xl border border-[var(--accent-primary)] text-[var(--text-primary)] font-medium text-sm">{level.label}</span>
			{:else}
				<button onclick={() => setPrice(hereDef, level.id)} disabled={city.busy() !== null} class={SECONDARY_BUTTON}>{level.label}</button>
			{/if}
		{/each}
	</ActionRow>

	{#each UPGRADES as up (up.id)}
		{@const done = mine.upgrades.includes(up.id)}
		{@const cost = upgradeCost(hereDef, up.id)}
		<ActionRow title={up.label} detail={up.blurb} highlight={done}>
			{#if done}
				<span class="text-xs text-[var(--text-muted)]">Done</span>
			{:else if game.money < cost}
				<span class="text-xs text-[var(--text-muted)] tabular-nums">{formatMoney(cost)} · can't afford</span>
			{:else}
				<button onclick={() => upgrade(hereDef, up.id, up.label)} disabled={city.busy() !== null} class={PRIMARY_BUTTON}>
					{city.busy() === `biz-upgrade:${up.id}` ? 'Buying…' : formatMoney(cost)}
				</button>
			{/if}
		</ActionRow>
	{/each}

	<h3 class={SECTION_HEADING}>Staff</h3>
	{#if mine.staff.length === 0}
		<p class="text-sm text-[var(--text-muted)]">Nobody works here yet. Without staff it serves a fraction of the people it could.</p>
	{/if}
	{#each mine.staff as member (member.id)}
		<ActionRow
			title={member.name}
			detail="{formatMoney(member.wage)} a week · {staffWord(member.performance)} ({Math.round(member.performance)})"
		>
			{#if member.raiseAsked !== null}
				<button onclick={() => raise(member.id, true)} disabled={city.busy() !== null} class={PRIMARY_BUTTON}>Raise +{formatMoney(member.raiseAsked)}</button>
				<button onclick={() => raise(member.id, false)} disabled={city.busy() !== null} class={SECONDARY_BUTTON}>Say no</button>
			{:else}
				<button onclick={() => fire(member.id, member.name)} disabled={city.busy() !== null} class={SECONDARY_BUTTON}>Let go</button>
			{/if}
		</ActionRow>
	{/each}

	<h3 class={SECTION_HEADING}>Applicants this week</h3>
	{#if business.applicants.length === 0}
		<p class="text-sm text-[var(--text-muted)]">Nobody has answered the notice in the window. (Applicants come from your character library.)</p>
	{/if}
	{#each business.applicants as applicant (applicant.characterId)}
		<ActionRow title={applicant.name} detail="Asks {formatMoney(applicant.wage)} a week · seems {staffWord(applicant.performance)}">
			<button onclick={() => hire(hereDef, applicant.characterId, applicant.name)} disabled={city.busy() !== null} class={PRIMARY_BUTTON}>
				{city.busy() === `biz-hire:${applicant.characterId}` ? 'Hiring…' : 'Hire'}
			</button>
		</ActionRow>
	{/each}

	<ActionRow title="Sell {here.name}" detail="A buyer would pay about {formatMoney(mine.saleValue)}">
		{#if !openNow}
			<span class="text-xs text-[var(--text-muted)]">Closed</span>
		{:else}
			<button onclick={() => sell(hereDef, mine.saleValue)} disabled={city.busy() !== null} class={SECONDARY_BUTTON}>
				{city.busy() === `biz-sell:${hereDef.id}` ? 'Selling…' : `Sell · ${hoursWord(BUY_BUSINESS_HOURS)}`}
			</button>
		{/if}
	</ActionRow>
{/if}

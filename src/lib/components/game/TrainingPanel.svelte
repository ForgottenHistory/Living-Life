<script lang="ts">
	import type { Game } from '$lib/server/db/schema';
	import { getLocation, isOpenAt } from '$lib/game/city';
	import { durationLabel, weekdayLabel } from '$lib/game/clock';
	import { formatMoney } from '$lib/game/money';
	import { MEAL_MINUTES } from '$lib/game/meals';
	import { skillLabel, type SkillId } from '$lib/game/skills';
	import {
		GROCERY_BUNDLES,
		GROCERY_PRICE,
		GYM_DAY_FEE,
		GYM_LOCATION_ID,
		GYM_MEMBERSHIP_DAYS,
		GYM_MEMBERSHIP_PRICE,
		MARKET_LOCATION_ID,
		SELL_MIN_LEVEL,
		canCookHere,
		cookMinutes,
		creativityLevel,
		isGymMember,
		needsGymPass,
		pieceRange,
		trainingXp,
		trainingsHere,
		type Training
	} from '$lib/game/training';
	import {
		COLLEGE_LOCATION_ID,
		COURSES,
		isDuringSession,
		scheduleLabel,
		sessionsTotal,
		type Course
	} from '$lib/game/courses';
	import { miniGameForCourse, miniGameForTraining, type MiniGame } from '$lib/game/minigames';
	import ActionRow from './ActionRow.svelte';
	import { PRIMARY_BUTTON, SECONDARY_BUTTON, SECTION_HEADING } from './buttons';
	import { getCityActions } from './cityContext';

	/**
	 * Getting better at things, in the city page's Do here: whatever training
	 * there is where you are (the gym, the fight club, a run in the park, studying and
	 * practising at home, the home gym), cooking at home, groceries at the
	 * market, night classes at the college, and selling a finished piece
	 * (from anywhere).
	 */
	let {
		game,
		enrollments
	}: {
		game: Game;
		enrollments: { courseId: string; status: 'active' | 'completed'; sessionsAttended: number; sessionsTotal: number; endDay: number; lastAttendedDay: number | null }[];
	} = $props();

	const city = getCityActions();

	let here = $derived(getLocation(game.locationId));
	let openNow = $derived(isOpenAt(here, game.hour));
	let trainings = $derived(trainingsHere(game));
	let member = $derived(isGymMember(game, game.day));
	let creativity = $derived(creativityLevel(game.skills));

	/** "30 min", "1 h", "1 h 30" */
	function shortDuration(minutes: number): string {
		const h = Math.floor(minutes / 60);
		const m = minutes % 60;
		if (h === 0) return `${m} min`;
		return m === 0 ? `${h} h` : `${h} h ${m}`;
	}

	function daysLeft(g: Game): number {
		return Math.max(0, (g.gymMemberUntilDay ?? g.day) - g.day);
	}

	function levelUpNotice(result: { skill?: SkillId; levelUp?: number | null }): string | null {
		return result.levelUp && result.skill ? `${skillLabel(result.skill)} went up to level ${result.levelUp}!` : null;
	}

	/** The mini game's score before a session, or null (skipped, or none here). */
	async function miniGameFirst(offer: MiniGame | null): Promise<number | null> {
		if (!offer || !city.playMiniGame || city.busy() !== null) return null;
		return city.playMiniGame(offer, 'xp');
	}

	const miniGameNote = (score: number | null) => (score === null ? '' : `Mini game ${Math.round(score * 100)}%. `);

	async function train(training: Training, minutes: number) {
		if (city.busy() !== null) return;
		const score = await miniGameFirst(miniGameForTraining(training.id));
		const result = await city.passTime(`train:${training.id}:${minutes}`, `${training.label}…`, here.name, `/api/games/${game.id}/train`, {
			body: { trainingId: training.id, minutes, miniGame: score }
		});
		if (!result) return;
		const parts = [`${miniGameNote(score)}+${result.xp} ${skillLabel(result.skill).toLowerCase()} experience.`];
		if (result.fee > 0) parts.push(`Day pass ${formatMoney(result.fee)}.`);
		if (result.piecesFinished > 0) parts.push(result.piecesFinished === 1 ? 'You finished a piece worth selling.' : `You finished ${result.piecesFinished} pieces worth selling.`);
		const levelUp = levelUpNotice(result);
		if (levelUp) parts.push(levelUp);
		city.setNotice(city.passedOutNotice(result) ?? parts.join(' '));
	}

	async function buyMembership() {
		const result = await city.act('gym-membership', `/api/games/${game.id}/gym/membership`);
		if (result) city.setNotice(`You're a gym member for ${daysLeft(result.game)} days, today included.`);
	}

	async function buyGroceries(count: number) {
		const result = await city.passTime(`groceries:${count}`, 'Shopping…', here.name, `/api/games/${game.id}/groceries`, { body: { count } });
		if (result) city.setNotice(city.passedOutNotice(result) ?? `You bought ${count} ${count === 1 ? 'meal' : 'meals'} of groceries.`);
	}

	async function cook() {
		const result = await city.passTime('cook', 'Cooking…', here.name, `/api/games/${game.id}/cook`);
		if (!result) return;
		const levelUp = levelUpNotice(result);
		city.setNotice(city.passedOutNotice(result) ?? `You cooked and ate at home. +${result.xp} cooking experience.${levelUp ? ` ${levelUp}` : ''}`);
	}

	async function sell() {
		const result = await city.act('sell-piece', `/api/games/${game.id}/art/sell`);
		if (result) city.setNotice(`You sold a piece for ${formatMoney(result.price)}.`);
	}

	async function enroll(course: Course) {
		if (!confirm(`Enrol in ${course.name} for ${formatMoney(course.price)}? ${sessionsTotal(course)} sessions, ${scheduleLabel(course)}.`)) return;
		const result = await city.act(`enroll:${course.id}`, `/api/games/${game.id}/course/enroll`, { courseId: course.id });
		if (result) city.setNotice(`You're enrolled in ${course.name}.`);
	}

	async function attend(course: Course) {
		if (city.busy() !== null) return;
		const score = await miniGameFirst(miniGameForCourse(course.id));
		const result = await city.passTime(`attend:${course.id}`, `${course.name}…`, here.name, `/api/games/${game.id}/course/attend`, {
			body: { courseId: course.id, miniGame: score }
		});
		if (!result) return;
		const levelUp = levelUpNotice(result);
		city.setNotice(city.passedOutNotice(result) ?? `Class over. ${miniGameNote(score)}+${result.xp} ${skillLabel(result.skill).toLowerCase()} experience.${levelUp ? ` ${levelUp}` : ''}`);
	}
</script>

{#each trainings as training (training.id)}
	{@const fee = needsGymPass(training) && !member ? GYM_DAY_FEE : 0}
	<ActionRow
		title={training.label}
		detail="+{trainingXp(training, 60, game.homeId)} {skillLabel(training.skill).toLowerCase()} an hour{fee > 0 ? ` · ${formatMoney(fee)} day pass` : needsGymPass(training) ? ' · Member' : ''}"
	>
		{#if !openNow}
			<span class="text-xs text-[var(--text-muted)]">Closed</span>
		{:else if game.money < fee}
			<span class="text-xs text-[var(--text-muted)]">You can't afford a day pass</span>
		{:else}
			{#each training.durations as minutes (minutes)}
				<button onclick={() => train(training, minutes)} disabled={city.busy() !== null} class={SECONDARY_BUTTON} title="{training.verb} for {durationLabel(minutes)}">
					{city.busy() === `train:${training.id}:${minutes}` ? '…' : shortDuration(minutes)}
				</button>
			{/each}
		{/if}
		{#snippet below()}
			<p class="text-sm text-[var(--text-secondary)] mt-2">{training.blurb}</p>
		{/snippet}
	</ActionRow>
{/each}

{#if game.locationId === GYM_LOCATION_ID}
	<ActionRow
		title="Gym membership"
		detail={member
			? `Member · ${daysLeft(game)} ${daysLeft(game) === 1 ? 'day' : 'days'} left, today included`
			: `${formatMoney(GYM_MEMBERSHIP_PRICE)} for ${GYM_MEMBERSHIP_DAYS} days, no day passes`}
		highlight={member}
	>
		{#if game.money < GYM_MEMBERSHIP_PRICE}
			<span class="text-xs text-[var(--text-muted)]">Not enough money</span>
		{:else}
			<button onclick={buyMembership} disabled={city.busy() !== null} class={member ? SECONDARY_BUTTON : PRIMARY_BUTTON}>
				{city.busy() === 'gym-membership' ? 'Paying…' : `${member ? 'Extend' : 'Join'} · ${formatMoney(GYM_MEMBERSHIP_PRICE)}`}
			</button>
		{/if}
	</ActionRow>
{/if}

{#if game.locationId === MARKET_LOCATION_ID}
	<ActionRow title="Groceries" detail="{formatMoney(GROCERY_PRICE)} a meal · {game.groceries} at home">
		{#if !openNow}
			<span class="text-xs text-[var(--text-muted)]">Closed</span>
		{:else}
			{#each GROCERY_BUNDLES as count (count)}
				<button
					onclick={() => buyGroceries(count)}
					disabled={city.busy() !== null || game.money < GROCERY_PRICE * count}
					class={SECONDARY_BUTTON}
				>
					{city.busy() === `groceries:${count}` ? 'Buying…' : `${count} · ${formatMoney(GROCERY_PRICE * count)}`}
				</button>
			{/each}
		{/if}
		{#snippet below()}
			<p class="text-sm text-[var(--text-secondary)] mt-2">For cooking at home. Needs a kitchen.</p>
		{/snippet}
	</ActionRow>
{/if}

{#if canCookHere(game)}
	<ActionRow
		title="Cook a meal"
		detail="{durationLabel(cookMinutes(game.skills))} cooking, {durationLabel(MEAL_MINUTES)} eating · {game.groceries} {game.groceries === 1 ? 'meal' : 'meals'} of groceries"
	>
		{#if game.groceries < 1}
			<span class="text-xs text-[var(--text-muted)]">No groceries: try the supermarket</span>
		{:else}
			<button onclick={cook} disabled={city.busy() !== null} class={PRIMARY_BUTTON}>
				{city.busy() === 'cook' ? 'Cooking…' : 'Cook'}
			</button>
		{/if}
	</ActionRow>
{/if}

{#if game.artPieces > 0}
	{@const range = pieceRange(creativity)}
	<ActionRow
		title="Sell your work"
		detail="{game.artPieces} finished {game.artPieces === 1 ? 'piece' : 'pieces'} · about {formatMoney(range.min)}–{formatMoney(range.max)} each"
	>
		{#if creativity < SELL_MIN_LEVEL}
			<span class="text-xs text-[var(--text-muted)]">Needs creativity level {SELL_MIN_LEVEL}</span>
		{:else}
			<button onclick={sell} disabled={city.busy() !== null} class={PRIMARY_BUTTON}>
				{city.busy() === 'sell-piece' ? 'Selling…' : 'Sell one'}
			</button>
		{/if}
	</ActionRow>
{/if}

{#if game.locationId === COLLEGE_LOCATION_ID}
	<h3 class={SECTION_HEADING}>Night classes</h3>
	{#each COURSES as course (course.id)}
		{@const enrollment = enrollments.find((e) => e.courseId === course.id)}
		{@const active = enrollment?.status === 'active'}
		{@const inSession = isDuringSession(course, game.day, game.hour)}
		<ActionRow
			title="{course.name} · {skillLabel(course.skill)}"
			detail={active
				? `${scheduleLabel(course)} · ${enrollment.sessionsAttended} of ${enrollment.sessionsTotal} attended · ends ${weekdayLabel(enrollment.endDay)}, day ${enrollment.endDay}`
				: enrollment
					? `Finished · ${enrollment.sessionsAttended} of ${enrollment.sessionsTotal} attended`
					: `${scheduleLabel(course)} · ${course.weeks} weeks · ${formatMoney(course.price)}`}
			highlight={active}
		>
			{#if active}
				{#if enrollment.lastAttendedDay === game.day}
					<span class="text-xs text-[var(--text-muted)]">Attended today</span>
				{:else if !inSession || game.day > enrollment.endDay}
					<span class="text-xs text-[var(--text-muted)]">No session right now</span>
				{:else}
					<button onclick={() => attend(course)} disabled={city.busy() !== null} class={PRIMARY_BUTTON}>
						{city.busy() === `attend:${course.id}` ? 'In class…' : 'Attend'}
					</button>
				{/if}
			{:else if enrollment}
				<span class="text-xs text-[var(--text-muted)]">Done</span>
			{:else if !openNow}
				<span class="text-xs text-[var(--text-muted)]">Closed</span>
			{:else if game.money < course.price}
				<span class="text-xs text-[var(--text-muted)]">You can't afford it</span>
			{:else}
				<button onclick={() => enroll(course)} disabled={city.busy() !== null} class={PRIMARY_BUTTON}>
					{city.busy() === `enroll:${course.id}` ? 'Enrolling…' : `Enrol · ${formatMoney(course.price)}`}
				</button>
			{/if}
			{#snippet below()}
				<p class="text-sm text-[var(--text-secondary)] mt-2">{course.blurb}</p>
			{/snippet}
		</ActionRow>
	{/each}
{/if}

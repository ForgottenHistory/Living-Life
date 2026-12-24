<script lang="ts">
	import type { Game } from '$lib/server/db/schema';
	import { getLocation } from '$lib/game/city';
	import { durationLabel } from '$lib/game/clock';
	import { absMinutes } from '$lib/game/jobs';
	import type { MailJobView } from '$lib/game/mail';
	import { formatMoney } from '$lib/game/money';
	import { STARVING_AT } from '$lib/game/needs';
	import ActionRow from './ActionRow.svelte';
	import { PRIMARY_BUTTON, SECTION_HEADING } from './buttons';
	import { getCityActions } from './cityContext';

	/**
	 * Work you agreed to by email in the city page's Do here, when you're at
	 * the place and it's time. Work for your own computer is done from the
	 * mail itself.
	 */
	let { game, jobs }: { game: Game; jobs: MailJobView[] } = $props();

	const city = getCityActions();

	let now = $derived(absMinutes(game.day, game.hour, game.minute));
	let here = $derived(jobs.filter((j) => j.locationId === game.locationId && j.startAt !== null && now >= j.startAt && now <= j.endAt));

	async function work(job: MailJobView) {
		const result = await city.passTime(`mail:${job.id}`, job.label, getLocation(game.locationId).name, `/api/games/${game.id}/mail/work`, {
			body: { mailId: job.id }
		});
		if (result) city.setNotice([result.notice, city.passedOutNotice(result)].filter(Boolean).join(' '));
	}
</script>

{#if here.length > 0}
	<h3 class={SECTION_HEADING}>From your email</h3>
	{#each here as job (job.id)}
		<ActionRow title={job.title} detail="{job.from} · {durationLabel(job.minutes)} · {formatMoney(job.pay)}" highlight>
			{#if game.hunger >= STARVING_AT}
				<span class="text-xs text-[var(--text-muted)]">Too hungry to work</span>
			{:else}
				<button onclick={() => work(job)} disabled={city.busy() !== null} class={PRIMARY_BUTTON}>
					{city.busy() === `mail:${job.id}` ? 'Working…' : `Start · ${durationLabel(job.minutes)}`}
				</button>
			{/if}
		</ActionRow>
	{/each}
{/if}

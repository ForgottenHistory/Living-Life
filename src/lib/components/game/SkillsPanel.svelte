<script lang="ts">
	import { weekdayLabel } from '$lib/game/clock';
	import { MAX_SKILL_LEVEL, SKILLS, levelFor, levelProgress, parseSkills, xpForLevel } from '$lib/game/skills';
	import { getCourse, isSessionDay, scheduleLabel } from '$lib/game/courses';

	/**
	 * Skills, in the city page's right column: each skill's level and a bar to
	 * the next, and the night classes you're enrolled in.
	 */
	let {
		skills,
		day,
		hour,
		enrollments
	}: {
		/** games.skills (JSON) */
		skills: string;
		day: number;
		hour: number;
		enrollments: { courseId: string; status: 'active' | 'completed'; sessionsAttended: number; sessionsTotal: number; endDay: number }[];
	} = $props();

	let xp = $derived(parseSkills(skills));
	let classes = $derived(
		enrollments
			.filter((e) => e.status === 'active')
			.map((e) => ({ enrollment: e, course: getCourse(e.courseId) }))
			.filter((c) => c.course !== null)
	);

	/** The next session's day from today (today if it hasn't ended), or null past the course's last. */
	function nextSession(courseId: string, endDay: number): string | null {
		const course = getCourse(courseId);
		if (!course) return null;
		for (let d = day; d <= endDay; d++) {
			if (!isSessionDay(course, d)) continue;
			if (d === day && hour >= course.session.end) continue;
			return d === day ? 'today' : d === day + 1 ? 'tomorrow' : weekdayLabel(d);
		}
		return null;
	}
</script>

<section>
	<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-4">Skills</h2>
	<div class="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] px-4 py-3 space-y-3">
		{#each SKILLS as skill (skill.id)}
			{@const points = xp[skill.id] ?? 0}
			{@const level = levelFor(points)}
			{@const percent = Math.round(levelProgress(points) * 100)}
			<div title={skill.blurb}>
				<div class="flex items-baseline justify-between gap-3">
					<p class="text-sm text-[var(--text-primary)]">{skill.label}</p>
					<p class="text-xs text-[var(--text-muted)] tabular-nums">
						Level {level}{level < MAX_SKILL_LEVEL ? ` · ${Math.floor(points)}/${xpForLevel(level + 1)}` : ' · Max'}
					</p>
				</div>
				<div
					class="mt-1.5 h-1 rounded-full bg-[var(--bg-tertiary)] overflow-hidden"
					role="meter"
					aria-label="{skill.label} progress to the next level"
					aria-valuemin={0}
					aria-valuemax={100}
					aria-valuenow={percent}
				>
					<div class="h-full rounded-full bg-[var(--accent-primary)]" style="width: {percent}%"></div>
				</div>
			</div>
		{/each}
	</div>

	{#if classes.length > 0}
		<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mt-7 mb-4">Classes</h2>
		<div class="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] overflow-hidden">
			{#each classes as { enrollment, course } (enrollment.courseId)}
				{@const next = nextSession(enrollment.courseId, enrollment.endDay)}
				<div class="px-4 py-2.5 border-b border-[var(--border-primary)] last:border-b-0">
					<p class="text-sm text-[var(--text-primary)] truncate">{course?.name}</p>
					<p class="text-xs text-[var(--text-muted)] mt-0.5 tabular-nums">
						{scheduleLabel(course!)} · {enrollment.sessionsAttended} of {enrollment.sessionsTotal} attended{next ? ` · next ${next}` : ''}
					</p>
				</div>
			{/each}
		</div>
	{/if}
</section>

<script lang="ts">
	/** Which street furniture are you? Four questions, and it's never been wrong. */
	const RESULTS = {
		bench: { emoji: '🪑', name: 'A bench', text: 'People come to you when they need a minute. You never ask why. You have heard some things. Sit down yourself once in a while.' },
		lamp: { emoji: '💡', name: 'A street lamp', text: "You do your best work when everyone else has gone home. You flicker when you're tired and hope nobody sees. They see. They like you." },
		bollard: { emoji: '🚧', name: 'A bollard', text: "You don't move. Cars have tried. You think of yourself as easygoing, and that's the only thing you're wrong about." },
		fountain: { emoji: '⛲', name: 'A drinking fountain', text: 'You give and give. Now and then somebody gets it all up the nose. You feel bad about that for days.' }
	} as const;
	type Result = keyof typeof RESULTS;

	const QUESTIONS: { ask: string; answers: { text: string; is: Result }[] }[] = [
		{
			ask: 'A stranger is crying on the tram. You…',
			answers: [
				{ text: 'sit nearby. Not next to. Nearby.', is: 'bench' },
				{ text: 'give them a tissue, a mint and your number', is: 'fountain' },
				{ text: 'look out of the window so hard that you miss your stop', is: 'lamp' },
				{ text: "make sure nobody bothers them, using your face", is: 'bollard' }
			]
		},
		{
			ask: 'It is three in the morning. Where are you?',
			answers: [
				{ text: "Awake. That's just when it is", is: 'lamp' },
				{ text: 'Asleep, since ten, like a person', is: 'bollard' },
				{ text: 'On the phone to someone who needed to talk', is: 'bench' },
				{ text: 'Making food for people who said they were leaving', is: 'fountain' }
			]
		},
		{
			ask: 'Somebody parks in your space.',
			answers: [
				{ text: "It's fine. It's FINE.", is: 'fountain' },
				{ text: 'You stand in front of the car until they come back', is: 'bollard' },
				{ text: "You don't have a car, but you enjoy watching this", is: 'bench' },
				{ text: 'You write a note, a very good one, and never leave it', is: 'lamp' }
			]
		},
		{
			ask: 'What do people say behind your back?',
			answers: [
				{ text: '"Stubborn."', is: 'bollard' },
				{ text: '"I told them everything, I don\'t know why."', is: 'bench' },
				{ text: '"Is something wrong? They\'d never say."', is: 'lamp' },
				{ text: '"Too nice. It worries me."', is: 'fountain' }
			]
		}
	];

	let answers = $state<Result[]>([]);
	let result = $derived.by(() => {
		if (answers.length < QUESTIONS.length) return null;
		const count = (r: Result) => answers.filter((a) => a === r).length;
		// A tie goes to the one you said last
		return RESULTS[[...answers].reverse().reduce((best, r) => (count(r) > count(best) ? r : best))];
	});
</script>

{#if result}
	<div class="web-panel text-center space-y-3" role="status">
		<p class="web-dim">You are…</p>
		<p class="web-big">{result.emoji}</p>
		<p class="text-2xl font-bold">{result.name}</p>
		<p class="max-w-md mx-auto">{result.text}</p>
		<button type="button" class="web-btn web-btn-alt" onclick={() => (answers = [])}>I don't agree. Again</button>
	</div>
{:else}
	{@const question = QUESTIONS[answers.length]}
	<div class="web-panel space-y-4">
		<p class="web-dim text-sm">Question {answers.length + 1} of {QUESTIONS.length}</p>
		<p class="text-xl font-bold">{question.ask}</p>
		<div class="flex flex-col gap-2">
			{#each question.answers as a (a.text)}
				<button type="button" class="web-btn web-btn-alt !justify-start text-left" onclick={() => (answers = [...answers, a.is])}>{a.text}</button>
			{/each}
		</div>
	</div>
{/if}

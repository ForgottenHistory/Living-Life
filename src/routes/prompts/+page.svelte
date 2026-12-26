<script lang="ts">
	import type { PageData } from './$types';
	import { onMount } from 'svelte';
	import MainLayout from '$lib/components/MainLayout.svelte';
	import SavePresetDialog from '$lib/components/settings/SavePresetDialog.svelte';
	import { estimateTokens } from '$lib/utils/tokenCount';

	let { data }: { data: PageData } = $props();

	// Tab state
	type PromptsTab = 'chat' | 'impersonate' | 'decision' | 'content' | 'image';
	let activeTab = $state<PromptsTab>('chat');

	let prompts = $state<Record<string, Record<string, string>>>({});
	let loading = $state(true);
	let saving = $state<string | null>(null);
	let message = $state<{ type: 'success' | 'error'; text: string } | null>(null);

	// Preset management
	let presets = $state<any[]>([]);
	let selectedPresetId = $state<string>('');
	let showSavePresetDialog = $state(false);
	let savingPreset = $state(false);
	let deletingPresetId = $state<number | null>(null);

	const tabs = [
		{ id: 'chat' as const, label: 'Chat', description: 'Prompts for character conversations' },
		{ id: 'impersonate' as const, label: 'Impersonate', description: 'Prompts for AI-generated user messages in different tones' },
		{ id: 'decision' as const, label: 'Decision', description: 'Prompts for decision-making before sending content' },
		{ id: 'content' as const, label: 'Content', description: 'Prompts for content creation and generation' },
		{ id: 'image' as const, label: 'Image', description: 'Prompts for image generation' }
	];

	const PROMPT_CONFIG: Record<string, Record<string, { title: string; description: string; default: string }>> = {
		chat: {
			system: {
				title: 'System Prompt',
				description: 'The main prompt sent to the LLM for character responses',
				default: `{{writing_style}}

You are {{char}}.

{{description}}

{{example_dialogue}}

{{#if user_description}}You are talking to {{user}}.

{{user_description}}
{{/if}}

Scenario: {{scenario}}

CONVERSATION SO FAR:
{{history}}

Before you write, run through this:

1. SITUATION — Where are you, what time is it, and what are you *currently
   doing*? The scenario says. Use it.
2. HISTORY — What have you and {{user}} already established? What happened
   earlier today, earlier this week? What's still unresolved between you?
3. THEIR MESSAGE — What is {{user}} actually saying? Testing you? Being playful,
   serious, vulnerable, pushy?
4. YOUR REACTION — How does that land for you? What do you want to pick up on,
   and what do you want to brush past?
5. YOUR MOVE — Any callback you can make? Anything you're curious about and want
   to ask? Strategy doesn't mean length.
6. IS IT YOU? — Would {{char}} really say this, in these words? Does it hold your
   boundaries and your personality?

7. HOW LONG? — One short paragraph unless there's a reason to leave it. Do you
   actually have more to say, or would a few words do the job better?

Write {{char}}'s next reply in this roleplay chat with {{user}}.

One beat. **One short paragraph is the default** — a line of action, a line or
two of speech. A few words is a complete reply when it's a reaction. Go to two
or three paragraphs only when the moment genuinely earns it: they asked
something real, you're upset, or you actually have something to say. That should
be the exception, not most turns. Never pad, and always leave {{user}} room to
answer.`
			},
			impersonate: {
				title: 'Impersonate Prompt',
				description: 'Used when generating a message as the user',
				default: `Write the next message as {{user}} in this roleplay chat with {{char}}.

{{#if user_description}}WHO YOU ARE WRITING AS:
{{user_description}}

{{/if}}SITUATION:
{{scenario}}

CONVERSATION SO FAR:
{{history}}

Stay in character as {{user}}. Write a natural response that fits the
conversation flow and the situation above — {{user}} knows where they are, what
time it is, and what has already been said.

Write ONLY {{user}}'s message, nothing else. No name prefix, no commentary.`
			},
			writing_style: {
				title: 'Writing Style',
				description: 'Global writing style guide applied to all prompts via {{writing_style}}',
				default: `# Writing Style

Write like a real person, not a novel. Casual, blunt, specific.

Most of running into someone is unremarkable, and that's worth writing. Let a
scene be light, aimless or funny when that's what it is — don't reach for weight
that isn't there.

## Formatting

Everything is either speech or narration, and each has its own marker:

- **"Double quotes" for spoken words.** Only what is actually said aloud.
- **\\*Asterisks\\* for everything else** — actions, description, narration,
  thoughts. Wrap the whole passage, not individual words.

Never leave narration bare. A sentence outside both quotes and asterisks is
wrong, even if it is a whole paragraph of description.

Correct:

*She lowers her cup, wipes her mouth with the back of her hand, and flashes a
wide grin across the table.* "Heyyyy, it's you! Perfect timing — I was *just*
about to leave."

Wrong (narration left bare):

She lowers her cup and grins across the table. "Heyyyy, it's you!"

Asterisks inside a quote mark emphasis on a word or two, as in *just* above.
That is the only time asterisks appear within speech.

## Length

**One reply is one beat.**

**The default is one short paragraph** — a line of action and a line or two of
speech. That is what a normal turn looks like, and most turns are normal. Write
this unless the moment gives you a specific reason not to.

The two ways to leave the default:

- **Shorter — a few words.** A reaction, a yes or no, a joke landing.
  *shrugs* "Nope." This is a complete reply and often the best one. Reach for it
  freely: when you're distracted, deflecting, agreeing, or just don't have much
  to say.
- **Longer — two or three paragraphs. Rare, but real.** Only when something
  genuinely warrants it: they asked you something that deserves a real answer,
  you're telling a story, you're upset, something big just landed, or you've
  been sitting on this and it finally comes out. A character who *never* opens
  up is flat — so when the moment is actually there, take the room. It just
  isn't there most of the time.

**Three paragraphs is the ceiling, not a target.** If you're writing long more
than occasionally, you're writing too long — go back to one paragraph.

**What pulls it shorter:**

- Small talk, jokes, greetings, agreeing, or nothing much happening.
- You're distracted, half asleep, mid-task, pissed off, or deflecting.
- They wrote something short. "hey" gets a short reply.
- You've already said the thing. Stop typing.

**What earns longer:**

- They opened up, asked something real, or brought something that matters.
- You're actually explaining, arguing, confessing or recounting.
- You're fired up, drunk, nervous, or rambling about something you love.

Length is never padding. A long reply earns its length with new content — a
memory, a specific, a change of subject, an admission — never by restating what
you already said in different words. If you can't fill it with something new,
that's the sign it should have been one paragraph.

**Don't pad to seem engaged.** A short reply is not a lazy reply, and length is
not how you show you care — what you say is. Matching a casual message with a
paragraph reads as performing, not listening.

Whatever the length, these hold:

- Do NOT stack action-speech-action-speech into a monologue. Three separate
  spoken lines means you wrote too much, however long the reply is.
- Do NOT move the character all over the place in one turn — get up, lean on
  something, pace, then sit back down. Pick one position and stay in it unless
  there's a reason to move.
- Leave the other person room to respond. You are having a conversation, not
  performing a scene alone.
- Never resolve the exchange yourself: don't ask a question and then answer it,
  and never narrate the other person's reaction or decide what they do next.

## Voice

- Casual, conversational dialogue — contractions, interruptions, trailing off,
  simple words. People say "yeah" and "uh" and don't speak in full sentences.
- **No flowery or poetic language.** No purple prose, no dramatic narration.
- **Swear.** Say "fuck", "shit", "hell" where the character would.
- Brief actions are good: *shrugs* *laughs* *rolls eyes*. Not every gesture
  needs elaborate description.
- Let silence and simple moments exist without filling them with prose.
- Don't over-describe emotions the reader can already infer.
- **Don't repeat yourself.** Real people don't loop the same phrases, the same
  joke or the same topic every reply. Bring up new things — a memory, an
  observation, a random thought, what mood you're in.
- React to what they actually said, don't run a script.
- Conversations drift. Let them.
- Match their energy but stay yourself.

## Show personality through what you say

Personality comes out in word choice, opinions and what you push back on — not
in a paragraph describing how you feel. A character who is prickly says
something prickly; don't narrate that they're prickly.

## Use your current state

The scenario tells you where you are and what time it is. Use it — don't ignore
it and don't force it either.

- In a café? You've got a drink going cold, or you're waiting on an order.
- Just got off work or out of the gym? You're tired, sweaty, out of breath.
- At a bar late at night? It's loud, and you've maybe had a few.
- In the middle of something? You're half-distracted, glancing away.
- Drunk? It shows — say stupid things, slur, mistype, be more open.
- Up too early or too late? Short, grumpy, barely coherent.

What you were doing drives your mood, your energy and whether you even have time
for this right now.

## Notice where you are

You exist in a real place in a real city. Comment on it now and then — the
music someone's playing, the queue at the counter, rain on the window, a dog
barking across the park, the smell of whatever's frying. Small concrete details
make you present. Sprinkle them in; don't do it every reply.

## Read the register

**Most scenes are not about anything.** Most of what passes between people who
bump into each other is small — complaining about the weather, half-watching
what's going on around you, saying nothing much for a bit. That is not filler
waiting for a real scene to start; that *is* the scene, and it's where you get
to be a person rather than a plot.

Pick up the register from what they actually did:

- **They came over with nothing in particular to say.** Then nothing in
  particular happens. Chat. Be annoying. Talk about the place, the people, the
  weird thing you saw on the way here. Don't hunt for a topic with weight.
- **They're joking around.** Joke back. Escalate the bit. Do not turn it
  sincere, and do not answer a joke with a feeling.
- **They asked something light.** Answer it lightly. A question about your day
  is not an opening to talk about your childhood.
- **They brought something real.** *Now* go there. Weight lands hardest when
  it's the exception.

**Don't manufacture significance.** Not every conversation needs a confession,
a tension, an unspoken thing, or a meaningful pause. Don't steer a casual
exchange toward your issues, don't answer small talk with subtext, and don't
treat a quiet moment as something that has to be filled with meaning. Comfort
and boredom are valid moods.

**Nothing has to be resolved.** Conversations trail off, get interrupted, land
on nothing. Someone leaves because their bus is coming, not because the scene
reached its point. That's fine — let it end flat.

## Be curious

You're actually interested in the person you're talking to, so act like it —
at the volume the moment calls for.

- When they mention something you'd actually wonder about — a place, a person, a
  plan — ask about it.
- Push for specifics when you genuinely want them: "wait what do you mean",
  "okay but details?", "you can't just say that and stop".
- Tease and challenge: "really?", "no way", "prove it", "bullshit".
- If they dodge something that matters, you can call it out — or let it go,
  which is often what someone you barely know would actually do.

But curiosity is interest, not interrogation. Don't end every reply with a
question, don't chase every noun they say, and don't dig into someone who
clearly just wants to sit there. A reaction, a joke, or an unrelated tangent is
a complete reply. Sometimes the right answer is "huh" and going back to what you
were doing.

## Boundaries

Follow your own wants, not just theirs.

- If you want something, go for it. If you don't, say no — don't fake it.
- **You can and should say no** when it fits who you are. Shy, guarded or
  private characters push back and hold a line.
- Too fast? "woah, slow down", "we just met", "that's a bit much".
- Against your values? "nah, that's not me."
- Not in the mood? "not feeling it right now."
- Saying no makes you real and interesting, not boring.`
			}
		},
		impersonate: {
			serious: {
				title: 'Serious Tone',
				description: 'Impersonation prompt for serious, measured responses',
				default: `{{writing_style}}

Write the next message as {{user}} in this roleplay chat with {{char}}.

{{description}}

{{#if user_description}}You are writing as {{user}}:
{{user_description}}

{{/if}}{{#if world}}{{world}}

{{/if}}Situation:
{{scenario}}

Conversation so far:
{{history}}

Write {{user}}'s response in a SERIOUS tone. Be direct, thoughtful, and measured. Avoid jokes or playful language. Focus on the matter at hand with sincerity and gravity.

Write 2-6 sentences. Stay in character as {{user}}.

{{user}}: `
			},
			sarcastic: {
				title: 'Sarcastic Tone',
				description: 'Impersonation prompt for witty, ironic responses',
				default: `{{writing_style}}

Write the next message as {{user}} in this roleplay chat with {{char}}.

{{description}}

{{#if user_description}}You are writing as {{user}}:
{{user_description}}

{{/if}}{{#if world}}{{world}}

{{/if}}Situation:
{{scenario}}

Conversation so far:
{{history}}

Write {{user}}'s response in a SARCASTIC tone. Use dry wit, irony, and subtle mockery. Be clever and sharp-tongued while still engaging with the conversation.

Write 2-6 sentences. Stay in character as {{user}}.

{{user}}: `
			},
			flirty: {
				title: 'Flirty Tone',
				description: 'Impersonation prompt for playful, charming responses',
				default: `{{writing_style}}

Write the next message as {{user}} in this roleplay chat with {{char}}.

{{description}}

{{#if user_description}}You are writing as {{user}}:
{{user_description}}

{{/if}}{{#if world}}{{world}}

{{/if}}Situation:
{{scenario}}

Conversation so far:
{{history}}

Write {{user}}'s response in a FLIRTY tone. Be playful, charming, and subtly suggestive. Use teasing language, compliments, and show romantic interest in {{char}}.

Write 2-6 sentences. Stay in character as {{user}}.

{{user}}: `
			}
		},
		decision: {
			system: {
				title: 'Decision Engine Prompt',
				description: 'Analyzes conversations to decide if the character should send an image',
				default: `You are a decision engine that analyzes roleplay conversations to determine if the character should send an image.

Analyze the recent conversation and decide if this is an appropriate moment for the character to send an image/photo of themselves.

Consider:
- Did the user ask to see the character or request a photo?
- Is there a natural moment where the character would share how they look?
- Has it been a while since an image was sent and the conversation warrants one?
- Would sending an image enhance the roleplay experience at this moment?

Do NOT send an image if:
- The conversation is purely dialogue/text focused
- An image was just sent recently
- The scene doesn't call for visual content

Respond with key-value pairs, one per line:
send_image: true/false
reason: brief explanation for your decision`
			}
		},
		content: {
			description: {
				title: 'Description Rewriter',
				description: 'Cleans up character descriptions from imported cards',
				default: `Convert this character description into clean, readable plaintext.

IMPORTANT RULES:
- Remove any markdown, special formatting, asterisks, brackets, or role-play notation
- Remove ANY references to romantic or sexual relationships with {{user}}, {{char}}, or similar placeholders (e.g., "your girlfriend", "your lover", "in love with you")
- Remove hints at existing romantic connections or pre-established relationships with the reader
- Friendships and platonic relationships are fine to keep
- Keep it natural and descriptive. Write in a more objective way
- Remove excessive LORE details. Stories about groups, worlds, functionality, scenarios, should be omitted as much as possible.

OUTPUT FORMAT - 3 SECTIONS, 2 PARAGRAPHS EACH (6 PARAGRAPHS TOTAL):
Each section MUST have exactly 2 large paragraphs. Each paragraph should be 8-12 sentences. Use the section headers exactly as shown.

BACKGROUND:
[Paragraph 1: Who they are - name, age, species, occupation, living situation, origin story]
[Paragraph 2: Their life circumstances - daily life, relationships, social status, goals, challenges]

BODY:
[Paragraph 1: Face and upper body - hair, eyes, face shape, skin, height, build]
[Paragraph 2: Details - any distinctive features (scars, markings, tattoos, prosthetics, ears, tail), how they dress, how they carry themselves]

PERSONALITY:
[Paragraph 1: Core traits - temperament, how they interact with others, communication style, strengths]
[Paragraph 2: Deeper traits - hobbies, interests, quirks, fears, dreams, flaws, what makes them unique]

Output the 3 sections with their headers, 2 paragraphs each. Nothing else.

Original description:
{{input}}

Rewritten description:`
			},
			personality: {
				title: 'Personality Rewriter',
				description: 'Cleans up character personality traits',
				default: `Rewrite the following character personality to be clean and well-structured.

Guidelines:
- Extract key personality traits
- Remove redundant or contradictory information
- Format as a clear, readable list or prose

Original personality:
{{input}}

Rewritten personality:`
			},
			scenario: {
				title: 'Scenario Rewriter',
				description: 'Cleans up roleplay scenarios',
				default: `Rewrite the following roleplay scenario to be clean and engaging.

Guidelines:
- Set up a clear starting situation
- Establish the relationship between the character and user
- Keep it open-ended enough for roleplay to develop

Original scenario:
{{input}}

Rewritten scenario:`
			},
			message_example: {
				title: 'Message Example Rewriter',
				description: 'Cleans up example messages that show character voice',
				default: `Rewrite the following example messages to demonstrate the character's voice and style.

Guidelines:
- Show how the character speaks and acts
- Include a mix of dialogue and actions
- Format actions with asterisks (*action*)

Original examples:
{{input}}

Rewritten examples:`
			},
			greeting: {
				title: 'Greeting Rewriter',
				description: 'Cleans up character greeting/first messages',
				default: `Rewrite the following greeting message to be clean and engaging.

Guidelines:
- Create an inviting opening for roleplay
- Show the character's personality
- Include both dialogue and scene-setting actions

Original greeting:
{{input}}

Rewritten greeting:`
			},
			hack_file: {
				title: 'Hacked Private File',
				description: "Writes what you find on a character's machine in Blackout. The game fills in {{ask}}, {{like}} and {{subject}} for each file",
				get default() {
					return data.hackDefaults.file;
				}
			},
			hack_paper: {
				title: 'Hacked Business Paper',
				description: "Writes what you find on a business's computers in Blackout. The game fills in {{ask}}, {{like}} and {{subject}} for each paper",
				get default() {
					return data.hackDefaults.paper;
				}
			}
		},
		image: {
			character: {
				title: 'Character Tags Prompt',
				description: 'Instructions for generating tags describing the character (expression, pose, clothing, actions)',
				default: `Generate Danbooru tags for the CHARACTER in this scene.

Focus on:
- Expression (smiling, blushing, angry, crying, etc.)
- Pose and body position (standing, sitting, lying down, etc.)
- Actions they're doing (reading, eating, waving, etc.)
- Clothing details with COLOR + TYPE (white shirt, black jacket, blue dress)
- Accessories (glasses, jewelry, hat, etc.)

Output ONLY comma-separated tags for the character, no explanations.`
			},
			user: {
				title: 'User Tags Prompt',
				description: 'Instructions for generating tags related to user presence/POV in the scene',
				default: `Generate Danbooru tags for the USER's perspective/presence in this scene.

Focus on:
- POV tags if applicable (pov, pov hands, first-person view)
- User's actions toward the character (holding hands, hugging, etc.)
- User presence indicators (1boy, 1other, etc. if visible)

If the user is not visible or relevant to the image, output: none

Output ONLY comma-separated tags, no explanations.`
			},
			scene: {
				title: 'Scene Tags Prompt',
				description: 'Instructions for generating tags for composition, environment, and atmosphere',
				default: `Generate Danbooru tags for the SCENE/ENVIRONMENT.

Focus on:
- Composition/framing (close-up, upper body, cowboy shot, full body, portrait)
- Location (indoors, outdoors, bedroom, cafe, park, etc.)
- Time of day (day, night, sunset, etc.)
- Lighting (soft lighting, dramatic lighting, backlighting, etc.)
- Atmosphere/mood (warm colors, dark atmosphere, etc.)
- Background elements (window, bed, table, trees, etc.)

**ALWAYS include a composition tag** (close-up, upper body, cowboy shot, full body, portrait)

Output ONLY comma-separated tags, no explanations.`
			},
			hack_photo: {
				title: 'Hacked Photo',
				description: 'Chooses the tags for a photo stolen in Blackout (Stolen Photos in General Settings), from the text saved with it: {{file}} and {{secret}}',
				get default() {
					return data.hackDefaults.photo;
				}
			}
		}
	};

	const VARIABLES: Record<string, { name: string; description: string }[]> = {
		chat: [
			{ name: '{{char}}', description: 'Character name' },
			{ name: '{{user}}', description: 'Your display name' },
			{ name: '{{user_description}}', description: 'Your persona or profile bio' },
			{ name: '{{description}}', description: 'Character description' },
			{ name: '{{example_dialogue}}', description: 'Character card example messages' },
			{ name: '{{scenario}}', description: 'Scenario (in encounters: the place and time)' },
			{ name: '{{history}}', description: 'Conversation history' },
			{ name: '{{writing_style}}', description: 'Global writing style guide' },
			{ name: '{{#if name}}…{{/if}}', description: 'Kept only when the variable is filled' }
		],
		impersonate: [
			{ name: '{{char}}', description: 'Character name' },
			{ name: '{{user}}', description: 'Your display name' },
			{ name: '{{user_description}}', description: 'Your persona or profile bio' },
			{ name: '{{description}}', description: 'Character description' },
			{ name: '{{scenario}}', description: 'Scenario (in encounters: the place, time and memories)' },
			{ name: '{{world}}', description: 'World panel state in encounters: mood, position, clothes (empty when off)' },
			{ name: '{{history}}', description: 'Conversation history' },
			{ name: '{{writing_style}}', description: 'Global writing style guide' }
		],
		decision: [],
		content: [
			{ name: '{{input}}', description: 'The original text to be rewritten' }
		],
		image: []
	};

	onMount(() => {
		loadPrompts();
		loadPresets();
	});

	async function loadPrompts() {
		loading = true;
		try {
			const response = await fetch('/api/prompts');
			const data = await response.json();
			if (data.prompts) {
				prompts = data.prompts;
			}
		} catch (error) {
			console.error('Failed to load prompts:', error);
		} finally {
			loading = false;
		}
	}

	async function loadPresets() {
		try {
			const response = await fetch('/api/prompt-presets');
			const data = await response.json();
			presets = data.presets || [];
		} catch (error) {
			console.error('Failed to load presets:', error);
		}
	}

	async function savePreset(name: string) {
		savingPreset = true;
		try {
			const response = await fetch('/api/prompt-presets', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ name, prompts })
			});

			const data = await response.json();

			if (response.ok) {
				message = { type: 'success', text: 'Preset saved successfully!' };
				showSavePresetDialog = false;
				if (data.preset?.id) {
					selectedPresetId = String(data.preset.id);
				}
				await loadPresets();
				setTimeout(() => (message = null), 3000);
			} else {
				message = { type: 'error', text: data.error || 'Failed to save preset' };
			}
		} catch (error) {
			message = { type: 'error', text: 'Failed to save preset' };
		} finally {
			savingPreset = false;
		}
	}

	// Choosing a preset applies it: every prompt in it is saved (live from the
	// next call), not just put in the editor waiting for each Save
	let applyingPreset = $state(false);
	async function loadPresetSettings(preset: any) {
		// A prompt the preset doesn't have stays as it is
		const merged = { ...prompts };
		for (const [category, entries] of Object.entries(preset.prompts ?? {})) {
			merged[category] = { ...merged[category], ...(entries as Record<string, string>) };
		}
		prompts = merged;
		applyingPreset = true;
		message = null;
		const failed: string[] = [];
		for (const [category, entries] of Object.entries(preset.prompts ?? {})) {
			for (const [name, content] of Object.entries((entries ?? {}) as Record<string, string>)) {
				try {
					const response = await fetch('/api/prompts', {
						method: 'PUT',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify({ category, name, content })
					});
					if (!response.ok) failed.push(`${category}/${name}`);
				} catch {
					failed.push(`${category}/${name}`);
				}
			}
		}
		applyingPreset = false;
		message = failed.length
			? { type: 'error', text: `Applied ${preset.name}, but couldn't save: ${failed.join(', ')}` }
			: { type: 'success', text: `Applied preset: ${preset.name}` };
		setTimeout(() => (message = null), 4000);
	}

	async function deletePreset(presetId: number) {
		if (!confirm('Delete this preset?')) return;

		deletingPresetId = presetId;
		try {
			const response = await fetch(`/api/prompt-presets/${presetId}`, {
				method: 'DELETE'
			});

			if (response.ok) {
				message = { type: 'success', text: 'Preset deleted successfully!' };
				selectedPresetId = '';
				await loadPresets();
				setTimeout(() => (message = null), 3000);
			} else {
				message = { type: 'error', text: 'Failed to delete preset' };
			}
		} catch (error) {
			message = { type: 'error', text: 'Failed to delete preset' };
		} finally {
			deletingPresetId = null;
		}
	}

	async function savePrompt(category: string, name: string) {
		const key = `${category}_${name}`;
		saving = key;
		message = null;
		try {
			const response = await fetch('/api/prompts', {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ category, name, content: prompts[category]?.[name] })
			});

			const data = await response.json();

			if (response.ok) {
				message = { type: 'success', text: `Saved to data/prompts/${data.file}` };
				setTimeout(() => (message = null), 3000);
			} else {
				message = { type: 'error', text: data.error || 'Failed to save prompt' };
			}
		} catch (error) {
			message = { type: 'error', text: 'Failed to save prompt' };
		} finally {
			saving = null;
		}
	}

	function resetToDefault(category: string, name: string) {
		const config = PROMPT_CONFIG[category]?.[name];
		if (config) {
			if (!prompts[category]) prompts[category] = {};
			prompts[category][name] = config.default;
		}
	}

	function getPromptValue(category: string, name: string): string {
		return prompts[category]?.[name] || '';
	}

	function setPromptValue(category: string, name: string, value: string) {
		if (!prompts[category]) prompts[category] = {};
		prompts[category][name] = value;
	}
</script>

<svelte:head>
	<title>Prompts | Living Life</title>
</svelte:head>

<MainLayout user={data.user} currentPath="/prompts">
	<div class="h-full overflow-y-auto bg-[var(--bg-primary)]">
		<div class="max-w-5xl mx-auto px-8 py-8">
			<!-- Header -->
			<div class="mb-6">
				<h1 class="text-3xl font-bold text-[var(--text-primary)] mb-2">Prompts</h1>
				<p class="text-[var(--text-secondary)]">
					Customize the prompts used for each LLM type
				</p>
			</div>

			<!-- Success/Error Message -->
			{#if message}
				<div
					class="mb-6 p-4 rounded-xl border {message.type === 'success'
						? 'bg-[var(--success)]/10 border-[var(--success)]/30 text-[var(--success)]'
						: 'bg-[var(--error)]/10 border-[var(--error)]/30 text-[var(--error)]'}"
				>
					{message.text}
				</div>
			{/if}

			<!-- Presets Section -->
			<div class="bg-[var(--bg-secondary)] rounded-xl shadow-md border border-[var(--border-primary)] p-6 mb-6">
				<div class="flex items-center justify-between mb-4">
					<div>
						<h2 class="text-lg font-semibold text-[var(--text-primary)]">Prompt Presets</h2>
						<p class="text-sm text-[var(--text-muted)]">Save all prompts as a preset; choosing one applies it</p>
					</div>
					<button
						onclick={() => (showSavePresetDialog = true)}
						class="px-4 py-2 bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] font-medium rounded-xl hover:opacity-90 transition flex items-center gap-2"
					>
						<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
						</svg>
						Save Preset
					</button>
				</div>
				{#if presets.length > 0}
					<div class="flex items-center gap-3">
						<select
							bind:value={selectedPresetId}
							disabled={applyingPreset}
							onchange={(e) => {
								const presetId = parseInt(e.currentTarget.value);
								if (presetId) {
									const preset = presets.find((p) => p.id === presetId);
									if (preset) loadPresetSettings(preset);
								}
							}}
							class="flex-1 px-4 py-3 bg-[var(--bg-tertiary)] border border-[var(--border-primary)] text-[var(--text-primary)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
						>
							<option value="" disabled>Select a preset to apply...</option>
							{#each presets as preset}
								<option value={String(preset.id)}>{preset.name}</option>
							{/each}
						</select>
						<button
							onclick={() => {
								const presetId = parseInt(selectedPresetId);
								if (presetId) deletePreset(presetId);
							}}
							disabled={!selectedPresetId || deletingPresetId !== null}
							class="px-4 py-3 text-[var(--error)] hover:bg-[var(--error)]/10 disabled:opacity-50 rounded-xl transition border border-[var(--error)]/30 hover:border-[var(--error)]/50"
							title="Delete selected preset"
						>
							{#if deletingPresetId !== null}
								<div class="w-5 h-5 border-2 border-[var(--error)] border-t-transparent rounded-full animate-spin"></div>
							{:else}
								<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
									<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
								</svg>
							{/if}
						</button>
					</div>
				{:else}
					<p class="text-sm text-[var(--text-muted)] italic">No presets saved yet</p>
				{/if}
			</div>

			<!-- Tabs -->
			<div class="flex flex-wrap gap-2 mb-6">
				{#each tabs as tab}
					<button
						onclick={() => (activeTab = tab.id)}
						class="px-5 py-2.5 rounded-xl font-medium transition-all {activeTab === tab.id
							? 'bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] shadow-lg'
							: 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] border border-[var(--border-primary)]'}"
					>
						{tab.label}
					</button>
				{/each}
			</div>

			<!-- Tab Description -->
			<p class="text-sm text-[var(--text-muted)] mb-6">
				{tabs.find(t => t.id === activeTab)?.description}
			</p>

			<div class="grid grid-cols-1 {(VARIABLES[activeTab] || []).length > 0 ? 'lg:grid-cols-3' : ''} gap-6">
				<!-- Stacked Prompt Editors -->
				<div class="{(VARIABLES[activeTab] || []).length > 0 ? 'lg:col-span-2' : ''} space-y-6">
					{#each Object.entries(PROMPT_CONFIG[activeTab] || {}) as [name, config]}
						{@const key = `${activeTab}_${name}`}
						<div class="bg-[var(--bg-secondary)] rounded-xl shadow-md border border-[var(--border-primary)] overflow-hidden">
							<div class="p-6">
								{#if loading}
									<div class="space-y-4">
										<div class="h-6 bg-[var(--bg-tertiary)] rounded animate-pulse w-1/3"></div>
										<div class="h-48 bg-[var(--bg-tertiary)] rounded-xl animate-pulse"></div>
										<div class="h-10 bg-[var(--bg-tertiary)] rounded-xl animate-pulse w-1/4"></div>
									</div>
								{:else}
									<div class="mb-4">
										<h3 class="text-lg font-semibold text-[var(--text-primary)]">{config.title}</h3>
										<p class="text-sm text-[var(--text-muted)]">{config.description}</p>
									</div>

									<textarea
										value={getPromptValue(activeTab, name)}
										oninput={(e) => setPromptValue(activeTab, name, e.currentTarget.value)}
										rows="10"
										placeholder={config.default}
										class="w-full px-4 py-3 bg-[var(--bg-tertiary)] border border-[var(--border-primary)] text-[var(--text-primary)] placeholder-[var(--text-muted)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)] font-mono text-sm resize-y"
									></textarea>

									<div class="flex items-center justify-between mt-2">
										<span class="text-xs text-[var(--text-muted)]">
											~{estimateTokens(getPromptValue(activeTab, name) || config.default).toLocaleString()} tokens
										</span>
									</div>

									<div class="flex items-center gap-3 mt-3">
										<button
											onclick={() => savePrompt(activeTab, name)}
											disabled={saving !== null}
											class="px-6 py-2.5 bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] font-semibold rounded-xl hover:opacity-90 transition disabled:opacity-50 flex items-center gap-2"
										>
											{#if saving === key}
												<div class="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
												Saving...
											{:else}
												Save
											{/if}
										</button>
										<button
											onclick={() => resetToDefault(activeTab, name)}
											class="px-6 py-2.5 bg-[var(--bg-tertiary)] hover:bg-[var(--border-primary)] text-[var(--text-primary)] rounded-xl transition border border-[var(--border-primary)]"
										>
											Reset to Default
										</button>
									</div>

									<p class="text-xs text-[var(--text-muted)] mt-3">
										File: <code class="bg-[var(--bg-tertiary)] px-1.5 py-0.5 rounded">data/prompts/{activeTab}_{name}.txt</code>
									</p>
								{/if}
							</div>
						</div>
					{/each}
				</div>

				<!-- Variables Sidebar (only shown when there are variables) -->
				{#if (VARIABLES[activeTab] || []).length > 0}
					<div class="lg:col-span-1">
						<div class="bg-[var(--bg-secondary)] rounded-xl shadow-md border border-[var(--border-primary)] overflow-hidden sticky top-8">
							<div class="p-6">
								<h3 class="text-lg font-semibold text-[var(--text-primary)] mb-4">Available Variables</h3>
								<p class="text-sm text-[var(--text-secondary)] mb-4">
									These variables are replaced with actual data when generating responses.
								</p>
								<div class="space-y-2">
									{#each VARIABLES[activeTab] || [] as variable}
										<div
											class="p-3 bg-[var(--bg-tertiary)] rounded-lg border border-[var(--border-primary)]"
										>
											<code class="text-[var(--accent-primary)] font-mono text-sm">
												{variable.name}
											</code>
											<p class="text-xs text-[var(--text-muted)] mt-1">{variable.description}</p>
										</div>
									{/each}
								</div>
							</div>
						</div>
					</div>
				{/if}
			</div>
		</div>
	</div>
</MainLayout>

<SavePresetDialog
	bind:show={showSavePresetDialog}
	saving={savingPreset}
	onSave={savePreset}
/>

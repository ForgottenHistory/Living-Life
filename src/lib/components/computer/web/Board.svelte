<script lang="ts">
	import type { BoardPost, BoardView } from '$lib/game/web';
	import { getBrowser } from './context';

	/** A place people write: the posts, what's under them, and a box for you. */
	let { board }: { board: BoardView } = $props();
	const browser = getBrowser();

	let open = $state(false);
	let subject = $state('');
	let content = $state('');
	let stars = $state(5);
	let place = $state('');
	/** The post you're answering, by key. */
	let answering = $state<string | null>(null);
	let reply = $state('');
	let busy = $state(false);
	/** What came back on a post that isn't yours to keep: Missed Connections' own. */
	let told = $state<Record<string, string>>({});

	async function send(event: SubmitEvent) {
		event.preventDefault();
		if (busy || !content.trim()) return;
		busy = true;
		const ok = await browser.call('post', { board: board.id, subject, content, stars, place });
		if (ok) {
			subject = content = '';
			open = false;
			await browser.refresh();
		}
		busy = false;
	}

	async function sendReply(event: SubmitEvent, key: string) {
		event.preventDefault();
		if (busy || !reply.trim()) return;
		busy = true;
		const ok = await browser.call('post', { board: board.id, parent: key, content: reply });
		if (ok) {
			reply = '';
			answering = null;
			await browser.refresh();
		}
		busy = false;
	}

	async function thatsMe(post: BoardPost) {
		if (busy) return;
		busy = true;
		const result = await browser.call<{ said: string }>('thats-me', { key: post.key });
		if (result) {
			told[post.key] = result.said;
			await browser.refresh();
		}
		busy = false;
	}
</script>

{#snippet face(author: string, image: string | null)}
	{#if image}
		<img src={image} alt="" class="w-10 h-10 object-cover object-top flex-shrink-0 border border-[var(--w-line)]" />
	{:else}
		<span class="w-10 h-10 flex-shrink-0 inline-flex items-center justify-center font-bold border border-[var(--w-line)] bg-[var(--w-bg)] text-[var(--w-dim)]" aria-hidden="true">{author.slice(0, 1).toUpperCase()}</span>
	{/if}
{/snippet}

<div class="web-copy flex flex-col gap-4">
	{#if board.compose}
		{#if open}
			<form class="web-panel space-y-3" onsubmit={send}>
				{#if board.compose.places}
					<div class="flex flex-wrap items-center gap-4">
						<label class="flex items-center gap-2">
							<span class="font-bold">Where</span>
							<select class="web-input !w-auto" bind:value={place} required>
								<option value="" disabled>Pick a place</option>
								{#each board.compose.places as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
							</select>
						</label>
						<div class="flex" role="radiogroup" aria-label="Stars">
							{#each [1, 2, 3, 4, 5] as n (n)}
								<button type="button" role="radio" aria-checked={stars === n} aria-label="{n} stars" class="text-2xl px-0.5 text-[var(--w-link)]" onclick={() => (stars = n)}>{n <= stars ? '★' : '☆'}</button>
							{/each}
						</div>
					</div>
				{/if}
				{#if board.compose.subject}
					<input class="web-input" placeholder="Subject" aria-label="Subject" bind:value={subject} />
				{/if}
				<textarea class="web-input" rows="3" placeholder={board.compose.placeholder} aria-label={board.compose.label} bind:value={content}></textarea>
				<div class="flex gap-2">
					<button type="submit" class="web-btn" disabled={busy || !content.trim() || (!!board.compose.places && !place)}>Post</button>
					<button type="button" class="web-btn web-btn-alt" onclick={() => (open = false)}>Never mind</button>
				</div>
			</form>
		{:else}
			<button type="button" class="web-btn self-start" onclick={() => (open = true)}>{board.compose.label}</button>
		{/if}
	{/if}

	{#each board.posts as post (post.key)}
		<article class="web-panel space-y-2.5">
			<div class="flex items-center gap-3">
				{@render face(post.author, post.image)}
				<div class="min-w-0">
					<p class="font-bold break-words">{post.author}{#if post.yours && post.author !== 'You'}<span class="web-dim font-normal">&#32;(you)</span>{/if}</p>
					<p class="web-dim text-sm">{post.when}</p>
				</div>
			</div>
			{#if post.subject || post.stars}
				<p class="text-lg leading-snug font-bold">
					{post.subject}
					{#if post.stars}<span class="whitespace-nowrap text-[var(--w-link)]" aria-label="{post.stars} out of 5">{'★'.repeat(post.stars)}{'☆'.repeat(5 - post.stars)}</span>{/if}
				</p>
			{/if}
			<p class="whitespace-pre-line break-words">{post.content}</p>

			{#if post.replies.length > 0}
				<div class="space-y-2.5 pl-4 border-l-2 border-[var(--w-line)]">
					{#each post.replies as r (r.id)}
						<div>
							<p class="text-sm"><strong>{r.author}</strong>{#if r.when}<span class="web-dim">&#32;· {r.when}</span>{/if}</p>
							<p class="whitespace-pre-line break-words">{r.content}</p>
						</div>
					{/each}
				</div>
			{/if}

			{#if post.answer ?? told[post.key]}
				<p class="font-bold" role="status">{post.answer ?? told[post.key]}</p>
			{:else if post.claimable}
				<button type="button" class="web-btn web-btn-alt" disabled={busy} onclick={() => thatsMe(post)}>I think that's me</button>
			{/if}

			{#if board.replies}
				{#if answering === post.key}
					<form class="flex gap-2" onsubmit={(e) => sendReply(e, post.key)}>
						<input class="web-input" placeholder="Your answer" aria-label="Your answer" bind:value={reply} />
						<button type="submit" class="web-btn" disabled={busy || !reply.trim()}>Send</button>
					</form>
				{:else}
					<button type="button" class="web-link text-sm" onclick={() => { answering = post.key; reply = ''; }}>Answer</button>
				{/if}
			{/if}
		</article>
	{/each}
	{#if board.posts.length === 0}<p class="web-dim">Nobody's written anything yet.</p>{/if}
</div>

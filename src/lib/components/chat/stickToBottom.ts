/**
 * Keeps a scrolling message list on its newest message while it changes size,
 * e.g. when the input below it grows as you type and squeezes it. Only when
 * you were already at the bottom: reading back through history isn't yanked
 * away. Use as `use:stickToBottom` on the scroll container.
 */
export function stickToBottom(node: HTMLElement) {
	// Within this many pixels counts as at the bottom (rounding, sub-pixel layouts)
	const SLACK = 24;
	let pinned = true;

	const onScroll = () => {
		pinned = node.scrollHeight - node.scrollTop - node.clientHeight <= SLACK;
	};
	const observer = new ResizeObserver(() => {
		if (pinned) node.scrollTop = node.scrollHeight;
	});

	node.addEventListener('scroll', onScroll, { passive: true });
	observer.observe(node);
	return {
		destroy() {
			node.removeEventListener('scroll', onScroll);
			observer.disconnect();
		}
	};
}

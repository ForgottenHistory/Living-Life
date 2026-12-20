<script lang="ts">
	import { vipTitle, type VipLevel } from '$lib/game/casino';

	/** A VIP level as a metal plate: "VIP 3 · Gold". */
	let { level, class: klass = 'px-3 py-1 text-xs' }: { level: VipLevel; class?: string } = $props();
</script>

<span
	class="casino-vip inline-block rounded-full font-black uppercase tracking-widest whitespace-nowrap {level.tier === 'diamond-platinum'
		? 'casino-vip-rainbow'
		: ''} {klass}"
	style="--vip: var(--casino-vip-{level.tier}); --vip-deep: var(--casino-vip-{level.tier}-deep)">{vipTitle(level)}</span
>

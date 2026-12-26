import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '$lib/server/db';
import { users } from '$lib/server/db/schema';
import { eq } from 'drizzle-orm';
import { personaService } from '$lib/server/services/personaService';

export const GET: RequestHandler = async ({ cookies }) => {
	const userId = cookies.get('userId');
	if (!userId) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	const user = await db.query.users.findFirst({
		where: eq(users.id, parseInt(userId))
	});

	if (!user) {
		return json({ error: 'User not found' }, { status: 404 });
	}

	// Get active persona info (name, description, avatar)
	const activeUserInfo = await personaService.getActiveUserInfo(parseInt(userId));

	return json({
		chatLayout: user.chatLayout || 'bubbles',
		avatarStyle: user.avatarStyle || 'circle',
		textCleanupEnabled: user.textCleanupEnabled,
		autoWrapActions: user.autoWrapActions,
		sceneRecallPercent: user.sceneRecallPercent ?? 15,
		anonymousStrangers: user.anonymousStrangers,
		approachStartsChat: user.approachStartsChat,
		sceneStageChat: user.sceneStageChat,
		hackImages: user.hackImages,
		lensImages: user.lensImages,
		worldSidebarEnabled: user.worldSidebarEnabled,
		autoWorldStateEnabled: user.autoWorldStateEnabled,
		autoWorldStateMinMessages: user.autoWorldStateMinMessages,
		autoWorldStateMaxMessages: user.autoWorldStateMaxMessages,
		textImageCooldown: user.textImageCooldown,
		textMoneyCooldown: user.textMoneyCooldown,
		textReactionCooldown: user.textReactionCooldown,
		textThoughtFrequency: user.textThoughtFrequency,
		textMoodFrequency: user.textMoodFrequency,
		textsPerDay: user.textsPerDay,
		strangerTextShare: user.strangerTextShare,
		userAvatar: activeUserInfo.avatarData || null,
		userName: activeUserInfo.name
	});
};

export const PUT: RequestHandler = async ({ cookies, request }) => {
	const userId = cookies.get('userId');
	if (!userId) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	const body = await request.json();
	const { chatLayout, avatarStyle, textCleanupEnabled, autoWrapActions, sceneRecallPercent, anonymousStrangers, approachStartsChat, sceneStageChat, hackImages, lensImages, worldSidebarEnabled, autoWorldStateEnabled, autoWorldStateMinMessages, autoWorldStateMaxMessages, textImageCooldown, textMoneyCooldown, textReactionCooldown, textThoughtFrequency, textMoodFrequency, textsPerDay, strangerTextShare } = body;

	// Validate chatLayout
	if (chatLayout && !['bubbles', 'discord'].includes(chatLayout)) {
		return json({ error: 'Invalid chat layout value' }, { status: 400 });
	}

	// Validate avatarStyle
	if (avatarStyle && !['circle', 'rounded'].includes(avatarStyle)) {
		return json({ error: 'Invalid avatar style value' }, { status: 400 });
	}

	// Automatic World refreshes come every min-max messages (picked at random between them)
	if (autoWorldStateMinMessages !== undefined || autoWorldStateMaxMessages !== undefined) {
		const valid = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 1;
		if (!valid(autoWorldStateMinMessages) || !valid(autoWorldStateMaxMessages)) {
			return json({ error: 'World refresh message counts must be whole numbers of at least 1' }, { status: 400 });
		}
		if (autoWorldStateMinMessages > autoWorldStateMaxMessages) {
			return json({ error: 'World refresh minimum cannot be more than the maximum' }, { status: 400 });
		}
	}

	const updateData: {
		chatLayout?: string;
		avatarStyle?: string;
		textCleanupEnabled?: boolean;
		autoWrapActions?: boolean;
		sceneRecallPercent?: number;
		anonymousStrangers?: boolean;
		approachStartsChat?: boolean;
		sceneStageChat?: boolean;
		hackImages?: boolean;
		lensImages?: boolean;
		worldSidebarEnabled?: boolean;
		autoWorldStateEnabled?: boolean;
		autoWorldStateMinMessages?: number;
		autoWorldStateMaxMessages?: number;
		textImageCooldown?: number;
		textsPerDay?: number;
		strangerTextShare?: number;
		textMoneyCooldown?: number;
		textReactionCooldown?: number;
		textThoughtFrequency?: number;
		textMoodFrequency?: number;
	} = {};
	if (chatLayout) updateData.chatLayout = chatLayout;
	if (avatarStyle) updateData.avatarStyle = avatarStyle;
	if (typeof textCleanupEnabled === 'boolean') updateData.textCleanupEnabled = textCleanupEnabled;
	if (typeof autoWrapActions === 'boolean') updateData.autoWrapActions = autoWrapActions;
	// A share of the context window: 0 is off, and past 90 nothing is left for the chat itself
	if (typeof sceneRecallPercent === 'number')
		updateData.sceneRecallPercent = Math.max(0, Math.min(90, Math.round(sceneRecallPercent)));
	if (typeof anonymousStrangers === 'boolean') updateData.anonymousStrangers = anonymousStrangers;
	if (typeof approachStartsChat === 'boolean') updateData.approachStartsChat = approachStartsChat;
	if (typeof sceneStageChat === 'boolean') updateData.sceneStageChat = sceneStageChat;
	if (typeof hackImages === 'boolean') updateData.hackImages = hackImages;
	if (typeof lensImages === 'boolean') updateData.lensImages = lensImages;
	if (typeof worldSidebarEnabled === 'boolean') updateData.worldSidebarEnabled = worldSidebarEnabled;
	if (typeof autoWorldStateEnabled === 'boolean') updateData.autoWorldStateEnabled = autoWorldStateEnabled;
	if (typeof autoWorldStateMinMessages === 'number') updateData.autoWorldStateMinMessages = autoWorldStateMinMessages;
	if (typeof autoWorldStateMaxMessages === 'number') updateData.autoWorldStateMaxMessages = autoWorldStateMaxMessages;

	// Texts out of the blue per game day: any number from 0 (never) up
	if (textsPerDay !== undefined) {
		if (typeof textsPerDay !== 'number' || !Number.isFinite(textsPerDay) || textsPerDay < 0) {
			return json({ error: 'Texts per day must be a number, 0 or more' }, { status: 400 });
		}
		updateData.textsPerDay = textsPerDay;
	}

	// Share of them from numbers you don't have: a whole percent
	if (strangerTextShare !== undefined) {
		if (
			typeof strangerTextShare !== 'number' ||
			!Number.isInteger(strangerTextShare) ||
			strangerTextShare < 0 ||
			strangerTextShare > 100
		) {
			return json({ error: 'The share from strangers must be a whole percent, 0-100' }, { status: 400 });
		}
		updateData.strangerTextShare = strangerTextShare;
	}

	// Replies between photos: a whole number, 0 for none
	if (textImageCooldown !== undefined) {
		if (typeof textImageCooldown !== 'number' || !Number.isInteger(textImageCooldown) || textImageCooldown < 0) {
			return json({ error: 'Replies between photos must be a whole number, 0 or more' }, { status: 400 });
		}
		updateData.textImageCooldown = textImageCooldown;
	}

	// Replies between money sent or asked for: a whole number, 0 for none
	if (textMoneyCooldown !== undefined) {
		if (typeof textMoneyCooldown !== 'number' || !Number.isInteger(textMoneyCooldown) || textMoneyCooldown < 0) {
			return json({ error: 'Replies between money must be a whole number, 0 or more' }, { status: 400 });
		}
		updateData.textMoneyCooldown = textMoneyCooldown;
	}

	// Texts between reactions: a whole number, 0 for none
	if (textReactionCooldown !== undefined) {
		if (typeof textReactionCooldown !== 'number' || !Number.isInteger(textReactionCooldown) || textReactionCooldown < 0) {
			return json({ error: 'Texts between reactions must be a whole number, 0 or more' }, { status: 400 });
		}
		updateData.textReactionCooldown = textReactionCooldown;
	}

	// A thought every N replies: a whole number, 0 for off
	if (textThoughtFrequency !== undefined) {
		if (typeof textThoughtFrequency !== 'number' || !Number.isInteger(textThoughtFrequency) || textThoughtFrequency < 0) {
			return json({ error: 'Thought frequency must be a whole number, 0 or more' }, { status: 400 });
		}
		updateData.textThoughtFrequency = textThoughtFrequency;
	}

	// Mood refresh every N replies: a whole number, 0 for only when unset or after time passes
	if (textMoodFrequency !== undefined) {
		if (typeof textMoodFrequency !== 'number' || !Number.isInteger(textMoodFrequency) || textMoodFrequency < 0) {
			return json({ error: 'Mood refresh must be a whole number, 0 or more' }, { status: 400 });
		}
		updateData.textMoodFrequency = textMoodFrequency;
	}

	await db.update(users).set(updateData).where(eq(users.id, parseInt(userId)));

	return json({ success: true, chatLayout, avatarStyle, textCleanupEnabled, autoWrapActions, sceneRecallPercent, anonymousStrangers, approachStartsChat, sceneStageChat, hackImages, lensImages, worldSidebarEnabled, autoWorldStateEnabled, autoWorldStateMinMessages, autoWorldStateMaxMessages, textImageCooldown, textMoneyCooldown, textReactionCooldown, textThoughtFrequency, textMoodFrequency, textsPerDay, strangerTextShare });
};

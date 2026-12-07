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
	const { chatLayout, avatarStyle, textCleanupEnabled, autoWrapActions, sceneRecallPercent, anonymousStrangers, approachStartsChat, sceneStageChat } = body;

	// Validate chatLayout
	if (chatLayout && !['bubbles', 'discord'].includes(chatLayout)) {
		return json({ error: 'Invalid chat layout value' }, { status: 400 });
	}

	// Validate avatarStyle
	if (avatarStyle && !['circle', 'rounded'].includes(avatarStyle)) {
		return json({ error: 'Invalid avatar style value' }, { status: 400 });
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

	await db.update(users).set(updateData).where(eq(users.id, parseInt(userId)));

	return json({ success: true, chatLayout, avatarStyle, textCleanupEnabled, autoWrapActions, sceneRecallPercent, anonymousStrangers, approachStartsChat, sceneStageChat });
};

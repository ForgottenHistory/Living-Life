import { sqliteTable, text, integer, real, uniqueIndex, index, type AnySQLiteColumn } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	username: text('username').unique().notNull(),
	displayName: text('display_name').notNull(),
	passwordHash: text('password_hash').notNull(),
	bio: text('bio'),
	avatarData: text('avatar_data'), // Base64 image data (full size)
	avatarThumbnail: text('avatar_thumbnail'), // Base64 thumbnail for chat messages
	activePersonaId: integer('active_persona_id'), // Currently active persona (null = use user profile)
	chatLayout: text('chat_layout').notNull().default('bubbles'), // 'bubbles' (chat app style) or 'discord' (full-width rows)
	avatarStyle: text('avatar_style').notNull().default('circle'), // 'circle' or 'rounded' (rounded square)
	textCleanupEnabled: integer('text_cleanup_enabled', { mode: 'boolean' }).notNull().default(true), // Enable asterisk normalization and quote cleanup
	autoWrapActions: integer('auto_wrap_actions', { mode: 'boolean' }).notNull().default(false), // Auto-wrap plain text with asterisks (requires textCleanupEnabled)
	sceneRecallPercent: integer('scene_recall_percent').notNull().default(15), // Share of the chat context window spent on recalled encounters (0 = off)
	anonymousStrangers: integer('anonymous_strangers', { mode: 'boolean' }).notNull().default(false), // Hide a character's name until you first engage them in a life
	approachStartsChat: integer('approach_starts_chat', { mode: 'boolean' }).notNull().default(false), // Someone coming over to you opens the chat at once, with no Engage/Ignore
	sceneStageChat: integer('scene_stage_chat', { mode: 'boolean' }).notNull().default(true), // Encounter chats show the place's art behind the conversation (off = the plain chat)
	hackImages: integer('hack_images', { mode: 'boolean' }).notNull().default(false), // Hacks can turn up a photo of a character with Image Tags, made with Stable Diffusion
	lensImages: integer('lens_images', { mode: 'boolean' }).notNull().default(false), // Photo posts on Lens by a character with Image Tags show them, made with Stable Diffusion
	sparkLikesMuted: integer('spark_likes_muted', { mode: 'boolean' }).notNull().default(false), // No Lately line when someone likes you on Spark (Likes You still fills up)
	worldSidebarEnabled: integer('world_sidebar_enabled', { mode: 'boolean' }).notNull().default(false), // Encounter chats show the World panel (mood, thoughts, position, clothes)
	autoWorldStateEnabled: integer('auto_world_state_enabled', { mode: 'boolean' }).notNull().default(false), // Refresh the World panel by itself every few messages
	autoWorldStateMinMessages: integer('auto_world_state_min_messages').notNull().default(5), // Fewest messages between automatic refreshes
	autoWorldStateMaxMessages: integer('auto_world_state_max_messages').notNull().default(12), // Most messages between automatic refreshes
	textImageCooldown: integer('text_image_cooldown').notNull().default(3), // Fewest replies between photos in a text thread (0 = none), Cupid-AI's image cooldown
	textMoneyCooldown: integer('text_money_cooldown').notNull().default(0), // Fewest replies between money sent or asked for in a text thread (0 = none)
	textReactionCooldown: integer('text_reaction_cooldown').notNull().default(4), // Fewest texts of yours between reactions to them (0 = none)
	textThoughtFrequency: integer('text_thought_frequency').notNull().default(5), // Their inner thought shows every N replies in a text thread (0 = off), Cupid-AI's thought frequency
	textsPerDay: real('texts_per_day').notNull().default(1.5), // Texts out of the blue per game day, on average, from contacts and strangers together (textPacing.ts; 0 = never), Cupid-AI's proactive messages
	strangerTextShare: integer('stranger_text_share').notNull().default(25), // Percent of those that come from a number you don't have: a wrong number or a scammer (unknownNumbers.ts)
	textMoodFrequency: integer('text_mood_frequency').notNull().default(5), // A text thread's mood, goal and state are decided again every N replies (0 = only when unset or after time passes)
	createdAt: integer('created_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date())
});

export const userPersonas = sqliteTable('user_personas', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	userId: integer('user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	name: text('name').notNull(),
	description: text('description'), // Description/bio for this persona
	avatarData: text('avatar_data'), // Base64 image data for persona (full size)
	avatarThumbnail: text('avatar_thumbnail'), // Base64 thumbnail for chat messages
	createdAt: integer('created_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date())
});

export const llmSettings = sqliteTable('llm_settings', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	userId: integer('user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	provider: text('provider').notNull().default('openrouter'), // 'openrouter', 'featherless', etc.
	model: text('model').notNull().default('anthropic/claude-3.5-sonnet'),
	temperature: real('temperature').notNull().default(0.7),
	maxTokens: integer('max_tokens').notNull().default(500),
	topP: real('top_p').notNull().default(1.0),
	frequencyPenalty: real('frequency_penalty').notNull().default(0.0),
	presencePenalty: real('presence_penalty').notNull().default(0.0),
	contextWindow: integer('context_window').notNull().default(8000),
	reasoningEnabled: integer('reasoning_enabled', { mode: 'boolean' }).notNull().default(false),
	// Featherless-specific parameters
	topK: integer('top_k').notNull().default(-1), // -1 means disabled
	minP: real('min_p').notNull().default(0.0),
	repetitionPenalty: real('repetition_penalty').notNull().default(1.0),
	// Seconds before a request to the provider is given up on (Cupid-AI's setting)
	requestTimeout: integer('request_timeout').notNull().default(120)
});

export const decisionEngineSettings = sqliteTable('decision_engine_settings', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	userId: integer('user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	provider: text('provider').notNull().default('openrouter'),
	model: text('model').notNull().default('anthropic/claude-3.5-sonnet'),
	temperature: real('temperature').notNull().default(0.3),
	maxTokens: integer('max_tokens').notNull().default(200),
	topP: real('top_p').notNull().default(1.0),
	frequencyPenalty: real('frequency_penalty').notNull().default(0.0),
	presencePenalty: real('presence_penalty').notNull().default(0.0),
	contextWindow: integer('context_window').notNull().default(4000),
	reasoningEnabled: integer('reasoning_enabled', { mode: 'boolean' }).notNull().default(false),
	// Featherless-specific parameters
	topK: integer('top_k').notNull().default(-1),
	minP: real('min_p').notNull().default(0.0),
	repetitionPenalty: real('repetition_penalty').notNull().default(1.0),
	// Seconds before a request to the provider is given up on (Cupid-AI's setting)
	requestTimeout: integer('request_timeout').notNull().default(120)
});

export const contentLlmSettings = sqliteTable('content_llm_settings', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	userId: integer('user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	provider: text('provider').notNull().default('openrouter'),
	model: text('model').notNull().default('anthropic/claude-3.5-sonnet'),
	temperature: real('temperature').notNull().default(0.8),
	maxTokens: integer('max_tokens').notNull().default(2000),
	topP: real('top_p').notNull().default(1.0),
	frequencyPenalty: real('frequency_penalty').notNull().default(0.0),
	presencePenalty: real('presence_penalty').notNull().default(0.0),
	contextWindow: integer('context_window').notNull().default(16000),
	reasoningEnabled: integer('reasoning_enabled', { mode: 'boolean' }).notNull().default(false),
	// Featherless-specific parameters
	topK: integer('top_k').notNull().default(-1),
	minP: real('min_p').notNull().default(0.0),
	repetitionPenalty: real('repetition_penalty').notNull().default(1.0),
	// Seconds before a request to the provider is given up on (Cupid-AI's setting)
	requestTimeout: integer('request_timeout').notNull().default(120)
});

export const imageLlmSettings = sqliteTable('image_llm_settings', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	userId: integer('user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	provider: text('provider').notNull().default('openrouter'),
	model: text('model').notNull().default('openai/gpt-4o-mini'),
	temperature: real('temperature').notNull().default(1.0),
	maxTokens: integer('max_tokens').notNull().default(1000),
	topP: real('top_p').notNull().default(1.0),
	frequencyPenalty: real('frequency_penalty').notNull().default(0.0),
	presencePenalty: real('presence_penalty').notNull().default(0.0),
	contextWindow: integer('context_window').notNull().default(4000),
	reasoningEnabled: integer('reasoning_enabled', { mode: 'boolean' }).notNull().default(false),
	// Featherless-specific parameters
	topK: integer('top_k').notNull().default(-1),
	minP: real('min_p').notNull().default(0.0),
	repetitionPenalty: real('repetition_penalty').notNull().default(1.0),
	// Seconds before a request to the provider is given up on (Cupid-AI's setting)
	requestTimeout: integer('request_timeout').notNull().default(120)
});

export const sdSettings = sqliteTable('sd_settings', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	userId: integer('user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	mainPrompt: text('main_prompt').notNull().default('masterpiece, best quality, amazing quality, 1girl, solo'),
	negativePrompt: text('negative_prompt').notNull().default('lowres, bad anatomy, bad hands, text, error, cropped, worst quality, low quality, normal quality, jpeg artifacts, signature, watermark, username, blurry, speech bubble, multiple views'),
	model: text('model').notNull().default(''),
	steps: integer('steps').notNull().default(30),
	cfgScale: real('cfg_scale').notNull().default(7.0),
	sampler: text('sampler').notNull().default('DPM++ 2M'),
	scheduler: text('scheduler').notNull().default('Karras'),
	enableHr: integer('enable_hr', { mode: 'boolean' }).notNull().default(true),
	hrScale: real('hr_scale').notNull().default(1.5),
	hrUpscaler: text('hr_upscaler').notNull().default('Latent'),
	hrSteps: integer('hr_steps').notNull().default(15),
	hrCfg: real('hr_cfg').notNull().default(5.0),
	denoisingStrength: real('denoising_strength').notNull().default(0.7),
	enableAdetailer: integer('enable_adetailer', { mode: 'boolean' }).notNull().default(false),
	adetailerModel: text('adetailer_model').notNull().default('face_yolov8n.pt'),
	width: integer('width').notNull().default(832),
	height: integer('height').notNull().default(1216),
	// Swap width and height half the time (portrait or landscape at random)
	randomizeOrientation: integer('randomize_orientation', { mode: 'boolean' }).notNull().default(false)
});

export const llmPresets = sqliteTable('llm_presets', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	userId: integer('user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	name: text('name').notNull(),
	provider: text('provider').notNull(),
	model: text('model').notNull(),
	temperature: real('temperature').notNull(),
	maxTokens: integer('max_tokens').notNull(),
	topP: real('top_p').notNull(),
	frequencyPenalty: real('frequency_penalty').notNull(),
	presencePenalty: real('presence_penalty').notNull(),
	contextWindow: integer('context_window').notNull(),
	reasoningEnabled: integer('reasoning_enabled', { mode: 'boolean' }).notNull().default(false),
	// Featherless-specific parameters
	topK: integer('top_k').notNull().default(-1),
	minP: real('min_p').notNull().default(0.0),
	repetitionPenalty: real('repetition_penalty').notNull().default(1.0),
	createdAt: integer('created_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date())
});

export const characters = sqliteTable('characters', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	userId: integer('user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	name: text('name').notNull(),
	description: text('description'),
	tags: text('tags'), // JSON array of tags
	imageData: text('image_data'), // Base64 image data (full size)
	thumbnailData: text('thumbnail_data'), // Base64 thumbnail for sidebar
	cardData: text('card_data').notNull(), // Full character card JSON
	originalCardData: text('original_card_data'), // The card as imported, never edited — for each field's Reset
	// Image generation settings (per-character)
	imageTags: text('image_tags'), // Always included tags (hair color, eye color, body type)
	contextualTags: text('contextual_tags'), // AI chooses from these based on context
	mainPromptOverride: text('main_prompt_override'), // Override global main prompt
	negativePromptOverride: text('negative_prompt_override'), // Override global negative prompt
	createdAt: integer('created_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date())
});

export const promptPresets = sqliteTable('prompt_presets', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	userId: integer('user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	name: text('name').notNull(),
	prompts: text('prompts').notNull(), // JSON object of all prompts: { chat: { system: "...", impersonate: "..." }, ... }
	createdAt: integer('created_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date())
});

export const lorebooks = sqliteTable('lorebooks', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	userId: integer('user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	name: text('name').notNull(),
	description: text('description'),
	enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true), // Quick toggle on/off
	isGlobal: integer('is_global', { mode: 'boolean' }).notNull().default(false), // Apply to all chats
	createdAt: integer('created_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date())
});

export const lorebookEntries = sqliteTable('lorebook_entries', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	lorebookId: integer('lorebook_id')
		.notNull()
		.references(() => lorebooks.id, { onDelete: 'cascade' }),
	name: text('name').notNull(), // Entry name/title for organization
	keywords: text('keywords').notNull(), // JSON array of trigger keywords
	content: text('content').notNull(), // The lore content to inject
	enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
	caseSensitive: integer('case_sensitive', { mode: 'boolean' }).notNull().default(false),
	priority: integer('priority').notNull().default(0), // Higher = inserted first
	createdAt: integer('created_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date())
});

export const characterLorebooks = sqliteTable('character_lorebooks', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	characterId: integer('character_id')
		.notNull()
		.references(() => characters.id, { onDelete: 'cascade' }),
	lorebookId: integer('lorebook_id')
		.notNull()
		.references(() => lorebooks.id, { onDelete: 'cascade' })
});

export const tagLibrary = sqliteTable('tag_library', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	userId: integer('user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' })
		.unique(),
	content: text('content').notNull().default(''),
	updatedAt: integer('updated_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date())
});

export const conversations = sqliteTable('conversations', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	userId: integer('user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	characterId: integer('character_id')
		.notNull()
		.references(() => characters.id, { onDelete: 'cascade' }),
	name: text('name'), // Branch name (null for main conversation)
	parentConversationId: integer('parent_conversation_id'), // ID of conversation this branched from
	branchPointMessageId: integer('branch_point_message_id'), // Message ID where branch was created
	isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true), // Currently active branch for this character
	// Set for conversations that happen inside a life (encounters); null for
	// library chats. Library lookups filter on null so a scene never turns up as
	// someone's "active" chat. Deleting the life deletes its conversations.
	gameId: integer('game_id').references((): AnySQLiteColumn => games.id, { onDelete: 'cascade' }),
	// Where and when the scene happens, rebuilt on every message (as in Tenants).
	// Takes the place of the card's own scenario, which was written for elsewhere.
	scenario: text('scenario'),
	// An encounter's place and start time, fixed when it begins: what its memory is
	// dated and placed by. Null for library chats.
	encounterLocationId: text('encounter_location_id'),
	encounterDay: integer('encounter_day'),
	encounterHour: integer('encounter_hour'),
	encounterMinute: integer('encounter_minute'),
	// What the character remembers of it, written once it has ended (memoryService).
	summary: text('summary'),
	// A text thread with a contact (textService), not an encounter: one per
	// contact per life. Kept out of the encounter list and encounter memory.
	isTextThread: integer('is_text_thread', { mode: 'boolean' }).notNull().default(false),
	lastReadMessageId: integer('last_read_message_id').notNull().default(0), // A text thread's newest message you've seen; their texts after it are unread
	// A text thread's character mood, goal and state (Cupid-AI's), set by the phone's decision engine
	characterMood: text('character_mood'),
	characterGoal: text('character_goal'),
	characterState: text('character_state'), // A state id from character_states.txt
	summarisedAt: integer('summarised_at', { mode: 'timestamp' }),
	// The World panel's state (JSON, worldInfoService): the character's mood,
	// thoughts, position and clothes, and yours. Ported from Tenants.
	worldInfo: text('world_info'),
	createdAt: integer('created_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date())
});

export const messages = sqliteTable('messages', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	conversationId: integer('conversation_id')
		.notNull()
		.references(() => conversations.id, { onDelete: 'cascade' }),
	role: text('role').notNull(), // 'user' or 'assistant'
	content: text('content').notNull(),
	swipes: text('swipes'), // JSON array of alternative content variants
	currentSwipe: integer('current_swipe').default(0), // Index of currently selected swipe
	senderName: text('sender_name'), // Display name at time of message (persona or user profile)
	senderAvatar: text('sender_avatar'), // Avatar data at time of message
	reasoning: text('reasoning'), // LLM reasoning/thinking content (if available)
	// In-game time it was sent (texts): the thread shows it, and the transcript
	// marks gaps with it. Null for messages that don't record it.
	reaction: text('reaction'), // An emoji on this text of yours from the one you're texting (the phone's decision engine)
	sentDay: integer('sent_day'),
	sentHour: integer('sent_hour'),
	sentMinute: integer('sent_minute'),
	createdAt: integer('created_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date())
});

/**
 * A life: one save game. The player's city, where they are, clock and money.
 * Locations are prebuilt ($lib/game/city.ts); `locationId` is one of their ids.
 *
 * One active game per user at a time (`isActive`); the rest are paused saves.
 * The clock is stored as day + hour; the weekday is derived from `day`
 * (see $lib/game/clock.ts), never stored, so the two can't drift.
 */
export const games = sqliteTable('games', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	userId: integer('user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	cityName: text('city_name').notNull(),
	isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
	locationId: text('location_id').notNull().default('apartment'),
	// A job id from $lib/game/jobs.ts; null = unemployed, which is how every life starts.
	jobId: text('job_id'),
	// Who you've run into where you are right now, if anyone. Cleared whenever
	// time passes (they've moved on) and when dismissed.
	encounterCharacterId: integer('encounter_character_id').references(() => characters.id, {
		onDelete: 'set null'
	}),
	// Who made the move: 'player' (you spot them) or 'character' (they come over
	// to you). Rolled with the encounter, so a reload can't change it.
	encounterApproach: text('encounter_approach').$type<'player' | 'character' | `situation:${string}` | 'called' | 'stayed' | 'planned'>(),
	// What you were doing when it rolled (EncounterActivity: 'arrived', 'waited',
	// 'ate:<mealId>', 'worked:<jobId>'), for the scenario. Null before it existed.
	encounterActivity: text('encounter_activity'),
	// The conversation with them, once you've chosen to engage. Cleared together
	// with the encounter — leaving, or anything that moves the clock, ends it.
	encounterConversationId: integer('encounter_conversation_id').references(
		(): AnySQLiteColumn => conversations.id,
		{ onDelete: 'set null' }
	),
	day: integer('day').notNull().default(1),
	hour: integer('hour').notNull().default(8), // 0-23
	minute: integer('minute').notNull().default(0), // 0-59
	money: real('money').notNull().default(1000),
	// Needs, 0 (fine) to 100 (the limit); rates live in $lib/game/needs.ts.
	hunger: real('hunger').notNull().default(20),
	fatigue: real('fatigue').notNull().default(10),
	// Where you live: a home id from $lib/game/homes.ts; null = no home (evicted).
	homeId: text('home_id').default('apartment'),
	// Rent (homes.ts): the day the next week's rent is taken, what's unpaid,
	// and how many weeks in a row were missed (EVICTION_AFTER gets you out).
	rentDueDay: integer('rent_due_day').notNull().default(8),
	rentOwed: real('rent_owed').notNull().default(0),
	missedRent: integer('missed_rent').notNull().default(0),
	// Skill experience by skill id ($lib/game/skills.ts), JSON: {"fitness": 140}.
	skills: text('skills').notNull().default('{}'),

	// Rung on the career's ladder ($lib/game/jobs.ts CAREERS), 0 = entry rank.
	jobRank: integer('job_rank').notNull().default(0),
	// How work rates you, 0-100: shifts worked on time raise it, missed shifts lower it.
	jobPerformance: real('job_performance').notNull().default(50),
	// Missed shifts in a row (FIRED_AFTER_MISSES gets you fired); a worked shift resets it.
	jobMisses: integer('job_misses').notNull().default(0),
	// Shifts worked at the current rank (promotion needs some).
	rankShifts: integer('rank_shifts').notNull().default(0),
	// When you were hired, and how far the missed-shift catch-up has looked,
	// both as absMinutes() (minutes since day 1, 00:00). Null = not yet.
	jobSince: integer('job_since'),
	careerCheckedTo: integer('career_checked_to'),

	// Training ($lib/game/training.ts): the gym membership runs while day < this.
	gymMemberUntilDay: integer('gym_member_until_day'),
	// Meals' worth of groceries in the cupboard, for cooking at home.
	groceries: integer('groceries').notNull().default(0),
	// Food delivery ($lib/game/delivery.ts): the meal you've ordered in (a meal
	// id; null = nothing ordered) and when it reaches your door (absMinutes;
	// null once it's there, waiting for you to eat it).
	deliveryMealId: text('delivery_meal_id'),
	deliveryDueAt: integer('delivery_due_at'),
	// Creativity: minutes of practice toward the next finished piece, and finished pieces to sell.
	artProgress: integer('art_progress').notNull().default(0),
	artPieces: integer('art_pieces').notNull().default(0),

	// City life ($lib/game/transport.ts, wardrobe.ts, news.ts, events.ts):
	// the vehicle you own (null = on foot/transit), the day its next running
	// cost falls due, the outfit you wear and the ones you own (JSON ids),
	// the last day whose headline went to the feed, the last week recapped,
	// and the event occurrences you lately took part in ("eventId:day", comma-separated).
	vehicleId: text('vehicle_id'),
	vehicleCostDueDay: integer('vehicle_cost_due_day'),
	outfitId: text('outfit_id').notNull().default('basics'),
	wardrobe: text('wardrobe').notNull().default('["basics"]'),
	newsLoggedDay: integer('news_logged_day').notNull().default(0),
	recapWeek: integer('recap_week').notNull().default(1),
	eventDone: text('event_done'),
	// Holidays ($lib/game/holidays.ts): the last one put in the feed, and the
	// last one someone texted you about, as days.
	holidayLoggedDay: integer('holiday_logged_day').notNull().default(0),
	holidayTextedDay: integer('holiday_texted_day').notNull().default(0),
	// When the next text out of the blue is due (absMinutes; null = not
	// scheduled yet), from a contact or a stranger: textPacing.ts.
	nextTextAt: integer('next_text_at'),

	// The casino's tally this life (net won, negative = lost), for the profile.
	casinoNet: real('casino_net').notNull().default(0),

	// Businesses you own ($lib/game/business.ts), as a JSON list of their
	// location ids, kept in step with the businesses table so the profile
	// (pure, reads only the game row) can say "owns The Low Light".
	ownedBusinesses: text('owned_businesses').notNull().default('[]'),
	// The drop shipping shop's name, mirrored from `shops` for profile.ts; null = no shop
	shopName: text('shop_name'),

	// The darker side ($lib/game/underworld.ts): police heat 0-100 (decays
	// daily; heatDay is the day the decay has been applied up to), arrests on
	// record, shady jobs done, and reputation bumps on top of what's derived
	// from home, rank and record (standing, notoriety; repTiers = the tiers
	// last announced, "standingId|notorietyId").
	heat: real('heat').notNull().default(0),
	heatDay: integer('heat_day').notNull().default(1),
	criminalRecord: integer('criminal_record').notNull().default(0),
	shadyJobs: integer('shady_jobs').notNull().default(0),
	standing: real('standing').notNull().default(0),
	notoriety: real('notoriety').notNull().default(0),
	repTiers: text('rep_tiers').notNull().default(''),

	// Lens (the social app, socialService): your followers, how far the feed's
	// catch-up has run (absMinutes; 0 = not yet, starts from now) and the last
	// week influencer income was paid for.
	followers: integer('followers').notNull().default(0),
	feedCheckedTo: integer('feed_checked_to').notNull().default(0),
	influencerPaidWeek: integer('influencer_paid_week').notNull().default(0),
	// Your Lens bio, as you wrote it ('' = none)
	lensBio: text('lens_bio').notNull().default(''),

	// Life goals ($lib/game/goals.ts, homeLife.ts): the aspiration you chose
	// (null = none), the week the next life chapter is written from, the day
	// you last became jobless (Free Spirit; null while employed), and your
	// roommate (a library character) since when.
	aspiration: text('aspiration'),
	chapterWeek: integer('chapter_week').notNull().default(1),
	freeSinceDay: integer('free_since_day'),
	roommateCharacterId: integer('roommate_character_id').references((): AnySQLiteColumn => characters.id, { onDelete: 'set null' }),
	roommateSinceDay: integer('roommate_since_day'),

	// Spark premium ($lib/game/spark.ts, datingService): the plan you pay for
	// (null = free), its length in weeks, the day it renews or ends, whether it
	// renews by itself, whether the new-member offer is spent; Super Likes and
	// Boosts bought (on top of the plan's weekly ones), when the running Boost
	// ends (absMinutes; 0 = none), and how far the likes-you catch-up has run
	// (absMinutes; 0 = not yet, starts from now).
	sparkTier: text('spark_tier'),
	sparkPlanWeeks: integer('spark_plan_weeks').notNull().default(1),
	sparkRenewDay: integer('spark_renew_day'),
	sparkAutoRenew: integer('spark_auto_renew', { mode: 'boolean' }).notNull().default(true),
	sparkIntroUsed: integer('spark_intro_used', { mode: 'boolean' }).notNull().default(false),
	sparkSuperLikes: integer('spark_super_likes').notNull().default(0),
	sparkBoosts: integer('spark_boosts').notNull().default(0),
	sparkBoostUntil: integer('spark_boost_until').notNull().default(0),
	sparkCheckedTo: integer('spark_checked_to').notNull().default(0),
	// Banking and credit ($lib/game/finance.ts, financeService): money in the
	// savings account, what you owe on the credit line, minimum payments
	// missed in a row (COLLECTIONS_AFTER sends it to collections), payments
	// made on time and missed (rent and the credit line, for the score), the
	// last week settled (interest, dividends, payments; week 1 = days 1-7) and
	// the last day a net worth snapshot was kept.
	savings: real('savings').notNull().default(0),
	loanBalance: real('loan_balance').notNull().default(0),
	loanMissed: integer('loan_missed').notNull().default(0),
	creditOnTime: integer('credit_on_time').notNull().default(0),
	creditMissed: integer('credit_missed').notNull().default(0),
	financeWeek: integer('finance_week').notNull().default(0),
	netWorthDay: integer('net_worth_day').notNull().default(0),

	// The home computer ($lib/game/computer.ts, computerService): the one you
	// own (null = none), the home it's set up in (it's boxed anywhere else),
	// and the desktop's wallpaper (a location id whose art it shows; null =
	// plain).
	computerId: text('computer_id'),
	computerHomeId: text('computer_home_id'),
	computerWallpaper: text('computer_wallpaper'),
	// When the arcade round you're playing started, in real time (ms since
	// the epoch), so the server can tell how long you played; null = none.
	arcadeStartedAt: integer('arcade_started_at'),

	createdAt: integer('created_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date()),
	updatedAt: integer('updated_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date())
});

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type UserPersona = typeof userPersonas.$inferSelect;
export type NewUserPersona = typeof userPersonas.$inferInsert;
export type LlmSettings = typeof llmSettings.$inferSelect;
export type NewLlmSettings = typeof llmSettings.$inferInsert;
export type DecisionEngineSettings = typeof decisionEngineSettings.$inferSelect;
export type NewDecisionEngineSettings = typeof decisionEngineSettings.$inferInsert;
export type ContentLlmSettings = typeof contentLlmSettings.$inferSelect;
export type NewContentLlmSettings = typeof contentLlmSettings.$inferInsert;
export type ImageLlmSettings = typeof imageLlmSettings.$inferSelect;
export type NewImageLlmSettings = typeof imageLlmSettings.$inferInsert;
export type SdSettings = typeof sdSettings.$inferSelect;
export type NewSdSettings = typeof sdSettings.$inferInsert;
export type LlmPreset = typeof llmPresets.$inferSelect;
export type NewLlmPreset = typeof llmPresets.$inferInsert;
export type PromptPreset = typeof promptPresets.$inferSelect;
export type NewPromptPreset = typeof promptPresets.$inferInsert;
export type Lorebook = typeof lorebooks.$inferSelect;
export type NewLorebook = typeof lorebooks.$inferInsert;
export type LorebookEntry = typeof lorebookEntries.$inferSelect;
export type NewLorebookEntry = typeof lorebookEntries.$inferInsert;
export type CharacterLorebook = typeof characterLorebooks.$inferSelect;
export type NewCharacterLorebook = typeof characterLorebooks.$inferInsert;
export type Character = typeof characters.$inferSelect;
export type NewCharacter = typeof characters.$inferInsert;
export type TagLibrary = typeof tagLibrary.$inferSelect;
export type NewTagLibrary = typeof tagLibrary.$inferInsert;
export type Conversation = typeof conversations.$inferSelect;
export type NewConversation = typeof conversations.$inferInsert;
export type Message = typeof messages.$inferSelect;
export type NewMessage = typeof messages.$inferInsert;
export type Game = typeof games.$inferSelect;
export type NewGame = typeof games.$inferInsert;

// Numbers you've swapped with people, per life: who's in your phone. Written
// when a character's reply in an encounter gives you their number or takes
// yours (contactService). One per character per life.
/**
 * What happened in a life that's worth telling you: rent taken, a promotion,
 * an event in the city. The city page's Lately feed. `lifeService.log()`.
 */
export const lifeEvents = sqliteTable('life_events', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	gameId: integer('game_id')
		.notNull()
		.references(() => games.id, { onDelete: 'cascade' }),
	day: integer('day').notNull(),
	hour: integer('hour').notNull(),
	minute: integer('minute').notNull(),
	// What sort of thing: 'rent', 'home', 'skill', 'career', … (free text, for icons/filters)
	kind: text('kind').notNull(),
	text: text('text').notNull(),
	// 'good' | 'bad' | 'neutral': how it's coloured
	tone: text('tone').$type<'good' | 'bad' | 'neutral'>().notNull().default('neutral'),
	createdAt: integer('created_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date())
});

export type LifeEvent = typeof lifeEvents.$inferSelect;

/**
 * Shifts you worked (careers): what the missed-shift catch-up checks against,
 * one row per shift worked, keyed by the day the shift was on.
 */
export const workedShifts = sqliteTable('worked_shifts', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	gameId: integer('game_id')
		.notNull()
		.references(() => games.id, { onDelete: 'cascade' }),
	careerId: text('career_id').notNull(),
	rank: integer('rank').notNull(),
	day: integer('day').notNull(),
	// When you started (late arrivals work less)
	hour: integer('hour').notNull(),
	minute: integer('minute').notNull(),
	minutes: integer('minutes').notNull(),
	earned: real('earned').notNull(),
	performanceChange: real('performance_change').notNull().default(0),
	createdAt: integer('created_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date())
});

export type WorkedShift = typeof workedShifts.$inferSelect;

/**
 * Night classes at the college ($lib/game/courses.ts): one row per course you
 * enrolled in. Sessions are the next `sessionsTotal` meetings from enrolling;
 * the course ends after the last (`endDay` at the course's end hour), and the
 * `courses` catch-up settles it ('active' → 'completed').
 */
export const courseEnrollments = sqliteTable('course_enrollments', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	gameId: integer('game_id')
		.notNull()
		.references(() => games.id, { onDelete: 'cascade' }),
	courseId: text('course_id').notNull(),
	enrolledDay: integer('enrolled_day').notNull(),
	// The day of the last session
	endDay: integer('end_day').notNull(),
	sessionsTotal: integer('sessions_total').notNull(),
	sessionsAttended: integer('sessions_attended').notNull().default(0),
	// The day you last attended, so a session can't be attended twice
	lastAttendedDay: integer('last_attended_day'),
	status: text('status').$type<'active' | 'completed'>().notNull().default('active'),
	createdAt: integer('created_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date())
});

export type CourseEnrollment = typeof courseEnrollments.$inferSelect;

// Your coworkers at a job (peopleService.hire): library characters on the
// same staff, per life. Quitting keeps them as former coworkers (`leftDay`
// set); taking the same job again brings them back.
export const coworkers = sqliteTable(
	'coworkers',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		characterId: integer('character_id')
			.notNull()
			.references(() => characters.id, { onDelete: 'cascade' }),
		jobId: text('job_id').notNull(),
		locationId: text('location_id').notNull(),
		sinceDay: integer('since_day').notNull(),
		// Null while you still work there
		leftDay: integer('left_day')
	},
	(t) => [uniqueIndex('coworkers_game_character_job').on(t.gameId, t.characterId, t.jobId)]
);

export type Coworker = typeof coworkers.$inferSelect;

// Each public place's regular in a life: a library character who's there most
// days in their usual hours (`fromHour` for `hours` hours). Picked the first
// time you go there.
export const regulars = sqliteTable(
	'regulars',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		locationId: text('location_id').notNull(),
		characterId: integer('character_id')
			.notNull()
			.references(() => characters.id, { onDelete: 'cascade' }),
		fromHour: integer('from_hour').notNull(),
		hours: integer('hours').notNull()
	},
	(t) => [uniqueIndex('regulars_game_location').on(t.gameId, t.locationId)]
);

export type Regular = typeof regulars.$inferSelect;

// How many times you've been to each place in a life (arriving, waiting or
// eating there): enough and you're a regular too.
export const placeVisits = sqliteTable(
	'place_visits',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		locationId: text('location_id').notNull(),
		visits: integer('visits').notNull().default(0)
	},
	(t) => [uniqueIndex('place_visits_game_location').on(t.gameId, t.locationId)]
);

// The people catch-up's "done up to" state, one row per life: messages
// already counted toward relationships, and when favours were last rolled
// (minutes since day 1 00:00).
export const peopleState = sqliteTable('people_state', {
	gameId: integer('game_id')
		.primaryKey()
		.references(() => games.id, { onDelete: 'cascade' }),
	creditedMessageId: integer('credited_message_id').notNull().default(0),
	favoursCheckedAt: integer('favours_checked_at').notNull().default(0)
});

// A favour a contact asked of you (people.ts FAVOUR_KINDS): help moving at a
// place and time, coming to their thing (a meetup), or a loan. `state`:
// 'asked' → 'accepted' → 'done', or 'declined' / 'ignored' / 'missed'.
export const favours = sqliteTable('favours', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	gameId: integer('game_id')
		.notNull()
		.references(() => games.id, { onDelete: 'cascade' }),
	characterId: integer('character_id')
		.notNull()
		.references(() => characters.id, { onDelete: 'cascade' }),
	kind: text('kind').$type<'move' | 'event' | 'loan'>().notNull(),
	state: text('state').$type<'asked' | 'accepted' | 'done' | 'declined' | 'ignored' | 'missed'>().notNull().default('asked'),
	// Where and when (move, event); null for a loan
	locationId: text('location_id'),
	day: integer('day'),
	hour: integer('hour'),
	// A loan's amount
	amount: real('amount'),
	// Answer by (minutes since day 1 00:00); past it unanswered = ignored
	answerBy: integer('answer_by').notNull(),
	// A loan they'll pay back on this day (null: not lent, or paid back)
	repayDay: integer('repay_day'),
	askedDay: integer('asked_day').notNull(),
	askedHour: integer('asked_hour').notNull(),
	askedMinute: integer('asked_minute').notNull()
});

export type Favour = typeof favours.$inferSelect;

/**
 * Money between you and someone in your phone, sent or asked for in the middle
 * of a chat (the decision engine's choice). `messageId` is its notice in the
 * thread, which shows it as a card; null once that's been deleted.
 */
export const payments = sqliteTable('payments', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	gameId: integer('game_id')
		.notNull()
		.references(() => games.id, { onDelete: 'cascade' }),
	characterId: integer('character_id')
		.notNull()
		.references(() => characters.id, { onDelete: 'cascade' }),
	messageId: integer('message_id').references(() => messages.id, { onDelete: 'set null' }),
	// They sent it to you, or asked you for it
	kind: text('kind').$type<'gift' | 'request'>().notNull(),
	amount: real('amount').notNull(),
	// What it's for, in their words ('' = nothing said)
	note: text('note').notNull().default(''),
	// A gift is paid at once; a request is open until you answer
	state: text('state').$type<'open' | 'paid' | 'declined'>().notNull(),
	day: integer('day').notNull()
});

export type Payment = typeof payments.$inferSelect;

/**
 * "Your week": a short paragraph per finished week of a life, written in the
 * background by the Content LLM from the feed and memories (cityLifeService).
 */
export const weeklyRecaps = sqliteTable('weekly_recaps', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	gameId: integer('game_id')
		.notNull()
		.references(() => games.id, { onDelete: 'cascade' }),
	week: integer('week').notNull(),
	text: text('text').notNull(),
	createdAt: integer('created_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date())
});

export type WeeklyRecap = typeof weeklyRecaps.$inferSelect;

/**
 * Shares you own in this life ($lib/game/stocks.ts), one row per ticker; sold
 * out = row gone. `newsUpTo` is the hour index the market-news catch-up has
 * reported jumps up to (set to the buying hour, so old news isn't news).
 */
export const stockHoldings = sqliteTable(
	'stock_holdings',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		ticker: text('ticker').notNull(),
		shares: integer('shares').notNull(),
		// What you paid per share on average, fees included
		avgCost: real('avg_cost').notNull(),
		newsUpTo: integer('news_up_to').notNull().default(0)
	},
	(table) => [uniqueIndex('stock_holdings_game_ticker').on(table.gameId, table.ticker)]
);

export type StockHolding = typeof stockHoldings.$inferSelect;

/**
 * Lottery tickets ($lib/game/lottery.ts): quick-pick numbers for the draw on
 * `drawDay`. `matches`/`prize` stay null until the lottery catch-up settles it.
 */
export const lotteryTickets = sqliteTable('lottery_tickets', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	gameId: integer('game_id')
		.notNull()
		.references(() => games.id, { onDelete: 'cascade' }),
	drawDay: integer('draw_day').notNull(),
	// JSON array of numbers, sorted
	numbers: text('numbers').notNull(),
	boughtDay: integer('bought_day').notNull(),
	matches: integer('matches'),
	prize: real('prize')
});

export type LotteryTicket = typeof lotteryTickets.$inferSelect;

/**
 * Orders waiting on a price ($lib/game/stocks.ts, financeService): a limit
 * buy fills once the price is at or under `price`, a limit sell at or over
 * it, a stop sell (stop-loss) at or under it, a stop buy at or over it.
 * Judged hour by hour by the `market-orders` catch-up from `checkedTo` (an
 * hour index). Kept once closed, as history: `status` filled or cancelled.
 */
export const marketOrders = sqliteTable('market_orders', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	gameId: integer('game_id')
		.notNull()
		.references(() => games.id, { onDelete: 'cascade' }),
	ticker: text('ticker').notNull(),
	side: text('side').$type<'buy' | 'sell'>().notNull(),
	kind: text('kind').$type<'limit' | 'stop'>().notNull(),
	shares: integer('shares').notNull(),
	// The trigger price
	price: real('price').notNull(),
	// Hour index it was placed at, and how far it's been checked
	placedAt: integer('placed_at').notNull(),
	checkedTo: integer('checked_to').notNull(),
	status: text('status').$type<'open' | 'filled' | 'cancelled'>().notNull().default('open'),
	// When it closed (hour index), at what price, and why if cancelled
	closedAt: integer('closed_at'),
	fillPrice: real('fill_price'),
	note: text('note')
});

export type MarketOrder = typeof marketOrders.$inferSelect;

// Hopium: your bag of each meme coin (`$lib/game/memecoins.ts`). The coins
// themselves are computed from the life, never stored; only what you did is.
// Kept after you sell out (tokens 0), so the app can show what each trade made.
export const memecoinBags = sqliteTable(
	'memecoin_bags',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		// The coin's launch slot (`coinAt`)
		coinId: integer('coin_id').notNull(),
		tokens: real('tokens').notNull().default(0),
		// Dollars put in and taken out, fees included
		invested: real('invested').notNull().default(0),
		returned: real('returned').notNull().default(0),
		// Hopium minute of the first buy, and how far its news has been checked
		firstBought: integer('first_bought').notNull(),
		checkedTo: integer('checked_to').notNull()
	},
	(table) => [uniqueIndex('memecoin_bags_game_coin').on(table.gameId, table.coinId)]
);

export type MemecoinBag = typeof memecoinBags.$inferSelect;

/**
 * What you were worth, one row a day you were around for (the `finance`
 * catch-up, `games.netWorthDay`): the money app's net worth chart.
 */
export const netWorthSnapshots = sqliteTable(
	'net_worth_snapshots',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		day: integer('day').notNull(),
		cash: real('cash').notNull(),
		savings: real('savings').notNull(),
		investments: real('investments').notNull(),
		debt: real('debt').notNull()
	},
	(table) => [uniqueIndex('net_worth_game_day').on(table.gameId, table.day)]
);

export type NetWorthSnapshot = typeof netWorthSnapshots.$inferSelect;

/**
 * The blackjack hand on the table, one per life, kept on the server so it
 * can't be cheated: the shoe's remaining cards, both hands (JSON arrays of
 * "<rank><suit>"), the stake (doubled included). `outcome` set = finished.
 */
export const blackjackHands = sqliteTable('blackjack_hands', {
	gameId: integer('game_id')
		.primaryKey()
		.references(() => games.id, { onDelete: 'cascade' }),
	stake: real('stake').notNull(),
	shoe: text('shoe').notNull(),
	player: text('player').notNull(),
	dealer: text('dealer').notNull(),
	doubled: integer('doubled', { mode: 'boolean' }).notNull().default(false),
	outcome: text('outcome').$type<'blackjack' | 'win' | 'push' | 'lose' | 'bust' | 'dealer_blackjack'>(),
	// What came back to you (stake included), once finished
	returned: real('returned')
});

export type BlackjackHand = typeof blackjackHands.$inferSelect;

/**
 * The life's Mines board (one at a time, kept after it's over to show): the
 * stake, how many mines, where they are (tile indexes, never sent while you
 * play), the safe tiles you've turned over, and how it ended.
 */
export const minesRounds = sqliteTable('mines_rounds', {
	gameId: integer('game_id')
		.primaryKey()
		.references(() => games.id, { onDelete: 'cascade' }),
	stake: real('stake').notNull(),
	mines: integer('mines').notNull(),
	layout: text('layout').notNull(),
	revealed: text('revealed').notNull().default('[]'),
	outcome: text('outcome').$type<'cashed' | 'boom'>(),
	returned: real('returned')
});

export type MinesRound = typeof minesRounds.$inferSelect;

/**
 * The life's rocket (one at a time, kept after it's over): the stake, where
 * it blows up (never sent while it flies), when it lifted off in real time
 * (ms since the epoch), the auto cash-out target, and how it ended.
 */
export const crashRounds = sqliteTable('crash_rounds', {
	gameId: integer('game_id')
		.primaryKey()
		.references(() => games.id, { onDelete: 'cascade' }),
	stake: real('stake').notNull(),
	crashAt: real('crash_at').notNull(),
	startedAt: integer('started_at').notNull(),
	autoCashout: real('auto_cashout'),
	cashedAt: real('cashed_at'),
	outcome: text('outcome').$type<'cashed' | 'crashed'>(),
	returned: real('returned')
});

export type CrashRound = typeof crashRounds.$inferSelect;

/**
 * Every finished round at the casino or in its phone app, for the app's
 * history and stats: the game, the stake (doubled included), what came back
 * (stake included), a short line of what happened, where (online = from the
 * phone, anywhere but the casino floor) and the game time it ended.
 */
export const casinoRounds = sqliteTable(
	'casino_rounds',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		kind: text('kind').$type<'slots' | 'roulette' | 'blackjack' | 'mines' | 'crash'>().notNull(),
		stake: real('stake').notNull(),
		returned: real('returned').notNull(),
		detail: text('detail').notNull(),
		online: integer('online', { mode: 'boolean' }).notNull().default(false),
		day: integer('day').notNull(),
		hour: integer('hour').notNull(),
		minute: integer('minute').notNull()
	},
	(table) => [index('casino_rounds_game').on(table.gameId)]
);

export type CasinoRound = typeof casinoRounds.$inferSelect;

/**
 * A business you own in this life ($lib/game/business.ts BUSINESSES, keyed by
 * its location id): the levers you set (price level, upgrades bought), its
 * reputation (0-100), the hours you've managed it this week, what it owes
 * (losses you couldn't cover), and the next Monday it's settled on
 * (`nextSettleDay`, the business catch-up's "done up to"). Last week's
 * figures are kept for the city page. Sold = row gone.
 */
export const businesses = sqliteTable(
	'businesses',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		businessId: text('business_id').notNull(),
		boughtDay: integer('bought_day').notNull(),
		pricePaid: real('price_paid').notNull(),
		priceLevel: text('price_level').$type<'cheap' | 'normal' | 'premium'>().notNull().default('normal'),
		// JSON list of upgrade ids bought, and what they cost all told (for the sale)
		upgrades: text('upgrades').notNull().default('[]'),
		upgradeSpend: real('upgrade_spend').notNull().default(0),
		reputation: real('reputation').notNull().default(50),
		managedMinutes: integer('managed_minutes').notNull().default(0),
		owed: real('owed').notNull().default(0),
		nextSettleDay: integer('next_settle_day').notNull(),
		lastWeekRevenue: real('last_week_revenue'),
		lastWeekCosts: real('last_week_costs'),
		lastWeekProfit: real('last_week_profit'),
		lastWeekDay: integer('last_week_day')
	},
	(table) => [uniqueIndex('businesses_game_business').on(table.gameId, table.businessId)]
);

export type Business = typeof businesses.$inferSelect;

/**
 * A property you own and let out in this life ($lib/game/properties.ts
 * PROPERTIES): what it cost, the next Monday it pays rent (`nextRentDay`, the
 * property catch-up's "done up to"), and what it has paid you so far. Sold =
 * row gone.
 */
export const properties = sqliteTable(
	'properties',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		propertyId: text('property_id').notNull(),
		boughtDay: integer('bought_day').notNull(),
		pricePaid: real('price_paid').notNull(),
		nextRentDay: integer('next_rent_day').notNull(),
		earned: real('earned').notNull().default(0)
	},
	(table) => [uniqueIndex('properties_game_property').on(table.gameId, table.propertyId)]
);

export type Property = typeof properties.$inferSelect;

/**
 * Library characters you've hired at one of your businesses: their weekly
 * wage, how good they are (0-100, rolled at hiring, drifting weekly), and a
 * raise they've asked for (null = none open). One business per character.
 */
export const businessStaff = sqliteTable(
	'business_staff',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		businessId: text('business_id').notNull(),
		characterId: integer('character_id')
			.notNull()
			.references(() => characters.id, { onDelete: 'cascade' }),
		wage: real('wage').notNull(),
		performance: real('performance').notNull(),
		sinceDay: integer('since_day').notNull(),
		raiseAsked: real('raise_asked')
	},
	(table) => [uniqueIndex('business_staff_game_character').on(table.gameId, table.characterId)]
);

export type BusinessStaff = typeof businessStaff.$inferSelect;

/**
 * The heist ($lib/game/underworld.ts), one per life once the fixer pitches
 * it: how often you've cased the casino, the gear tier bought, the crew
 * (JSON character ids, contacts at Friend or better), the night planned
 * (day; the window runs from HEIST_START_HOUR that day into the next
 * morning), and how it ended.
 */
export const heists = sqliteTable('heists', {
	gameId: integer('game_id')
		.primaryKey()
		.references(() => games.id, { onDelete: 'cascade' }),
	state: text('state').$type<'planning' | 'done' | 'busted'>().notNull().default('planning'),
	pitchedDay: integer('pitched_day').notNull(),
	casedTimes: integer('cased_times').notNull().default(0),
	gear: integer('gear').notNull().default(0),
	crew: text('crew').notNull().default('[]'),
	nightDay: integer('night_day'),
	endedDay: integer('ended_day'),
	take: real('take')
});

export type Heist = typeof heists.$inferSelect;

/**
 * Plot twists ($lib/game/twists.ts), one row per story that has started in a
 * life. 'waiting' = `step` comes at `dueAt`; 'open' = it's on the city page
 * until `answerBy` (both minutes since day 1 00:00); 'closed' = it's over.
 */
export const twists = sqliteTable('twists', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	gameId: integer('game_id')
		.notNull()
		.references(() => games.id, { onDelete: 'cascade' }),
	storyId: text('story_id').notNull(),
	step: text('step').notNull(),
	state: text('state').$type<'waiting' | 'open' | 'closed'>().notNull(),
	// The contact it's about, in stories that have one
	characterId: integer('character_id').references(() => characters.id, { onDelete: 'cascade' }),
	dueAt: integer('due_at').notNull(),
	answerBy: integer('answer_by'),
	// Money that changed hands as the open step began, for its text
	amount: real('amount').notNull().default(0),
	// No longer used: what people heard about it, back when contacts did
	talk: text('talk'),
	talkDay: integer('talk_day')
});

export type Twist = typeof twists.$inferSelect;

// When the next plot twist starts, one row per life (minutes since day 1 00:00).
export const twistState = sqliteTable('twist_state', {
	gameId: integer('game_id')
		.primaryKey()
		.references(() => games.id, { onDelete: 'cascade' }),
	nextAt: integer('next_at').notNull()
});

// How two characters stand with each other in a life ($lib/game/drama.ts): one
// row per pair that has had something happen between them, the lower id first.
export const characterTies = sqliteTable(
	'character_ties',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		firstId: integer('first_id')
			.notNull()
			.references(() => characters.id, { onDelete: 'cascade' }),
		secondId: integer('second_id')
			.notNull()
			.references(() => characters.id, { onDelete: 'cascade' }),
		// -100 (sworn enemies) to 100 (best friends)
		score: integer('score').notNull()
	},
	(t) => [uniqueIndex('character_ties_game_pair').on(t.gameId, t.firstId, t.secondId)]
);

export type CharacterTie = typeof characterTies.$inferSelect;

// What happened between characters: an incident of drama.ts, who did it to
// whom, where and when, and the Lens post about it if there is one.
export const characterDrama = sqliteTable('character_drama', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	gameId: integer('game_id')
		.notNull()
		.references(() => games.id, { onDelete: 'cascade' }),
	incidentId: text('incident_id').notNull(),
	characterId: integer('character_id')
		.notNull()
		.references(() => characters.id, { onDelete: 'cascade' }),
	otherId: integer('other_id')
		.notNull()
		.references(() => characters.id, { onDelete: 'cascade' }),
	locationId: text('location_id').notNull(),
	postId: integer('post_id').references(() => socialPosts.id, { onDelete: 'set null' }),
	day: integer('day').notNull(),
	hour: integer('hour').notNull(),
	minute: integer('minute').notNull()
});

export type CharacterDrama = typeof characterDrama.$inferSelect;

// When something next happens between characters, one row per life (minutes since day 1 00:00).
export const dramaState = sqliteTable('drama_state', {
	gameId: integer('game_id')
		.primaryKey()
		.references(() => games.id, { onDelete: 'cascade' }),
	nextAt: integer('next_at').notNull()
});

/**
 * Your rival, one per life: a library character who can't stand you.
 * 'promotion' = a coworker going for the same promotion (jobId and the rank
 * you held when it started); 'standing' = someone badmouthing you around
 * town. `jabDay` is the day the one-upping catch-up has looked up to;
 * `resolvedDay` set = you beat them.
 */
export const rivals = sqliteTable('rivals', {
	gameId: integer('game_id')
		.primaryKey()
		.references(() => games.id, { onDelete: 'cascade' }),
	characterId: integer('character_id')
		.notNull()
		.references(() => characters.id, { onDelete: 'cascade' }),
	kind: text('kind').$type<'promotion' | 'standing'>().notNull(),
	jobId: text('job_id'),
	rankAtStart: integer('rank_at_start').notNull().default(0),
	sinceDay: integer('since_day').notNull(),
	jabDay: integer('jab_day').notNull(),
	resolvedDay: integer('resolved_day'),
	// How it ended: what you did to beat them, as a phrase for the scenario
	resolvedHow: text('resolved_how')
});

export type Rival = typeof rivals.$inferSelect;

// Spark (the dating app, datingService): one row per profile you've swiped in
// a life. A like that matched made them a contact (contacts.locationId
// APP_LOCATION_ID).
export const datingSwipes = sqliteTable(
	'dating_swipes',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		characterId: integer('character_id')
			.notNull()
			.references(() => characters.id, { onDelete: 'cascade' }),
		liked: integer('liked', { mode: 'boolean' }).notNull(),
		matched: integer('matched', { mode: 'boolean' }).notNull().default(false),
		// A Super Like (counts against the week's Super Likes, not the day's likes)
		superLike: integer('super_like', { mode: 'boolean' }).notNull().default(false),
		day: integer('day').notNull(),
		hour: integer('hour').notNull(),
		minute: integer('minute').notNull()
	},
	(t) => [uniqueIndex('dating_swipes_game_character').on(t.gameId, t.characterId)]
);

export type DatingSwipe = typeof datingSwipes.$inferSelect;

// Someone on Spark who liked you (the Likes You list), rolled by the spark
// catch-up and by Boosts. Liking them back is a match. Rows stay after you
// swipe on them; the list only shows the ones still in your deck.
export const datingAdmirers = sqliteTable(
	'dating_admirers',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		characterId: integer('character_id')
			.notNull()
			.references(() => characters.id, { onDelete: 'cascade' }),
		day: integer('day').notNull(),
		hour: integer('hour').notNull(),
		minute: integer('minute').notNull()
	},
	(t) => [uniqueIndex('dating_admirers_game_character').on(t.gameId, t.characterId)]
);

// A character's dating-app bio, written once by the Content LLM from the card
// and reused in every life. Without one the profile shows a trimmed description.
export const datingBios = sqliteTable('dating_bios', {
	characterId: integer('character_id')
		.primaryKey()
		.references(() => characters.id, { onDelete: 'cascade' }),
	bio: text('bio').notNull()
});

// Lens posts: your contacts' (characterId set) and yours (null).
export const socialPosts = sqliteTable('social_posts', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	gameId: integer('game_id')
		.notNull()
		.references(() => games.id, { onDelete: 'cascade' }),
	characterId: integer('character_id').references(() => characters.id, { onDelete: 'cascade' }),
	// Where it was posted from (a location id)
	locationId: text('location_id').notNull(),
	content: text('content').notNull(),
	day: integer('day').notNull(),
	hour: integer('hour').notNull(),
	minute: integer('minute').notNull(),
	// Likes from everyone else (a number, not people)
	likes: integer('likes').notNull().default(0),
	// You liked it
	liked: integer('liked', { mode: 'boolean' }).notNull().default(false),
	// Your posts: followers it brought in
	followersGained: integer('followers_gained').notNull().default(0),
	// What your post will reach in the end: likes and followersGained grow
	// toward these over the hours after it (growthShare in lens.ts)
	likesTarget: integer('likes_target').notNull().default(0),
	followersTarget: integer('followers_target').notNull().default(0),
	// Comes with a photo: the place's art at that hour (postPhoto in lens.ts)
	photo: integer('photo', { mode: 'boolean' }).notNull().default(false),
	// A photo of the character instead (Lens Photos): where it is, null for the place's art
	image: text('image'),
	// A character's post the Content LLM is still writing (hidden until then;
	// a templated line shows if it can't)
	pending: integer('pending', { mode: 'boolean' }).notNull().default(false)
});

export type SocialPost = typeof socialPosts.$inferSelect;

// Comments on Lens posts: yours (characterId null) and the poster's replies.
export const socialComments = sqliteTable('social_comments', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	postId: integer('post_id')
		.notNull()
		.references(() => socialPosts.id, { onDelete: 'cascade' }),
	characterId: integer('character_id').references(() => characters.id, { onDelete: 'cascade' }),
	content: text('content').notNull(),
	day: integer('day').notNull(),
	hour: integer('hour').notNull(),
	minute: integer('minute').notNull(),
	// Still being written by the Content LLM, as for posts
	pending: integer('pending', { mode: 'boolean' }).notNull().default(false)
});

export type SocialComment = typeof socialComments.$inferSelect;

// Lens accounts you follow that aren't in your phone (contacts follow you and
// you them without a row), and whether they follow you back (and since when).
export const socialFollows = sqliteTable(
	'social_follows',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		characterId: integer('character_id')
			.notNull()
			.references(() => characters.id, { onDelete: 'cascade' }),
		youFollow: integer('you_follow', { mode: 'boolean' }).notNull().default(true),
		followsYou: integer('follows_you', { mode: 'boolean' }).notNull().default(false),
		// When they followed you back (null until they do)
		followedDay: integer('followed_day'),
		followedHour: integer('followed_hour'),
		followedMinute: integer('followed_minute')
	},
	(t) => [uniqueIndex('social_follows_game_character').on(t.gameId, t.characterId)]
);

export type SocialFollow = typeof socialFollows.$inferSelect;

// Named likes on your Lens posts: people you know (or follow) who liked one.
export const socialLikes = sqliteTable(
	'social_likes',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		postId: integer('post_id')
			.notNull()
			.references(() => socialPosts.id, { onDelete: 'cascade' }),
		characterId: integer('character_id')
			.notNull()
			.references(() => characters.id, { onDelete: 'cascade' }),
		day: integer('day').notNull(),
		hour: integer('hour').notNull(),
		minute: integer('minute').notNull()
	},
	(t) => [uniqueIndex('social_likes_post_character').on(t.postId, t.characterId)]
);

// Milestones reached in this life (goals.ts keys, "<aspiration>:<id>"), and
// facts the checks need that aren't kept anywhere else ("stayed:<characterId>":
// someone stayed the night). One row per key per life.
export const lifeMilestones = sqliteTable(
	'life_milestones',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		key: text('key').notNull(),
		day: integer('day').notNull(),
		hour: integer('hour').notNull(),
		minute: integer('minute').notNull(),
		createdAt: integer('created_at', { mode: 'timestamp' })
			.notNull()
			.$defaultFn(() => new Date())
	},
	(t) => [uniqueIndex('life_milestones_game_key').on(t.gameId, t.key)]
);

export type LifeMilestone = typeof lifeMilestones.$inferSelect;

// Chapters of your story, written by the Content LLM at milestones and every
// few weeks (goalsService.writeChapter). `reason` is what prompted it.
export const lifeChapters = sqliteTable('life_chapters', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	gameId: integer('game_id')
		.notNull()
		.references(() => games.id, { onDelete: 'cascade' }),
	day: integer('day').notNull(),
	hour: integer('hour').notNull(),
	minute: integer('minute').notNull(),
	title: text('title').notNull(),
	text: text('text').notNull(),
	reason: text('reason').notNull(),
	createdAt: integer('created_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date())
});

export type LifeChapter = typeof lifeChapters.$inferSelect;

// Notes written in the home computer's Notes app (computerService), stamped
// with the game time they were last saved.
export const computerNotes = sqliteTable('computer_notes', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	gameId: integer('game_id')
		.notNull()
		.references(() => games.id, { onDelete: 'cascade' }),
	title: text('title').notNull().default(''),
	body: text('body').notNull().default(''),
	day: integer('day').notNull(),
	hour: integer('hour').notNull(),
	minute: integer('minute').notNull(),
	createdAt: integer('created_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date())
});

export type ComputerNote = typeof computerNotes.$inferSelect;

// House parties you've thrown: when (start and end), where, who came (JSON
// character ids), what it cost, and the guest who stayed behind, if any.
export const houseParties = sqliteTable('house_parties', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	gameId: integer('game_id')
		.notNull()
		.references(() => games.id, { onDelete: 'cascade' }),
	homeId: text('home_id').notNull(),
	day: integer('day').notNull(),
	hour: integer('hour').notNull(),
	minute: integer('minute').notNull(),
	endDay: integer('end_day').notNull(),
	endHour: integer('end_hour').notNull(),
	endMinute: integer('end_minute').notNull(),
	guests: text('guests').notNull().default('[]'),
	cost: real('cost').notNull(),
	stayedCharacterId: integer('stayed_character_id').references(() => characters.id, { onDelete: 'set null' }),
	createdAt: integer('created_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date())
});

export type HouseParty = typeof houseParties.$inferSelect;

export const contacts = sqliteTable(
	'contacts',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		characterId: integer('character_id')
			.notNull()
			.references(() => characters.id, { onDelete: 'cascade' }),
		// The encounter you swapped in, and where and when that was
		conversationId: integer('conversation_id').references(() => conversations.id, { onDelete: 'set null' }),
		locationId: text('location_id').notNull(),
		day: integer('day').notNull(),
		hour: integer('hour').notNull(),
		minute: integer('minute').notNull(),
		// A meetup you've planned with them by text (meetups.ts): where, and the
		// day and hour they'll be there. All null when there's none.
		meetupLocationId: text('meetup_location_id'),
		meetupDay: integer('meetup_day'),
		meetupHour: integer('meetup_hour'),
		// How close you are (people.ts relationshipLevel): points from time
		// together, texts, kept meetups and favours; down for standing them up.
		relationship: real('relationship').notNull().default(0),
		// The latest day you talked (encounters and texts) and that day's chat
		// points before tapering (people.ts taperedChatPoints).
		chatDay: integer('chat_day').notNull().default(0),
		chatPointsToday: real('chat_points_today').notNull().default(0),
		createdAt: integer('created_at', { mode: 'timestamp' })
			.notNull()
			.$defaultFn(() => new Date())
	},
	(t) => [uniqueIndex('contacts_game_character').on(t.gameId, t.characterId)]
);

// People you've blocked in a life: out of your phone, and they won't swap
// numbers with you again (in an encounter, a Spark match, Lens) until you
// unblock them. The text thread is kept, out of sight (contactService.block).
export const blockedContacts = sqliteTable(
	'blocked_contacts',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		characterId: integer('character_id')
			.notNull()
			.references(() => characters.id, { onDelete: 'cascade' }),
		day: integer('day').notNull(),
		hour: integer('hour').notNull(),
		minute: integer('minute').notNull(),
		createdAt: integer('created_at', { mode: 'timestamp' })
			.notNull()
			.$defaultFn(() => new Date())
	},
	(t) => [uniqueIndex('blocked_contacts_game_character').on(t.gameId, t.characterId)]
);

export type Contact = typeof contacts.$inferSelect;

// What a text thread covered, one row per batch of texts: a thread never ends,
// so it's summarised a stretch at a time (memoryService), each stretch up to
// `lastMessageId`. Dated by the first text in it. Recalled like encounters.
export const textSummaries = sqliteTable('text_summaries', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	conversationId: integer('conversation_id')
		.notNull()
		.references(() => conversations.id, { onDelete: 'cascade' }),
	lastMessageId: integer('last_message_id').notNull(),
	day: integer('day').notNull(),
	hour: integer('hour').notNull(),
	minute: integer('minute').notNull(),
	summary: text('summary').notNull(),
	createdAt: integer('created_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date())
});

// A character's own place in a life (meet them there by plan): generated from
// their card for this life's city, text only (placeService). Served as the
// location `place:<id>` (city.ts' registry).
export const characterPlaces = sqliteTable(
	'character_places',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		characterId: integer('character_id')
			.notNull()
			.references(() => characters.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		description: text('description').notNull(),
		// JSON: one line per phase (morning, afternoon, evening, night)
		atPhase: text('at_phase').notNull(),
		createdAt: integer('created_at', { mode: 'timestamp' })
			.notNull()
			.$defaultFn(() => new Date())
	},
	(t) => [uniqueIndex('character_places_game_character').on(t.gameId, t.characterId)]
);

export type CharacterPlace = typeof characterPlaces.$inferSelect;

// A thread with a number you don't have (unknownNumberService): someone who
// got the wrong number (a library character, `characterId`, until you've got
// talking enough that they go in your phone and the thread moves there), or a
// scammer (`scamId`, from SCAMS in unknownNumbers.ts). One row per thread.
export const unknownThreads = sqliteTable('unknown_threads', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	gameId: integer('game_id')
		.notNull()
		.references(() => games.id, { onDelete: 'cascade' }),
	kind: text('kind').notNull(), // 'wrong_number' | 'scam'
	characterId: integer('character_id').references(() => characters.id, { onDelete: 'cascade' }),
	scamId: text('scam_id'),
	number: text('number').notNull(),
	// Who a wrong number meant to text ("Priya, their sister"), for their replies
	intended: text('intended'),
	state: text('state').notNull().default('open'), // UnknownState: 'open' | 'blocked' | 'gone' | 'quiet'
	// A scammer's ask on the table, and what it's for; null when there's none
	asking: real('asking'),
	askPretext: text('ask_pretext'),
	asksPaid: integer('asks_paid').notNull().default(0),
	paid: real('paid').notNull().default(0),
	// The day a skimmed card is drained (a "fee" paid through their link)
	skimDay: integer('skim_day'),
	// Nudges sent while you left them on read
	followUps: integer('follow_ups').notNull().default(0),
	// You found out (texted a dead number): the feed has said it was a scam
	revealed: integer('revealed', { mode: 'boolean' }).notNull().default(false),
	lastReadId: integer('last_read_id').notNull().default(0),
	day: integer('day').notNull(),
	hour: integer('hour').notNull(),
	minute: integer('minute').notNull(),
	createdAt: integer('created_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date())
});

export type UnknownThread = typeof unknownThreads.$inferSelect;

// The texts of an unknown thread: yours ('user'), theirs ('assistant') and
// notices ('system': a payment request, a payment, not delivered).
export const unknownTexts = sqliteTable('unknown_texts', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	threadId: integer('thread_id')
		.notNull()
		.references(() => unknownThreads.id, { onDelete: 'cascade' }),
	role: text('role').notNull(),
	content: text('content').notNull(),
	sentDay: integer('sent_day').notNull(),
	sentHour: integer('sent_hour').notNull(),
	sentMinute: integer('sent_minute').notNull(),
	createdAt: integer('created_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date())
});

export type UnknownText = typeof unknownTexts.$inferSelect;

// Rounds played in the home computer's arcade ($lib/game/arcade.ts): the
// score, the week it counts towards, and whether that week's boards have been
// settled (the weekly prize paid, or not).
export const arcadeScores = sqliteTable(
	'arcade_scores',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		arcadeId: text('arcade_id').notNull(),
		week: integer('week').notNull(),
		score: integer('score').notNull(),
		day: integer('day').notNull(),
		hour: integer('hour').notNull(),
		minute: integer('minute').notNull(),
		settled: integer('settled', { mode: 'boolean' }).notNull().default(false),
		createdAt: integer('created_at', { mode: 'timestamp' })
			.notNull()
			.$defaultFn(() => new Date())
	},
	(t) => [index('arcade_scores_game_week').on(t.gameId, t.week)]
);

export type ArcadeScore = typeof arcadeScores.$inferSelect;

/**
 * You in the fight club ($lib/game/fightclub.ts), one row per life from the
 * first fight: how many of the ladder you've beaten (all of them = champion),
 * your record, title defences in a row, and bruises as they were at
 * `bruisesAt` (absMinutes; they heal with time, worked out when read).
 * `lastDay` and `lastTalk` are the latest fight, for what people notice
 * ({user} left to fill).
 */
export const fighters = sqliteTable('fighters', {
	gameId: integer('game_id')
		.primaryKey()
		.references(() => games.id, { onDelete: 'cascade' }),
	rung: integer('rung').notNull().default(0),
	wins: integer('wins').notNull().default(0),
	losses: integer('losses').notNull().default(0),
	defences: integer('defences').notNull().default(0),
	bruises: real('bruises').notNull().default(0),
	bruisesAt: integer('bruises_at').notNull().default(0),
	lastDay: integer('last_day'),
	lastTalk: text('last_talk')
});

export type FighterRow = typeof fighters.$inferSelect;

/**
 * The fight you're in (or your last one), one per life, kept on the server so
 * their next move can't be read: who it is and where they stand on the
 * ladder, the title defences behind you when it started, the money riding on
 * it, when it started (absMinutes), the health you walked in with, the state
 * (JSON FightState) and how many exchanges it holds. `finished` = settled.
 */
export const fights = sqliteTable('fights', {
	gameId: integer('game_id')
		.primaryKey()
		.references(() => games.id, { onDelete: 'cascade' }),
	fighterId: text('fighter_id').notNull(),
	ladderIndex: integer('ladder_index').notNull(),
	defences: integer('defences').notNull().default(0),
	purse: real('purse').notNull(),
	bet: real('bet').notNull().default(0),
	odds: real('odds').notNull(),
	startedAt: integer('started_at').notNull(),
	startHealth: integer('start_health').notNull(),
	exchanges: integer('exchanges').notNull().default(0),
	state: text('state').notNull(),
	finished: integer('finished', { mode: 'boolean' }).notNull().default(false)
});

export type FightRow = typeof fights.$inferSelect;

/**
 * Your life at the office ($lib/game/office.ts), one row per life from the
 * first day you play there: how the floor feels about you, what you've learned
 * of people's tastes in meetings (JSON Known), what you know about them (JSON
 * find ids: `finds` held, `usedFinds` spent), the flags of the small stories
 * and the last events and projects (JSON ids), the project you're on (JSON
 * Project), projects landed and lost, when you last had a tip from upstairs,
 * and the latest thing people talk about. `today` is the shift you're in the
 * middle of (JSON OfficeDay), null when you're not at your desk; `staff` is
 * which character has each role (JSON StaffId → character id); `step` goes
 * up with every change, so a second click on the same moment is refused.
 */
export const officeLife = sqliteTable('office_life', {
	gameId: integer('game_id')
		.primaryKey()
		.references(() => games.id, { onDelete: 'cascade' }),
	team: real('team').notNull(),
	known: text('known').notNull().default('{}'),
	finds: text('finds').notNull().default('[]'),
	usedFinds: text('used_finds').notNull().default('[]'),
	flags: text('flags').notNull().default('[]'),
	recentEvents: text('recent_events').notNull().default('[]'),
	recentProjects: text('recent_projects').notNull().default('[]'),
	project: text('project'),
	landed: integer('landed').notNull().default(0),
	lost: integer('lost').notNull().default(0),
	tipDay: integer('tip_day'),
	tip: text('tip'),
	lastTalk: text('last_talk'),
	lastDay: integer('last_day'),
	today: text('today'),
	staff: text('staff'),
	step: integer('step').notNull().default(0)
});

export type OfficeLife = typeof officeLife.$inferSelect;

/**
 * You as a hacker ($lib/game/hacking.ts, undertow.ts), one row per life from
 * the first time you open Blackout: your handle, the VEIL in your wallet,
 * the software you own (JSON ids) and the one-use kind (JSON id → how many),
 * reputation, hacks done and times traced, the day the leeches have fed up to,
 * and the last mark you hit and when, for the talk on Undertow's board.
 */
export const hackers = sqliteTable('hackers', {
	gameId: integer('game_id')
		.primaryKey()
		.references(() => games.id, { onDelete: 'cascade' }),
	handle: text('handle').notNull(),
	wallet: real('wallet').notNull().default(0),
	tools: text('tools').notNull().default('[]'),
	supplies: text('supplies').notNull().default('{}'),
	rep: integer('rep').notNull().default(0),
	hacks: integer('hacks').notNull().default(0),
	traced: integer('traced').notNull().default(0),
	fedDay: integer('fed_day').notNull(),
	lastMark: text('last_mark'),
	lastMarkDay: integer('last_mark_day'),
	// The Vault's checkbox: a file is deleted as soon as it's sold (unless it's saved)
	autoDeleteSold: integer('auto_delete_sold', { mode: 'boolean' }).notNull().default(false),
	// Who you've sent bait to, and when it turns out whether they clicked (absolute game minutes)
	baitFor: integer('bait_for'),
	baitDueAt: integer('bait_due_at')
});

export type Hacker = typeof hackers.$inferSelect;

/**
 * The hack you're in, one per life, kept on the server so what you haven't
 * found can't be read: who it's on (a character, or a mark's id), the
 * contract it's for, when you connected (real time, ms: the trace runs on it)
 * and the state (JSON HackState). Row gone = no hack under way.
 */
export const hackSessions = sqliteTable('hack_sessions', {
	gameId: integer('game_id')
		.primaryKey()
		.references(() => games.id, { onDelete: 'cascade' }),
	characterId: integer('character_id').references(() => characters.id, { onDelete: 'cascade' }),
	markId: text('mark_id'),
	contractId: integer('contract_id'),
	startedAt: integer('started_at').notNull(),
	state: text('state').notNull()
});

export type HackSession = typeof hackSessions.$inferSelect;

/**
 * The openings Blackout's scanner has found ($lib/game/hackOpenings.ts), one
 * row per slot of the scanner: who (a character, or a mark's id), what slip
 * let you in, and from when to when (absolute game minutes). The next one is
 * written when one closes, so it can be still to come. `slot` -1 is the one
 * your bait made; paid jobs have theirs worked out, not stored. `named` =
 * the scanner can tell who it is.
 */
export const hackOpenings = sqliteTable(
	'hack_openings',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		slot: integer('slot').notNull(),
		characterId: integer('character_id').references(() => characters.id, { onDelete: 'cascade' }),
		markId: text('mark_id'),
		slip: text('slip').notNull(),
		placeId: text('place_id'),
		named: integer('named', { mode: 'boolean' }).notNull().default(false),
		opensAt: integer('opens_at').notNull(),
		closesAt: integer('closes_at').notNull()
	},
	(t) => [uniqueIndex('hack_openings_game_slot').on(t.gameId, t.slot)]
);

export type HackOpening = typeof hackOpenings.$inferSelect;

/**
 * Who you've hacked in a life, one row per target (`key`: "c:<character id>"
 * or "m:<mark id>"): the day it opens up again, what you've taken this week
 * (`takenWeek`), and for a character the day they noticed, what went missing,
 * and whether they know it was you.
 */
export const hackTargets = sqliteTable(
	'hack_targets',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		key: text('key').notNull(),
		characterId: integer('character_id').references(() => characters.id, { onDelete: 'cascade' }),
		openDay: integer('open_day').notNull(),
		taken: real('taken').notNull().default(0),
		takenWeek: integer('taken_week').notNull().default(0),
		noticedDay: integer('noticed_day'),
		lost: real('lost').notNull().default(0),
		knowsYou: integer('knows_you', { mode: 'boolean' }).notNull().default(false)
	},
	(t) => [uniqueIndex('hack_targets_game_key').on(t.gameId, t.key)]
);

export type HackTargetRow = typeof hackTargets.$inferSelect;

/**
 * What you've stolen, in Blackout's Vault: a character's private files
 * ('secret', written by the Content LLM: `pending` until it's done), data
 * dumps, a mark's papers, and tips bought on Undertow. `secret` is the point
 * of it in a line; `value` is what a broker pays before the day's demand.
 * `state` is what you did with it.
 */
export const hackFiles = sqliteTable('hack_files', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	gameId: integer('game_id')
		.notNull()
		.references(() => games.id, { onDelete: 'cascade' }),
	kind: text('kind').$type<'secret' | 'dump' | 'paper' | 'tip'>().notNull(),
	characterId: integer('character_id').references(() => characters.id, { onDelete: 'cascade' }),
	markId: text('mark_id'),
	// Which file of theirs it is (hacking.ts PERSONAL_FILES), for the writer
	fileId: text('file_id'),
	title: text('title').notNull(),
	body: text('body').notNull().default(''),
	secret: text('secret').notNull().default(''),
	// A stolen photo ('photo'): where its picture is, null when it couldn't be made
	image: text('image'),
	value: real('value').notNull().default(0),
	pending: integer('pending', { mode: 'boolean' }).notNull().default(false),
	// When your computer is done decrypting it, in absolute game minutes
	readyAt: integer('ready_at').notNull().default(0),
	state: text('state').$type<'kept' | 'sold' | 'leaked' | 'paid' | 'refused'>().notNull().default('kept'),
	stateDay: integer('state_day'),
	// Put away in the Vault's Saved list: a secret is only true while its row exists
	saved: integer('saved', { mode: 'boolean' }).notNull().default(false),
	day: integer('day').notNull(),
	hour: integer('hour').notNull(),
	minute: integer('minute').notNull()
});

export type HackFile = typeof hackFiles.$inferSelect;

// Leeches on people's bank accounts: what each brings in a day (VEIL), since
// when, and what it has made. Found = row gone.
export const hackLeeches = sqliteTable(
	'hack_leeches',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		key: text('key').notNull(),
		characterId: integer('character_id').references(() => characters.id, { onDelete: 'cascade' }),
		daily: real('daily').notNull(),
		sinceDay: integer('since_day').notNull(),
		earned: real('earned').notNull().default(0)
	},
	(t) => [uniqueIndex('hack_leeches_game_key').on(t.gameId, t.key)]
);

export type HackLeech = typeof hackLeeches.$inferSelect;

// Jobs you've taken on Undertow (undertow.ts jobOffers), as they were offered.
export const hackContracts = sqliteTable(
	'hack_contracts',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		offerId: text('offer_id').notNull(),
		characterId: integer('character_id').references(() => characters.id, { onDelete: 'cascade' }),
		markId: text('mark_id'),
		client: text('client').notNull(),
		target: text('target').notNull(),
		tier: integer('tier').notNull(),
		brief: text('brief').notNull(),
		file: text('file').notNull(),
		after: text('after').notNull(),
		reward: real('reward').notNull(),
		dueDay: integer('due_day').notNull(),
		state: text('state').$type<'open' | 'done' | 'expired'>().notNull().default('open')
	},
	(t) => [uniqueIndex('hack_contracts_game_offer').on(t.gameId, t.offerId)]
);

export type HackContract = typeof hackContracts.$inferSelect;

/**
 * What's on its way from Undertow: a parcel left at `locationId` (`readyAt`,
 * absMinutes), or cash coming out of a slow wash ('wash', `amount` dollars).
 * `ripoff` = it was never sent, which you find out when it should have come.
 */
export const undertowOrders = sqliteTable('undertow_orders', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	gameId: integer('game_id')
		.notNull()
		.references(() => games.id, { onDelete: 'cascade' }),
	listingId: text('listing_id').notNull(),
	amount: real('amount').notNull().default(0),
	locationId: text('location_id'),
	readyAt: integer('ready_at').notNull(),
	ripoff: integer('ripoff', { mode: 'boolean' }).notNull().default(false),
	state: text('state').$type<'coming' | 'ready' | 'done' | 'lost'>().notNull().default('coming')
});

export type UndertowOrder = typeof undertowOrders.$inferSelect;

/**
 * Your drop shipping shop on Middleman (dropship.ts), one per life: its stars
 * (an average over the latest reviews), the shady suppliers you've met
 * (`contacts`, JSON ids) and samples you've ordered (JSON, "product:supplier"
 * → the day it's here). `nextDay` is the first day not settled yet. Until
 * `frozenUntil` nothing sells: 'stars' (taken down) or 'seized'.
 */
export const shops = sqliteTable('shops', {
	gameId: integer('game_id')
		.primaryKey()
		.references(() => games.id, { onDelete: 'cascade' }),
	name: text('name').notNull(),
	openedDay: integer('opened_day').notNull(),
	nextDay: integer('next_day').notNull(),
	rating: real('rating').notNull(),
	reviews: integer('reviews').notNull().default(0),
	sold: integer('sold').notNull().default(0),
	contacts: text('contacts').notNull().default('[]'),
	samples: text('samples').notNull().default('{}'),
	frozenUntil: integer('frozen_until').notNull().default(0),
	frozenWhy: text('frozen_why').$type<'stars' | 'seized'>()
});

export type Shop = typeof shops.$inferSelect;

// What's up on the shop's page: who supplies it, your price, and its ad (null
// until you've made one) with what it's given a day
export const shopListings = sqliteTable(
	'shop_listings',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		productId: text('product_id').notNull(),
		supplierId: text('supplier_id').notNull(),
		price: real('price').notNull(),
		budget: real('budget').notNull().default(0),
		adAudience: text('ad_audience'),
		adAngle: text('ad_angle'),
		adQuality: real('ad_quality').notNull().default(0),
		adDay: integer('ad_day').notNull().default(0),
		listedDay: integer('listed_day').notNull()
	},
	(t) => [uniqueIndex('shop_listings_game_product').on(t.gameId, t.productId)]
);

export type ShopListing = typeof shopListings.$inferSelect;

/**
 * A product's day in the shop, kept after it's taken down. `takings` (after
 * the fee and refunds) are held until `payDay`; 'seized' = you never got them.
 * `goods` went to the supplier, in VEIL if `veil`. `cancelled` orders are ones
 * you couldn't pay the supplier for.
 */
export const shopDays = sqliteTable(
	'shop_days',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		productId: text('product_id').notNull(),
		day: integer('day').notNull(),
		visitors: integer('visitors').notNull(),
		orders: integer('orders').notNull(),
		cancelled: integer('cancelled').notNull(),
		returned: integer('returned').notNull(),
		takings: real('takings').notNull(),
		goods: real('goods').notNull(),
		veil: integer('veil', { mode: 'boolean' }).notNull(),
		ads: real('ads').notNull(),
		payDay: integer('pay_day').notNull(),
		state: text('state').$type<'held' | 'paid' | 'seized'>().notNull().default('held')
	},
	(t) => [uniqueIndex('shop_days_game_product_day').on(t.gameId, t.productId, t.day)]
);

export type ShopDay = typeof shopDays.$inferSelect;

// The shop's reviews, and the customers who write to you (tickets: `ticketId`
// is the authored one, `price` what they paid, `outcome` how it ended)
export const shopMessages = sqliteTable('shop_messages', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	gameId: integer('game_id')
		.notNull()
		.references(() => games.id, { onDelete: 'cascade' }),
	kind: text('kind').$type<'review' | 'ticket'>().notNull(),
	productId: text('product_id').notNull(),
	customer: text('customer').notNull(),
	day: integer('day').notNull(),
	stars: integer('stars'),
	text: text('text').notNull(),
	ticketId: text('ticket_id'),
	price: real('price').notNull().default(0),
	state: text('state').$type<'open' | 'refunded' | 'excused' | 'angry'>(),
	outcome: text('outcome')
});

export type ShopMessage = typeof shopMessages.$inferSelect;

// Your email in a life ($lib/game/mail.ts, mailService): when the next mail
// comes (absMinutes), the last line of the feed that notices were written
// from, and the addresses you've sent to spam (a JSON list).
export const mailboxes = sqliteTable('mailboxes', {
	gameId: integer('game_id')
		.primaryKey()
		.references(() => games.id, { onDelete: 'cascade' }),
	nextAt: integer('next_at').notNull(),
	eventId: integer('event_id').notNull().default(0),
	blocked: text('blocked').notNull().default('[]')
});

// The mails themselves, as they were written. One whose `sentAt` is still to
// come hasn't arrived: that's how an answer gets back to you a day later.
export const mails = sqliteTable(
	'mails',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		// A MAILS or NOTICES id, or what sent it
		mailId: text('mail_id').notNull(),
		fromName: text('from_name').notNull(),
		address: text('address').notNull(),
		subject: text('subject').notNull(),
		body: text('body').notNull(),
		folder: text('folder').$type<'inbox' | 'spam' | 'trash' | 'gone'>().notNull().default('inbox'),
		read: integer('read', { mode: 'boolean' }).notNull().default(false),
		state: text('state')
			.$type<'none' | 'open' | 'accepted' | 'done' | 'declined' | 'expired' | 'missed' | 'reported'>()
			.notNull()
			.default('none'),
		// What it pays, or a phishing fee
		amount: real('amount').notNull().default(0),
		// absMinutes: when it came, when an offer lapses, when a job starts and
		// the last moment to start it
		sentAt: integer('sent_at').notNull(),
		answerBy: integer('answer_by'),
		startAt: integer('start_at'),
		endAt: integer('end_at'),
		// A recruiter's job: "<career id>:<rank>"
		career: text('career'),
		// What happens when it arrives: 'pay' brings `amount`, 'skim' drains your card
		effect: text('effect').$type<'pay' | 'skim'>()
	},
	(t) => [index('mails_game_sent').on(t.gameId, t.sentAt)]
);

export type Mail = typeof mails.$inferSelect;
export type NewMail = typeof mails.$inferInsert;

// The web on the home computer ($lib/game/web.ts, webService): every address
// you've been to in a life, for the history, the bookmarks and what you've found.
export const webVisits = sqliteTable(
	'web_visits',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		address: text('address').notNull(),
		title: text('title').notNull(),
		emoji: text('emoji').notNull(),
		// absMinutes of the first and the latest time
		firstAt: integer('first_at').notNull(),
		lastAt: integer('last_at').notNull(),
		bookmarked: integer('bookmarked', { mode: 'boolean' }).notNull().default(false)
	},
	(t) => [uniqueIndex('web_visits_game_address').on(t.gameId, t.address)]
);

export type WebVisit = typeof webVisits.$inferSelect;

// Pages the Content LLM wrote (sites nobody authored, characters' homepages,
// search results), kept so an address stays the same site.
export const webPages = sqliteTable(
	'web_pages',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		address: text('address').notNull(),
		// Whose homepage it is, if anyone's
		characterId: integer('character_id').references(() => characters.id, { onDelete: 'cascade' }),
		source: text('source').notNull()
	},
	(t) => [uniqueIndex('web_pages_game_address').on(t.gameId, t.address)]
);

export type WebPage = typeof webPages.$inferSelect;

// What's been written on the web's boards and guestbooks, by characters and by
// you (no character). A reply's `parent` is a row's id or `seed:<n>`, a post
// that comes with the site.
export const webPosts = sqliteTable(
	'web_posts',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		board: text('board').notNull(),
		parent: text('parent'),
		characterId: integer('character_id').references(() => characters.id, { onDelete: 'cascade' }),
		subject: text('subject').notNull().default(''),
		content: text('content').notNull().default(''),
		stars: integer('stars'),
		// A review's or a missed connection's place
		locationId: text('location_id'),
		// A missed connection that's about you: never sent to the client
		aboutYou: integer('about_you', { mode: 'boolean' }).notNull().default(false),
		// What came back when you said it was you
		answer: text('answer'),
		// Still being written: not shown yet
		pending: integer('pending', { mode: 'boolean' }).notNull().default(false),
		// absMinutes
		at: integer('at').notNull()
	},
	(t) => [index('web_posts_game_board').on(t.gameId, t.board)]
);

export type WebPost = typeof webPosts.$inferSelect;

// Things you've done on the web, once each: snails found, buttons pressed, a
// rock adopted (its name in `value`), and when the next character posts.
export const webFlags = sqliteTable(
	'web_flags',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		gameId: integer('game_id')
			.notNull()
			.references(() => games.id, { onDelete: 'cascade' }),
		key: text('key').notNull(),
		value: text('value').notNull().default(''),
		at: integer('at').notNull()
	},
	(t) => [uniqueIndex('web_flags_game_key').on(t.gameId, t.key)]
);

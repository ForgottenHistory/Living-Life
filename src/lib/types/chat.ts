/** How "Impersonate" writes your next line. 'impersonate' is the plain one (chat_impersonate). */
export const IMPERSONATE_STYLES = ['impersonate', 'serious', 'sarcastic', 'flirty'] as const;
export type ImpersonateStyle = (typeof IMPERSONATE_STYLES)[number];

export function isImpersonateStyle(value: unknown): value is ImpersonateStyle {
	return typeof value === 'string' && (IMPERSONATE_STYLES as readonly string[]).includes(value);
}

/**
 * Scene actions (ported from Tenants): the narrator describes something, saved
 * as a narrator message. Each has its prompt, `action_<type>.txt`.
 * `look_item` is opened from the World panel, for one thing someone is wearing.
 */
export const SCENE_ACTIONS = ['look_character', 'look_scene', 'explore_scene', 'narrate', 'look_item'] as const;
export type SceneActionType = (typeof SCENE_ACTIONS)[number];

export function isSceneAction(value: unknown): value is SceneActionType {
	return typeof value === 'string' && (SCENE_ACTIONS as readonly string[]).includes(value);
}

/** What `look_item` looks at: whose it is, and the World panel's entry for it. */
export interface ItemContext {
	owner: string;
	itemName: string;
	itemDescription: string;
}

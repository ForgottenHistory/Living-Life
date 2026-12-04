/** How "Impersonate" writes your next line. 'impersonate' is the plain one (chat_impersonate). */
export const IMPERSONATE_STYLES = ['impersonate', 'serious', 'sarcastic', 'flirty'] as const;
export type ImpersonateStyle = (typeof IMPERSONATE_STYLES)[number];

export function isImpersonateStyle(value: unknown): value is ImpersonateStyle {
	return typeof value === 'string' && (IMPERSONATE_STYLES as readonly string[]).includes(value);
}

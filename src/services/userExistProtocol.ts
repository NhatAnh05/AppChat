/** Request/response contract for CHECK_USER_EXIST from chat_API.xlsx. */
export const USER_EXIST_REQUEST_EVENT = 'CHECK_USER_EXIST';
export const USER_EXIST_RESPONSE_EVENT = 'CHECK_USER_EXIST';
/** Older deployment alias documented separately as API 16. */
export const USER_EXIST_LEGACY_REQUEST_EVENT = 'CHAT_CHECK_USER_EXIST';

export function userExistRequestEventCandidates(excelProfile: boolean): string[] {
    return excelProfile
        ? [USER_EXIST_REQUEST_EVENT, USER_EXIST_LEGACY_REQUEST_EVENT]
        : [USER_EXIST_LEGACY_REQUEST_EVENT, USER_EXIST_REQUEST_EVENT];
}

/** Excel specifies CHECK_USER_ONLINE; CHAT_CHECK_USER_ONLINE remains a legacy alias. */
export function userOnlineRequestEventCandidates(excelProfile: boolean): string[] {
    return excelProfile
        ? ['CHECK_USER_ONLINE', 'CHAT_CHECK_USER_ONLINE']
        : ['CHAT_CHECK_USER_ONLINE', 'CHECK_USER_ONLINE'];
}

/** true: exists; false: absent; malformed data must not be accepted as either. */
export function parseUserExistResponse(data: unknown): boolean | null {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    const status = (data as { status?: unknown }).status;
    return typeof status === 'boolean' ? status : null;
}

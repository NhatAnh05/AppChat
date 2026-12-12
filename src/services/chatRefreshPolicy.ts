/**
 * Tần suất thăm dò dự phòng được giữ thấp để tránh spam API và vẽ lại UI liên tục.
 * WebSocket SEND_CHAT vẫn nhận tin realtime; đây không phải độ trễ bắt buộc cho mọi tin.
 */
export const HISTORY_REFRESH_MS = 60_000;
export const PRESENCE_REFRESH_MS = 120_000;

// Refresh membership and contacts, not all message histories.
export const CONTACT_LIST_REFRESH_MS = 30_000;
export const CONTACT_LIST_EVENT_MIN_MS = 5_000;

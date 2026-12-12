/** Only a mounted conversation view can implicitly mark messages read. */
export function visibleConversationId(section: string, selectedId: string | null, notificationsOpen: boolean, settingsOpen: boolean, modalOpen=false): string | null {
  return selectedId && !notificationsOpen && !settingsOpen && !modalOpen && ['Tin nhắn','Nhóm','Yêu thích'].includes(section) ? selectedId : null;
}
export function conversationIsFocused(visibility: string, focused: boolean): boolean {
  return visibility === 'visible' && focused;
}

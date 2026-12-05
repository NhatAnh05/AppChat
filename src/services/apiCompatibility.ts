/** Excel rows 11/12 use the same history event; row 15 has a CHAT_ request prefix.
 * Keep the existing personal/presence profile; room history defaults to Excel. */
export function preferExcelApi(roomHistoryDefault = false): boolean {
  const profile = import.meta.env?.VITE_CHAT_API_PROFILE;
  return profile === 'excel' || (roomHistoryDefault && profile !== 'legacy');
}

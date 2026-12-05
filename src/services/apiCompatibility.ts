/** Default to observed server events. Excel profile is an explicit compatibility option. */
export function preferExcelApi(): boolean {
  return import.meta.env?.VITE_CHAT_API_PROFILE === 'excel';
}

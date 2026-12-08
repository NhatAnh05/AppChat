/** Follow chat_API.xlsx by default; set VITE_CHAT_API_PROFILE=legacy for older aliases. */
export function preferExcelApi(): boolean {
  return import.meta.env?.VITE_CHAT_API_PROFILE !== 'legacy';
}

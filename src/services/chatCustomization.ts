export const themes = {default:'', blue:'#dbeafe', rose:'#fce7f3', violet:'#ede9fe', amber:'#fef3c7'} as const;
export type ChatTheme = keyof typeof themes;
export const quickEmojis = ['👍','❤️','😂','🔥','😊','🎉'];
export type ChatCustomization = { pinned?:boolean; muted?:boolean; nickname?:string; theme?:ChatTheme; emoji?:string; clearedAt?:number };
export type ChatCustomizations = Record<string,ChatCustomization>;
const key=(user:string)=>`lyra:chat-custom:v1:${encodeURIComponent(user)}`;
export function readCustomizations(user:string):ChatCustomizations {try {const raw=JSON.parse(localStorage.getItem(key(user))??'{}');return raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{};}catch{return {};}}
export function saveCustomizations(user:string,value:ChatCustomizations){try{localStorage.setItem(key(user),JSON.stringify(value));}catch{/* in-memory fallback */}}
export function updateCustomization(all:ChatCustomizations,id:string,patch:ChatCustomization):ChatCustomizations{return {...all,[id]:{...all[id],...patch}};}
export function afterClear(at:number,clearedAt?:number){return !clearedAt||Number.isFinite(at)&&at>clearedAt;}

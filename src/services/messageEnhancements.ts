import {parseInteraction} from './messageInteractions.ts';
export function isExpired(content:string, sentAt:number, now:number):boolean {
 const value=parseInteraction(content);
 return value?.kind==='expiring' && Number.isFinite(sentAt) && sentAt>0 && now>=sentAt+value.seconds*1000;
}
export function linkHost(value:string):string {try {const url=new URL(value);return ['https:','http:'].includes(url.protocol)?url.hostname:'Liên kết';}catch{return 'Liên kết';}}

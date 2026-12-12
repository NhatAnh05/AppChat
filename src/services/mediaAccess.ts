import {resolveLocalMediaUrl} from './mediaMessage.ts';
export function ownMediaUrl(value:string):string|null{try{const url=new URL(resolveLocalMediaUrl(value,window.location.origin,false));return url.origin===window.location.origin&&/^\/api\/media\/(local\/)?files\//.test(url.pathname)?url.href:null;}catch{return null;}}

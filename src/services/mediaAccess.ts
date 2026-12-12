import {cloudDeliveryUrl,cloudinaryConfig} from './cloudinaryMedia.ts';
import {isInlineUrl} from './hybridMediaProtocol.ts';
import {resolveLocalMediaUrl} from './mediaMessage.ts';
export function ownMediaUrl(value:string):string|null{if(isInlineUrl(value))return value;const cloud=cloudinaryConfig();if(cloud){const cdn=cloudDeliveryUrl(value,cloud.cloudName);if(cdn)return cdn;}try{const url=new URL(resolveLocalMediaUrl(value,window.location.origin,Boolean(import.meta.env?.DEV && import.meta.env.VITE_LYRA_LOCAL_MEDIA === '1')));return url.origin===window.location.origin&&/^\/api\/media\/(local\/)?files\//.test(url.pathname)?url.href:null;}catch{return null;}}

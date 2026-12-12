export type UserPreferences={theme:'light'|'dark'|'system';accent:string;font:'small'|'normal'|'large';language:'vi'|'en';collapsed:boolean;microphone:string;camera:string};
export const defaults:UserPreferences={theme:'light',accent:'#17877e',font:'normal',language:'vi',collapsed:false,microphone:'',camera:''};
export function readPreferences(user:string):UserPreferences{try{return {...defaults,...JSON.parse(localStorage.getItem('lyra:settings:'+user)||'{}')}}catch{return {...defaults}}}
export function savePreferences(user:string,p:UserPreferences){localStorage.setItem('lyra:settings:'+user,JSON.stringify(p));window.dispatchEvent(new Event('lyra:settings'));}
export function mediaConstraints(user:string,video:boolean):MediaStreamConstraints{const p=readPreferences(user);return {audio:p.microphone?{deviceId:{exact:p.microphone}}:true,video:video?(p.camera?{deviceId:{exact:p.camera}}:true):false};}

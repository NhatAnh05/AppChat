/** Client-side extension over the teacher server's ordinary SEND_CHAT message body.
 * No new WebSocket event is invented. Both clients must use this LyraChat version.
 */
const PREFIX = "LYRA_INTERACT_V1:";
export type ReplyReference = { id: string; sender: string; excerpt: string };
export type ControlKind = "edit" | "recall" | "pin" | "unpin" | "typing" | "delivered" | "seen" | "group-disband";
export type Interaction =
  | {kind: "expiring"; text: string; seconds: number}
  | {kind: "control"; action: ControlKind; targetId: string; text?: string}
  | { kind: "reply"; reply: ReplyReference; text: string }
  | { kind: "reaction"; targetId: string; emoji: string; operation?: "add" | "remove" };

function pack(value: Interaction): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return PREFIX + btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
export function makeReply(text: string, reply: ReplyReference): string {
  return pack({kind: "reply", text: text.trim(), reply: {
    id: reply.id, sender: reply.sender.slice(0, 80), excerpt: reply.excerpt.slice(0, 120),
  }});
}
export function makeReaction(targetId: string, emoji: string, operation?: "add" | "remove"): string {
  return pack({kind: "reaction", targetId, emoji, ...(operation ? {operation} : {})});
}
export function makeControl(action: ControlKind, targetId: string, text?: string): string { return pack({kind:"control",action,targetId,text}); }
export function makeExpiring(text:string, seconds:number):string { if (![30,60,300,3600].includes(seconds)||!text.trim()||text.length>6000) throw new Error("Tin tự biến mất không hợp lệ"); return pack({kind:"expiring",text,seconds}); }
export function parseInteraction(content: string): Interaction | null {
  if (!content.startsWith(PREFIX) || content.length > 18000) return null;
  try {
    const payload = content.slice(PREFIX.length);
    if (!/^[A-Za-z0-9_-]+$/.test(payload)) return null;
    const binary = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    const parsed: unknown = JSON.parse(new TextDecoder("utf-8", {fatal:true}).decode(Uint8Array.from(binary, c => c.charCodeAt(0))));
    if (!parsed || typeof parsed !== "object") return null;
    const value = parsed as Record<string, unknown>;
    if(value.kind === "expiring" && typeof value.text === "string" && value.text.length<=6000 && typeof value.seconds === "number" && [30,60,300,3600].includes(value.seconds)) return {kind:"expiring",text:value.text,seconds:value.seconds};
    if (value.kind === "control" && ["edit","recall","pin","unpin","typing","delivered","seen","group-disband"].includes(String(value.action)) && typeof value.targetId === "string" && value.targetId.length <= 100 && (value.text === undefined || (typeof value.text === "string" && value.text.length <= 6000))) return {kind:"control",action:value.action as ControlKind,targetId:value.targetId,text:value.text as string|undefined};
    if (value.kind === "reaction" && typeof value.targetId === "string" && value.targetId.length <= 100 &&
        typeof value.emoji === "string" && value.emoji.length <= 12 &&
        (value.operation === undefined || value.operation === "add" || value.operation === "remove"))
      return {kind: "reaction", targetId: value.targetId, emoji: value.emoji,
        ...(value.operation ? {operation: value.operation as "add" | "remove"} : {})};
    if (value.kind === "reply" && typeof value.text === "string" && value.text.length <= 6000 && value.reply && typeof value.reply === "object") {
      const reply = value.reply as Record<string, unknown>;
      if (typeof reply.id === "string" && typeof reply.sender === "string" && typeof reply.excerpt === "string" &&
          reply.id.length <= 100 && reply.sender.length <= 80 && reply.excerpt.length <= 120)
        return {kind:"reply", text: value.text, reply: {id:reply.id, sender:reply.sender, excerpt:reply.excerpt}};
    }
  } catch { /* Malformed content should remain ordinary text. */ }
  return null;
}
export function visibleMessageContent(content: string): string {
  const parsed = parseInteraction(content);
  return (parsed?.kind === "reply" || parsed?.kind === "expiring") ? parsed.text : content;
}

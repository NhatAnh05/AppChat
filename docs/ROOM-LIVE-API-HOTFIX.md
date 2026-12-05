# Room history – observed server contract (2026-12-05)

Apply after `LyraChat-Hotfix-Phien-Dang-Nhap-Nhom.zip`. Only changed files; no dependency or lockfile changes.

## Evidence

The supplied Edge WebSocket capture showed `CHAT_PEOPLE_GET_MES` returning `ACTION_NOT_EXIT`, then `GET_ROOM_CHAT_MES` returning `status: success` and `data` with `id`, `name`, `own`, `createTime`, `chatData` (message array), and `userList` (member array). The full message array was not expanded. Tests reconstruct this shape using synthetic values, not a live server connection.

## Changes

- Prefer `GET_ROOM_CHAT_MES` on the first room history request. Keep the Excel event as a compatibility alias and allow the explicit `VITE_CHAT_API_PROFILE=excel` override. Personal history/presence defaults unchanged.
- Normalize `data.chatData` to the existing internal `room.chatMess` and `data.userList` to `room.user`. Keep older shapes and validation for scope, malformed/ambiguous data and duplicate members. Missing history is not an empty page.
- Include the new field names in structural diagnostics; do not log field values. Handle the roster alias when combining independently verified same-room roster data on an optional fallback read.
- The previous session hotfix remains in place. No fabricated send ACK, no automatic resend; successful history enables the existing reconciliation logic. No changes to CREATE_ROOM/JOIN_ROOM contracts (not evidenced by capture), group UI layout, or owner metadata display.

## Verify

Run `npm.cmd test`, `npm.cmd run build`, `npm.cmd run lint` and `npm.cmd audit` in PowerShell. Check `.env.local` / WebStorm environment for `VITE_CHAT_API_PROFILE=excel`; remove that override or use `legacy` for the observed live API. Restart Vite. Open the room, check history/roster, refresh, check a second room, send one message from each of two separate accounts and compare their histories. No need to send repeatedly if ACK is absent. Redact authentication fields before sharing diagnostics.

Local validation: 324/324 Node tests, including 6 new tests; TypeScript and ESLint passed. Production build in Linux blocked by missing Rolldown native binding from the Windows dependency tree. Live server and Edge behavior remain to be checked on Windows. No claim of server ACK support or complete live resolution until verified.

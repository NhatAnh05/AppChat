/** A read started before a confirmed membership mutation is not a safe snapshot. */
export async function readStableContactList<T>(read:()=>Promise<T>,revision:()=>number,assertActive:()=>void):Promise<T> {
  for (;;) {
    assertActive();
    const before=revision();
    const items=await read();
    assertActive();
    if(before===revision())return items;
  }
}

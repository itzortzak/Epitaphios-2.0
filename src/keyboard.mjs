/** Scope character shortcuts to the focused question, without hijacking native controls. */
export function keyboardAction(event,screen,phase){
  if(event.defaultPrevented||event.isComposing||event.ctrlKey||event.altKey||event.metaKey||event.shiftKey||event.repeat)return null;
  const target=event.target;
  if(!target?.closest||target.closest("input,textarea,select,[contenteditable]:not([contenteditable=false])"))return null;
  const inQuestion=target.closest(".question-card");
  const questionFocus=inQuestion&&(target.closest("#screen-title")||target.closest(".option:not(:disabled)"));
  if(screen==="game"&&phase==="presenting"&&questionFocus&&["1","2","3","4"].includes(event.key))return {type:"select",index:Number(event.key)-1};
  if(screen==="game"&&event.key==="Enter"&&inQuestion&&(target.closest("#screen-title")||target.closest('.option[aria-pressed="true"]:not(:disabled)')))return {type:"primary"};
  if(event.key==="Escape"&&target.closest("main")&&["game","plan","progress","results","reports","help"].includes(screen))return {type:"leave"};
  return null;
}

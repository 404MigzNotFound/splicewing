export const $=id=>document.getElementById(id)
export function el(tag,text='',cls=''){
  const node=document.createElement(tag)
  node.textContent=text;node.className=cls;return node
}
export function options(select,values){
  select.replaceChildren()
  for(const [value,label] of (Array.isArray(values)?values.map(v=>[v,v]):Object.entries(values)))select.add(new Option(label,value))
}
export function note(message){
  const node=$('notice')
  node.textContent=message;node.hidden=!message
}
export function safe(fn){
  return async event=>{
    try{await fn(event)}
    catch(err){
      const text=err.name==='AbortError'?'Operation cancelled.':err.message
      if($('edit').open)$('quality').textContent=text
      else if($('utility').open)$('utilityBody').prepend(el('p',text))
      else note(text)
    }
  }
}
export function button(label,fn,cls=''){
  const node=el('button',label,cls);node.type='button';node.onclick=safe(fn);return node
}
export function row(...children){
  const box=el('div','','row');box.append(...children);return box
}
export function line(...children){
  const box=el('div','','line');box.append(...children);return box
}
export function download(blob,name){
  const a=el('a')
  a.href=URL.createObjectURL(blob);a.download=name;a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
let task
export async function busy(title,fn){
  if(task)throw Error('Another task is running.')
  task=new AbortController()
  const dialog=$('busy'),progress=dialog.querySelector('progress')
  const step=(text,percent)=>{
    $('running').textContent=text
    if(percent===undefined)progress.removeAttribute('value')
    else progress.value=percent
  }
  const cancel=()=>{task?.abort();step('Stopping…')}
  $('abort').onclick=cancel
  dialog.oncancel=e=>{e.preventDefault();cancel()}
  $('step').textContent=title
  step('Starting…')
  dialog.showModal()
  try{
    const value=await fn(task.signal,step)
    task.signal.throwIfAborted()
    return value
  }finally{task.abort();dialog.close();task=null}
}
export function modal(title,...children){
  $('utilityTitle').textContent=title
  $('utilityBody').replaceChildren(...children)
  $('dismiss').onclick=()=>$('utility').close()
  if(!$('utility').open)$('utility').showModal()
}
export function field(label,type='text',value='',choices=null){
  const box=el('label',label)
  const input=el(choices?'select':type==='textarea'?'textarea':'input')
  if(choices)options(input,choices)
  else if(type!=='textarea')input.type=type
  if(type==='checkbox'){input.checked=!!value;box.prepend(input);box.className='check'}
  else {input.value=value;box.append(input)}
  return {box,input}
}

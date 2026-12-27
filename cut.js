import {cropControls} from './framing.js'
import {layouts,draftFields,hookChoices,assemble,checks,durationOf,styleFor,templates,effects,looks,words} from './story.js'
import {clock,clamp} from './clips.js'
import {overlaps} from './planner.js'
import {get,put} from './vault.js'
import {$,button,el,options,line,safe,field} from './controls.js'
export const controls=[
  ['format','Format',{vertical:'1080 × 1920',horizontal:'1920 × 1080'}],
  ['look','Caption style',looks],['reveal','Reveal',{word:'One word',phrase:'Highlight word',build:'Build phrase'}],
  ['font','Font',['Arial','Impact','Georgia','Courier New','Anton','Barlow Condensed','Work Sans','Red Hat Mono','Montserrat','Luckiest Guy']],
  ['position','Position',['lower','center','upper','seam']],['offset','Offset (ms)',-5000,5000],
  ['color','Highlight','color'],['series','Series badge','text'],['captions','Show synchronized captions'],['autoEffects','Automatic effects on speech beats'],['headline','On-screen title'],['hold','Show title throughout'],
  ['hookSeconds','Hook duration',.1,30],['cold','Cold open at peak'],
  ['manual','Override automatic crop'],['crop','Position (%)',0,100],['camX','Facecam X (%)',0,100],['camY','Facecam Y (%)',0,100],['camSize','Facecam width (%)',5,100],
  ['motion','Motion',{0:'Off',1:'Subtle',2:'Balanced',3:'Punchy'}],['visual','Visual accents',{off:'Off',frame:'Frame bursts',rays:'Reaction rays'}],
  ['sound','Sound accents',{off:'Off',pop:'Soft pop',hit:'Impact'}],['db','Accent level (dB)',-60,-8],
  ['punch','Rhythmic punch-ins'],['progress','Progress bar'],['pause','Trim pauses over (s) · 0 off',0,10],
  ['loop','Loop ending'],['censor','Swear words',['keep','beep','mute']],['track','Use music'],['volume','Music volume',0,1]
]
export function initEdit(player,save){
  let p,c,original,source,defaults,at,undo,redo,mode,first,around,music,token=0
  let selectedEffect=-1,selection=null,correction=null,drag=null
  const dialog=$('edit')
  const drawSource=cropControls(player,()=>c.style,remember,refresh,()=>paint())
  options($('template'),Object.keys(templates))
  options($('editLayout'),layouts)
  for(const [key,label,kind,max] of controls){
    const type=typeof kind==='number'?'number':typeof kind==='string'?kind:kind?'select':'checkbox'
    const {box,input}=field(label,type,'',type==='select'?kind:null)
    if(type==='number'){input.min=kind;input.max=max;input.step=.01}
    input.dataset.style=key
    $('styleControls').append(box)
  }
  function remember(){
    undo.push(structuredClone({c,cues:p.cues}))
    if(undo.length>30)undo.shift()
    redo.length=0
    $('undo').disabled=false;$('redo').disabled=true
  }
  function history(from,to){
    if(!from.length)return
    to.push(structuredClone({c,cues:p.cues}))
    const item=from.pop();c=item.c;p.cues=item.cues;choose(mode);selectedEffect=-1;refresh()
  }
  $('undo').onclick=()=>history(undo,redo)
  $('redo').onclick=()=>history(redo,undo)
  function tool(name){
    if(name==='design')queueMicrotask(()=>drawSource(at))
    for(const node of dialog.querySelectorAll('[data-tool]')){
      $(node.dataset.tool).hidden=name!==node.dataset.tool
      node.setAttribute('aria-pressed',String(name===node.dataset.tool))
    }
  }
  for(const node of dialog.querySelectorAll('[data-tool]'))node.onclick=()=>tool(node.dataset.tool)
  function updateTime(time){
    at=time;$('scrub').value=at;$('playTime').textContent=clock(at)
    const index=p.cues.findIndex(w=>w.start<=at&&w.end>at)
    for(const word of $('transcript').children)word.classList.toggle('on',Number(word.dataset.cue)===index&&Number(word.dataset.left)<=at&&Number(word.dataset.right)>at)
  }
  async function show(time=at){
    if(!dialog.open)return
    const epoch=++token
    player.stop()
    updateTime(clamp(time,0,p.duration))
    player.resize(c.style.format)
    await player.seek(at)
    if(epoch!==token||!dialog.open)return
    const chain=assemble(p,c)
    const active=chain.find(s=>!s.freeze&&s.start<=at&&s.end>at)
    const elapsed=active?active.offset+at-active.start:Math.max(0,at-c.start)
    player.paint(active||{c},at,elapsed,durationOf(chain),$('original').checked)
    drawSource(at)
    $('trimSummary').textContent=clock(c.start)+' – '+clock(c.end)+' · '+durationOf(chain).toFixed(1)+' s edited'
    $('quality').textContent=durationOf(chain).toFixed(1)+' s · '+(checks(p,c).join(' · ')||'Ready to export')
  }
  const paint=safe(()=>show())
  const jump=safe(()=>show(Number($('scrub').value)))
  $('scrub').oninput=jump
  $('original').onchange=paint
  async function play(from=null){
    if(player.run){player.stop();return}
    const raw=$('original').checked||from!==null
    let chain=assemble(p,c)
    if(raw){
      const start=from??(at>=c.end-.05||at<c.start?c.start:at)
      chain=[{start,end:from===null?c.end:Math.min(p.duration,from+2.5),c,muted:c.muted||p.flags.some(f=>f.mode==='mute')}]
    }else if(at>c.start+.03&&at<c.end-.08){
      const i=chain.findIndex(s=>!s.freeze&&s.start<=at&&s.end>at)
      if(i>=0){chain=chain.slice(i);chain[0]={...chain[0],offset:chain[0].offset+at-chain[0].start,start:at}}
    }
    $('play').textContent='Stop'
    try{await player.play(chain,{raw,onFrame:updateTime});updateTime(c.start)}
    catch(err){if(err.name!=='AbortError')throw err}
    finally{$('play').textContent='Play'}
  }
  $('play').onclick=safe(()=>play())
  function range(start,end=at){
    if(!(start>=0&&end-start>=.04&&end<=p.duration))throw Error('Keep both trim points inside the source.')
    remember();c.start=start;c.end=end;c.peak=clamp(c.peak,start,end);at=start;refresh()
  }
  for(const [id,side,delta] of [['inMinus','start',-.5],['inPlus','start',.5],['outMinus','end',-.5],['outPlus','end',.5]]){
    $(id).onclick=safe(()=>range(side==='start'?clamp(c.start+delta,0,c.end-.04):c.start,side==='end'?clamp(c.end+delta,c.start+.04,p.duration):c.end))
  }
  for(const id of ['trimStart','trimEnd']){
    $(id).oninput=()=>{
      const v=+$(id).value
      $('trimSummary').textContent=clock(id==='trimStart'?v:c.start)+' – '+clock(id==='trimEnd'?v:c.end)
      $('trimBar').style.left=100*Math.min(+$('trimStart').value,+$('trimEnd').value)/p.duration+'%'
      $('trimBar').style.right=100*(1-Math.max(+$('trimStart').value,+$('trimEnd').value)/p.duration)+'%'
    }
    $(id).onchange=safe(()=>range(Math.min(c.end-.04,+$('trimStart').value),Math.max(c.start+.04,+$('trimEnd').value)))
  }
  $('newHook').onclick=()=>{
    const list=hookChoices(p,c)
    if(!list.length)return
    remember();c.hook=list[(list.indexOf(c.hook)+1)%list.length]
    $('hookTip').textContent=list.length>1?'Choose again to cycle options.':'Using the available title.'
    refresh()
  }
  $('markIn').onclick=safe(()=>range(at,c.end))
  $('markOut').onclick=safe(()=>range(c.start,at))
  $('addPart').onclick=()=>{if(p.duration-at>.05){remember();c.parts.push({start:at,end:Math.min(at+5,p.duration)});refresh()}}
  $('template').onchange=()=>{
    remember();c.style={...styleFor($('template').value),format:c.style.format};refresh()
  }
  for(const input of dialog.querySelectorAll('[data-field],[data-style]')){
    const key=input.dataset.field||input.dataset.style
    if(input.type==='text'||input.tagName==='TEXTAREA'){
      // Keep the clicked control in place when a text field loses focus.
      let typing=false
      input.onblur=()=>{typing=false}
      input.oninput=()=>{
        if(!typing){remember();typing=true}
        const target=input.dataset.style?c.style:c
        target[key]=input.value
        if(['title','hook','uploadTitle'].includes(key))titleChoices()
      }
      input.onchange=paint
      continue
    }
    input.onchange=safe(()=>{
      const obj=input.dataset.style?c.style:c
      const value=input.type==='checkbox'?input.checked:typeof obj[key]==='number'?Number(input.value):input.value
      if(!input.checkValidity()||typeof obj[key]==='number'&&!Number.isFinite(value)){input.value=obj[key];return}
      if(key==='start'||key==='end'){
        const old=obj[key];input.value=old
        return range(key==='start'?value:c.start,key==='end'?value:c.end)
      }
      remember()
      obj[key]=value
      if(key==='layout'&&value==='split')obj.position='seam'
      if(key==='layout'&&value!=='split'&&obj.position==='seam')obj.position='lower'
      if(['camX','camY','camSize','crop'].includes(key))obj.manual=true
      if(key==='crop')delete obj.gameX
      refresh()
    })
  }
  function number(value,label,fn,min=0,max=p.duration){
    const n=el('input');n.type='number';n.min=min;n.max=max;n.step='any';n.value=Number(value.toFixed(3))
    n.setAttribute('aria-label',label)
    n.onchange=safe(()=>{
      const v=n.valueAsNumber
      n.value=value
      if(!Number.isFinite(v)||v<min||v>max)throw Error('Check the value for '+label)
      remember();fn(v);refresh()
    })
    return n
  }
  function addEffect(kind,when=at,text=''){
    remember()
    c.effects.push({kind,at:when,text:text||(kind==='Sound'?'pop':kind==='Action label'?'Watch here':'WOW'),length:kind==='Flash'?.15:.75,x:50,y:45})
    selectedEffect=c.effects.length-1
    refresh()
  }
  for(const kind of effects)$('fx').append(button(kind,()=>addEffect(kind)))
  function removeItem(arr,item){return button('×',()=>{remember();arr.splice(arr.indexOf(item),1);refresh()})}
  function showParts(){
    $('effectList').replaceChildren()
    const track=$('effectTrack')
    track.replaceChildren()
    for(const [idx,e] of c.effects.entries()){
      const select=()=>{
        selectedEffect=idx;showParts()
        return show(e.at)
      }
      const marker=button('',select)
      marker.title=e.kind+' · '+clock(e.at)
      marker.setAttribute('aria-label',marker.title)
      marker.style.left=100*clamp((e.at-c.start)/(c.end-c.start),0,.98)+'%'
      marker.style.width=100*clamp(e.length/(c.end-c.start),.015,1)+'%'
      marker.setAttribute('aria-pressed',selectedEffect===idx)
      track.append(marker)
      const entry=line(button(e.kind,select),number(e.at,'Effect time',v=>e.at=v),number(e.length,'Duration',v=>e.length=v,.05,10))
      if(['Pop text','Action label','Sound'].includes(e.kind)){
        const input=el(e.kind==='Sound'?'select':'input')
        if(e.kind==='Sound')options(input,['pop','hit'])
        else input.type='text'
        input.value=e.text;input.setAttribute('aria-label','Effect text or sound')
        input.onchange=()=>{remember();e.text=input.value;paint()}
        entry.append(input)
        if(e.kind!=='Sound')for(const key of ['x','y'])entry.append(number(e[key],key+' position',v=>e[key]=v,0,100))
      }
      entry.classList.toggle('selected',idx===selectedEffect)
      entry.append(removeItem(c.effects,e));$('effectList').append(entry)
    }
    $('parts').replaceChildren()
    for(const list of [c.parts,c.cuts])for(const part of list){
      $('parts').append(line(button(list===c.cuts?'Cut':'Part',()=>show(part.start)),
        number(part.start,'From',v=>part.start=v,0,part.end-.01),number(part.end,'To',v=>part.end=v,part.start+.01),
        button('↑',()=>{const i=list.indexOf(part);if(i>0){remember();list.splice(i,1);list.splice(i-1,0,part);refresh()}}),
        removeItem(list,part)))
    }
  }
  const modes=['Preview','Start','End','Cut','Add part','Pop word','Correct word']
  function clearWords(){
    first=selection=correction=drag=null
    $('selectionTools').hidden=$('wordEditor').hidden=true
    for(const b of $('transcript').children)b.classList.remove('marked')
  }
  function choose(name){
    mode=name;clearWords();$('transcript').classList.toggle('selecting',mode==='Cut')
    $('wordModes').replaceChildren(...modes.map(v=>{
      const b=button(v,()=>choose(v));b.setAttribute('aria-pressed',v===mode);return b
    }))
    $('wordTip').textContent=['Cut','Add part'].includes(mode)?'Select the first and last word, or drag across words. Click crossed-out words to restore the cut.':'Choose a word to '+mode.toLowerCase()+'.'
  }
  const inClip=span=>[c,...c.parts].some(part=>overlaps(part,span))
  function mark(a,b){
    selection={start:Math.min(a.start,b.start),end:Math.max(a.end,b.end)}
    $('selectionTools').hidden=false
    $('cutWords').disabled=!inClip(selection)
    if(!inClip(selection))$('wordTip').textContent='These words are outside the edit. Add them as a part or extend the trim.'
    for(const node of $('transcript').children)node.classList.toggle('marked',overlaps(selection,node.word))
  }
  function applyWords(action){
    if(!selection||action==='Cut'&&!inClip(selection))return
    remember()
    const span={...selection}
    if(action==='Cut')c.cuts.push(span)
    else c.parts.push(span)
    choose(mode);refresh()
  }
  $('cutWords').onclick=()=>applyWords('Cut')
  $('extraWords').onclick=()=>applyWords('Add part')
  $('clearWords').onclick=()=>choose(mode)
  function wordClicked(w){
    if(mode==='Preview')return play(w.start)
    if(mode==='Start')return range(w.start,c.end)
    if(mode==='End')return range(c.start,w.end)
    if(mode==='Pop word'){at=w.start;return addEffect('Pop text',w.start,w.text)}
    if(mode==='Correct word'){
      correction=w
      $('wordEditor').hidden=false
      $('wordText').value=w.text;$('wordText').select()
      return
    }
    if(mode==='Cut'&&c.cuts.some(r=>overlaps(w,r))){
      remember();c.cuts=c.cuts.filter(r=>!overlaps(w,r));choose(mode);refresh();return
    }
    if(!first){first=w;$('wordTip').textContent='From “'+w.text+'” · choose the other endpoint.';mark(w,w);return}
    mark(first,w)
    if(mode==='Cut'&&!inClip(selection)){first=null;return}
    applyWords(mode)
  }
  $('correctWord').onclick=()=>{
    const value=$('wordText').value.trim()
    if(!correction||!value)return
    const cue=correction.cue
    remember()
    const tokens=words([cue]).map(({text,start,end})=>({text,start,end}))
    tokens[correction.slot].text=value
    cue.words=tokens;cue.text=tokens.map(t=>t.text).join(' ')
    choose(mode);refresh()
  }
  $('wordText').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('correctWord').click()}}
  function transcript(){
    const left=Math.max(0,c.start-around),right=c.end+around
    const cues=p.cues.filter(w=>w.end>left&&w.start<right||c.parts.some(part=>overlaps(w,part)))
    const list=$('transcript')
    list.replaceChildren()
    for(const cue of cues){
      for(const [slot,w] of words([cue]).entries()){
        const word={...w,slot,cue}
        const b=button(word.text,()=>wordClicked(word))
        b.word=word
        b.dataset.left=word.start;b.dataset.right=word.end
        b.dataset.cue=p.cues.indexOf(cue)
        b.title=clock(word.start)
        b.onpointerdown=e=>{
          if(e.button!==0||e.pointerType==='touch'&&mode!=='Cut')return
          if(e.pointerType==='touch')e.preventDefault()
          drag={start:word,end:word}
          list.setPointerCapture(e.pointerId)
        }
        if(!inClip(word))b.classList.add('outside')
        if(c.cuts.some(r=>overlaps(r,word)))b.classList.add('cut')
        list.append(b)
      }
    }
    if(!cues.length)list.textContent='No transcript here. Add a caption or transcribe this range in Review.'
    $('subtitles').replaceChildren()
    for(const cue of cues){
      const area=el('textarea');area.rows=2;area.value=cue.text
      area.onchange=()=>{remember();cue.text=area.value;delete cue.words;refresh()}
      $('subtitles').append(line(number(cue.start,'Caption start',v=>{cue.start=v;delete cue.words},0,cue.end-.01),number(cue.end,'Caption end',v=>{cue.end=v;delete cue.words},cue.start+.01),removeItem(p.cues,cue)),area)
    }
  }
  const area=$('transcript')
  area.onpointermove=e=>{
    if(!drag)return
    const hit=document.elementFromPoint(e.clientX,e.clientY)?.word
    if(hit&&hit!==drag.end){
      drag.end=hit
      const span={start:Math.min(hit.start,drag.start.start),end:Math.max(hit.end,drag.start.end)}
      for(const b of area.children)b.classList.toggle('marked',overlaps(span,b.word))
    }
  }
  area.onpointercancel=clearWords
  area.onpointerup=safe(e=>{
    if(!drag)return
    const {start,end}=drag;drag=null
    if(area.hasPointerCapture(e.pointerId))area.releasePointerCapture(e.pointerId)
    if(start===end)return wordClicked(start)
    first=null;mark(start,end)
    if(mode==='Cut'||mode==='Add part')applyWords(mode)
  })
  area.addEventListener('click',e=>{
    // Pointer selection is handled on pointerup. Preserve keyboard activation.
    if(e.detail&&e.target.word&&(e.pointerType!=='touch'||mode==='Cut'))e.stopPropagation()
  },true)
  $('addCue').onclick=()=>{if(p.duration-at>.02){remember();p.cues.push({text:'New caption',start:at,end:Math.min(at+2,p.duration)});refresh()}}
  $('around').onclick=()=>{around+=30;transcript()}
  $('music').onchange=()=>{
    const file=$('music').files[0]
    if(!file)return
    music=file;player.setMusic(file);c.style.track=true;$('musicName').textContent=file.name;refresh()
  }
  function titleChoices(){
    const titles=[c.uploadTitle,c.hook,defaults.title].filter(v=>v&&v!==c.title)
    $('titleIdeas').replaceChildren(...[...new Set(titles)].map(v=>button(v.slice(0,70),()=>{
      remember();c.title=v.slice(0,100);refresh()
    })))
  }
  function refresh(){
    p.cues.sort((a,b)=>a.start-b.start)
    defaults=draftFields(p,c,defaults)
    $('template').value=c.style.template
    $('heightValue').textContent=c.style.panelHeight+'%'
    $('trimStart').max=$('trimEnd').max=p.duration
    $('trimStart').value=c.start;$('trimEnd').value=c.end
    $('trimStart').oninput()
    titleChoices()
    for(const input of dialog.querySelectorAll('[data-field],[data-style]')){
      const value=input.dataset.style?c.style[input.dataset.style]:c[input.dataset.field]
      if(input.type==='checkbox')input.checked=value
      else input.value=value
    }
    $('undo').disabled=!undo.length;$('redo').disabled=!redo.length
    transcript();showParts();paint()
  }
  function stopEditing(){token++;player.stop();player.p=source}
  function close(){stopEditing();dialog.close()}
  dialog.oncancel=stopEditing
  $('cancelEdit').onclick=close
  async function commit(render){
    if(!c.title.trim()||!assemble(p,c).length)throw Error('Add a title and keep at least one playable segment.')
    if(music){c.music=c.id+'-track';await put('media',music,c.music)}
    close()
    await save(original,c,p.cues,render)
  }
  $('saveEdits').onclick=safe(()=>commit(false))
  $('saveExport').onclick=safe(()=>commit(true))
  dialog.onkeydown=safe(e=>{
    if(e.target.matches('input,textarea,select')||e.altKey)return
    const key=e.key.toLowerCase()
    if(e.ctrlKey||e.metaKey){
      if(key==='z'){e.preventDefault();$(e.shiftKey?'redo':'undo').click()}
      return
    }
    if(e.repeat&&!key.startsWith('arrow'))return
    if(key===' '&&e.target.matches('button,summary')&&e.target.matches(':focus-visible')&&e.target.id!=='cancelEdit')return
    const actions={z:'Zoom',s:'Shake',f:'Flash',r:'Replay',p:'Pop text'}
    if(![...Object.keys(actions),'x','i','o','k',' ','delete','arrowleft','arrowright'].includes(key))return
    e.preventDefault()
    if(key.startsWith('arrow'))return show(at+(key==='arrowright'?1:-1)*(e.shiftKey?1:.1))
    if(actions[key])return addEffect(actions[key])
    if(key==='delete'){
      if(c.effects[selectedEffect]){remember();c.effects.splice(selectedEffect,1);selectedEffect=-1;refresh()}
      return
    }
    if(key==='x')return applyWords('Cut')
    $({i:'markIn',o:'markOut',k:'play',' ':'play'}[key]).click()
  })
  return async(project,clip)=>{
    p={...project,cues:structuredClone(project.cues)}
    original=clip;c=structuredClone(clip)
    c.style={...styleFor(c.style.template),...c.style}
    selectedEffect=-1;$('hookTip').textContent=''
    $('faceStatus').textContent='Drag either box or its lower corner. Find facecam can download a local detector from jsDelivr and Google.'
    undo=[];redo=[];music=null;around=3
    const track=c.music?await get('media',c.music):null
    player.setMusic(track);$('music').value='';$('musicName').textContent=track?.name||'Speech lowers music automatically.'
    $('scrub').max=p.duration;at=c.start
    $('original').checked=false;choose('Preview');tool('text')
    source=project;player.p=p;defaults=null
    dialog.showModal();refresh()
  }
}

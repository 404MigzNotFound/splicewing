import {$,options,el,line,row,button,safe,field,note,modal,busy} from './controls.js'
import {api,local,put,get,list,remove} from './vault.js'
import {checks,slots,manilaDay,uid} from './story.js'
import {validate} from './workflow.js'
import {mustMute} from './planner.js'

const when=t=>new Date(t).toLocaleString('en-PH',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Manila'})
const visibility={private:'Private',unlisted:'Unlisted',public:'Public',scheduled:'Scheduled'}
const initial={automatic:false,immediate:0,later:3,titleMode:'title',skip:true,audience:false,daily:5,times:'09:00, 18:00'}
export function publishing({current,runScript,navigate,metadata}){
  let connected=false,autoSettings={...initial},editing=null,previews=[],finished=[],running=false,timer
  let selected=new Set()
  const ids=async()=>new Set((await list('history')).filter(h=>h.video).map(h=>h.clip))
  async function status(){
    connected=local&&(await api('status')).connected
    $('connection').textContent=connected?'YouTube connected':local?'Local edition':'Browser edition'
    $('disconnect').hidden=!connected
    $('connect').disabled=!local||connected
    if(connected)$('consent').hidden=true
    return connected
  }
  $('connect').onclick=safe(async()=>{
    const file=$('oauth').files[0]
    if(!file||file.size>50000)throw Error('Choose the JSON for a Google Desktop OAuth client.')
    const {url}=await api('connect',JSON.parse(await file.text()))
    $('oauth').value=''
    $('consent').href=url;$('consent').hidden=false
    clearInterval(timer)
    let retries=120
    timer=setInterval(safe(async()=>{if(!(--retries)||await status())clearInterval(timer)}),5000)
  })
  $('disconnect').onclick=safe(async()=>{
    await api('disconnect')
    autoSettings.automatic=false;await put('settings',autoSettings,'preferences')
    $('automatic').checked=false
    for(const post of await list('posts'))if(post.auto){post.auto=false;await put('posts',post)}
    clearInterval(timer);await status();note('Disconnected. Pending automatic uploads are paused.')
  })
  async function log(text,extra={}){
    await put('history',{id:uid(),time:Date.now(),text,...extra})
  }
  async function logs(container){
    const entries=(await list('history')).sort((a,b)=>b.time-a.time)
    container.replaceChildren()
    for(const entry of entries.slice(0,60))container.append(el('p',when(entry.time)+' · '+entry.text))
    if(!entries.length)container.append(el('p','No activity yet.'))
  }
  $('logButton').onclick=safe(async()=>{
    const body=el('div');await logs(body);modal('Upload log',body)
  })
  async function makePost(c,project,blob,custom={}){
    const key=c.id
    if((await ids()).has(key))return
    const previous=await get('posts',key)
    if(previous)return previous
    const video=blob||await get('media',c.output)
    if(!video)throw Error('Export the clip before adding it to the calendar.')
    const record={id:key,created:Date.now(),...metadata(c,project),project:project?.name||'',kids:false,privacy:'private',state:'Draft',auto:false,...custom}
    await put('media',video,'post-'+key)
    await put('posts',record)
    return record
  }
  async function add(items,open=false){
    const posts=[]
    for(const c of items){
      const post=await makePost(c,current())
      if(post)posts.push(post)
    }
    dayFilter='';$('filterPosts').value=''
    selected=new Set(posts.map(x=>x.id))
    await navigate('calendar')
    if(open&&posts[0])await edit(posts[0])
    else note(posts.length+' drafts selected. Existing drafts keep their saved details.')
  }
  function freeVideos(){
    previews.forEach(url=>URL.revokeObjectURL(url));previews=[]
  }
  let times=['09:00','18:00'],savedPosts=[],dayFilter='',week=0
  function plannedTimes(){
    if(times.some(v=>!v)||new Set(times).size!==times.length)throw Error('Choose a different time for each slot.')
    return times.join(',')
  }
  function updateSlots(){
    $('slotCount').textContent=times.length+(times.length===1?' post per day':' posts per day')
    $('plusTime').disabled=times.length>=24
    const node=$('slotPreview')
    node.replaceChildren()
    try{
      const data=plannedTimes()
      const dates=slots($('firstDay').value,data,selected.size,Date.now(),savedPosts.filter(p=>p.release&&!selected.has(p.id)).map(p=>p.release))
      if(!dates.length){node.textContent='Select drafts to preview their release dates.';return}
      let i=0
      for(const id of selected){
        const record=savedPosts.find(p=>p.id===id)
        if(!record)continue
        node.append(el('span',when(dates[i++])+' · '+record.title))
      }
    }catch(e){node.textContent=e.message}
  }
  function renderTimes(){
    const box=$('slotEditor')
    box.replaceChildren()
    times.forEach((value,i)=>{
      const ui=field('Release time '+(i+1),'time',value)
      ui.input.oninput=()=>{times[i]=ui.input.value;updateSlots()}
      const removeSlot=button('Remove',()=>{times.splice(i,1);renderTimes()})
      removeSlot.setAttribute('aria-label','Remove time '+(i+1))
      removeSlot.disabled=times.length===1
      box.append(line(ui.box,removeSlot))
    })
    updateSlots()
  }
  $('firstDay').onchange=updateSlots
  $('plusTime').onclick=()=>{
    for(let i=0;i<24;i++){
      const value=String((21+i)%24).padStart(2,'0')+':00'
      if(!times.includes(value)){times.push(value);break}
    }
    renderTimes()
  }
  function weekView(data){
    const box=$('week')
    box.replaceChildren()
    const start=Date.now()+7*86400000*week
    for(let i=0;i<7;i++){
      const stamp=start+86400000*i
      const day=manilaDay(stamp)
      const count=data.filter(item=>item.release&&manilaDay(Date.parse(item.release))===day).length
      const b=button('',async()=>{
        dayFilter=dayFilter===day?'':day
        if(dayFilter)$('firstDay').value=day
        await calendar()
      })
      b.append(el('small',new Date(stamp).toLocaleDateString('en-US',{timeZone:'Asia/Manila',weekday:'short'})),el('b',day.slice(-2)),el('span',count?String(count):'·'))
      b.setAttribute('aria-pressed',day===dayFilter)
      b.setAttribute('aria-label',day+' · '+count+' posts')
      b.title=day
      box.append(b)
    }
    $('weekRange').textContent=manilaDay(start)+' – '+manilaDay(start+6*86400000)
  }
  for(const [key,offset] of [['prevWeek',-1],['nextWeek',1],['allDays',0]]){
    $(key).onclick=safe(async()=>{week=offset?week+offset:0;dayFilter='';await calendar()})
  }
  $('addEvery').onclick=safe(async()=>{
    const added=[]
    for(const {p,c} of finished){
      if(await get('posts',c.id))continue
      const post=await makePost(c,p)
      if(post)added.push(post.id)
    }
    selected=new Set(added)
    $('filterPosts').value='';dayFilter=''
    await calendar();note(added.length+' new private drafts added.')
  })
  async function calendar(){
    freeVideos()
    finished=[]
    const complete=await ids()
    for(const p of await list('projects')){
      for(const c of [...p.clips,...(p.compilations||[])])if(c.output&&!complete.has(c.id))finished.push({c,p})
    }
    $('finished').replaceChildren(new Option('Choose an export',''))
    for(const [i,{c,p}] of finished.entries())$('finished').add(new Option(c.title+' · '+p.name,String(i)))
    savedPosts=await list('posts')
    const count=finished.filter(({c})=>!savedPosts.some(row=>row.id===c.id)).length
    $('addEvery').textContent='Add all '+count+' ready'
    $('addEvery').disabled=!count
    const filters=$('filterPosts')
    for(const option of filters.options){
      const total=savedPosts.filter(p=>!option.value||p.format===option.value).length
      option.textContent=({'':'All',vertical:'Shorts',horizontal:'Main videos'})[option.value]+' ('+total+')'
    }
    const filtered=savedPosts.filter(p=>!filters.value||p.format===filters.value)
    weekView(filtered)
    const posts=filtered.filter(p=>!dayFilter||p.release&&manilaDay(Date.parse(p.release))===dayFilter)
      .sort((a,b)=>(a.release||'z').localeCompare(b.release||'z')||b.created-a.created)
    const visible=new Set(posts.filter(p=>!p.video&&p.state!=='Sending').map(p=>p.id))
    selected=new Set([...selected].filter(id=>visible.has(id)))
    $('posts').replaceChildren()
    function update(){
      updateSlots()
      $('sendPosts').disabled=!selected.size
      $('schedule').disabled=!selected.size
      $('allPosts').checked=!!visible.size&&visible.size===selected.size
      $('sendPosts').textContent='Upload selected ('+selected.size+')'
    }
    for(const p of posts){
      const article=el('article')
      const flag=el('input');flag.type='checkbox';flag.checked=selected.has(p.id);flag.disabled=!!p.video||p.state==='Sending'
      flag.setAttribute('aria-label','Select '+p.title)
      flag.onchange=()=>{if(flag.checked)selected.add(p.id);else selected.delete(p.id);update()}
      const heading=el('h3',p.title)
      const date=el('small',p.release?when(p.release):'Unscheduled')
      const video=el('video');video.controls=true;video.preload='none'
      const blob=await get('media','post-'+p.id)
      if(blob){video.src=URL.createObjectURL(blob);previews.push(video.src)}
      article.append(line(row(flag,el('span',p.state+' · '+visibility[p.privacy],'pill')),date),video,heading,el('p',p.description))
      if(p.video){
        const link=el('a','View on YouTube ↗')
        link.href='https://www.youtube.com/watch?v='+encodeURIComponent(p.video);link.target='_blank';link.rel='noopener'
        article.append(link)
      }else{
        article.append(row(button('Edit details',()=>edit(p)),button('Remove draft',async()=>{
          if(!confirm('Remove this local draft and its release time?'))return
          await remove('posts',p.id);await remove('media','post-'+p.id);await calendar()
        })))
      }
      $('posts').append(article)
    }
    if(!posts.length)$('posts').append(el('p',dayFilter?'Nothing scheduled for this day.':'Add a finished video or export a clip in Review to get started.'))
    $('allPosts').onchange=async()=>{selected=$('allPosts').checked?visible:new Set();await calendar()}
    update()
  }
  $('filterPosts').onchange=safe(calendar)
  $('draft').onclick=safe(async()=>{
    const file=$('external').files[0]
    const chosen=finished[Number($('finished').value)]
    let record
    if(file){
      if(!file.type.startsWith('video/'))throw Error('Choose a finished video.')
      const c={id:uid(),uploadTitle:file.name.replace(/\.\w+$/,'').slice(0,100),description:'',category:'24',tags:'',style:{format:'vertical'}}
      record=await makePost(c,null,file);$('external').value=''
    }else if($('finished').value&&chosen)record=await makePost(chosen.c,chosen.p)
    if(!record)throw Error('Select a finished clip that has not been uploaded.')
    await calendar();await edit(record)
  })
  async function edit(record){
    const form=el('form')
    const specs=[['title','Upload title','text'],['description','Description','textarea'],['tags','Tags','text'],['category','Category ID','text'],
      ['format','Format','select',{vertical:'Shorts',horizontal:'Main video'}],['privacy','Visibility','select',visibility],['kids','Made for kids','checkbox']]
    const values={}
    for(const [key,label,type,choices] of specs){
      const {box,input}=field(label,type,record[key],choices)
      values[key]=input;form.append(box)
    }
    const date=field('Release time in Manila','datetime-local',record.release?new Date(Date.parse(record.release)+28800000).toISOString().slice(0,16):'')
    form.append(date.box)
    const done=button('Save draft',async()=>{
      const next={...record}
      for(const [key,input] of Object.entries(values))next[key]=input.type==='checkbox'?input.checked:input.value.trim()
      if(!next.title||next.title.length>100)throw Error('Enter a title of 1–100 characters.')
      if(next.privacy==='scheduled'&&!date.input.value)throw Error('Set a release time in Manila.')
      next.release=next.privacy==='scheduled'?new Date(date.input.value+':00+08:00').toISOString():null
      next.state='Draft';next.auto=false
      await put('posts',next);$('utility').close();await calendar()
    },'go')
    form.onsubmit=e=>{e.preventDefault();done.click()}
    form.append(done,el('p','Saving a draft pauses any pending automatic upload for this post.'))
    modal('Post details',form)
  }
  async function upload(post,daily=autoSettings.daily){
    if(post.video||(await ids()).has(post.id))return
    const saved=await get('posts',post.id)
    if(!saved||saved.video||saved.state==='Sending')return
    if(post.auto&&(!saved.auto||saved.release!==post.release))return
    const used=(await list('history')).filter(h=>h.video&&manilaDay(h.time)===manilaDay()).length
    if(used>=daily)throw Error('Daily upload limit reached. Remaining drafts are saved.')
    const blob=await get('media','post-'+post.id)
    if(!blob)throw Error('Video unavailable.')
    post.state='Sending';post.auto=false
    await put('posts',post)
    try{
      const intent=await api('ticket',{...post,type:blob.type,confirmed:true})
      const result=intent.video?intent:await api('upload?ticket='+encodeURIComponent(intent.ticket),blob)
      post.video=result.video;post.state='Uploaded'
      await put('posts',post)
      await log(post.title+' · '+(result.visibility||post.privacy),{clip:post.id,video:result.video})
    }catch(e){
      post.state='Check YouTube before retrying';await put('posts',post);await log(post.title+' · '+e.message)
      throw e
    }
  }
  async function send(posts,daily,confirmNow=true){
    if(running)throw Error('An upload is in progress.')
    if(!posts.length)return
    if(!await status())throw Error('Connect YouTube in Automation first.')
    const summary=posts.map(p=>p.title+' · '+visibility[p.privacy]+(p.release?' · '+when(p.release):'')).join('\n')
    if(confirmNow&&!confirm('Send these videos to the connected YouTube channel?\n'+summary))return
    running=true
    try{
      for(const p of posts)await upload(p,daily)
    }finally{
      running=false
      if(!$('calendar').hidden)await calendar()
    }
  }
  async function chosen(){
    const posts=await list('posts')
    return [...selected].map(id=>posts.find(p=>p.id===id)).filter(p=>p&&!p.video&&p.state!=='Sending')
  }
  $('sendPosts').onclick=safe(async()=>send(await chosen()))
  async function schedule(posts,mode,day,times,confirmed=false,daily=autoSettings.daily){
    if(!posts.length)return
    if(mode!=='draft'&&!await status())throw Error('Connect YouTube first or use Save dates only.')
    const occupied=(await list('posts')).filter(p=>p.release&&!posts.some(a=>a.id===p.id)).map(p=>p.release)
    const dates=slots(day,times,posts.length,Date.now(),occupied)
    if(mode!=='draft'&&!confirmed&&!confirm('Authorize YouTube to publish these videos publicly at the following Manila times?\n'+posts.map((p,i)=>p.title+' · '+when(dates[i])).join('\n')))return
    for(const [i,p] of posts.entries()){
      Object.assign(p,{release:dates[i],privacy:'scheduled',auto:mode==='later',state:mode==='later'?'Queued':'Draft',daily})
      await put('posts',p)
    }
    if(!$('calendar').hidden&&dates.length){
      week=Math.floor((Date.parse(manilaDay(Date.parse(dates[0]))+'T12:00:00Z')-Date.parse(manilaDay()+'T12:00:00Z'))/604800000)
      dayFilter=''
    }
    if(mode==='now')await send(posts,daily,false)
    if(!$('calendar').hidden)await calendar()
  }
  $('schedule').onclick=safe(async()=>schedule(await chosen(),$('timing').value,$('firstDay').value,plannedTimes()))
  $('saveAuto').onclick=safe(async()=>{
    const next={}
    for(const [key,value] of Object.entries(initial)){
      const input=$(key)
      if(!input.checkValidity())throw Error('Check the limits and release times.')
      next[key]=typeof value==='boolean'?input.checked:typeof value==='number'?input.valueAsNumber:input.value
      if(typeof value==='number'&&!Number.isFinite(next[key]))throw Error('Enter each limit.')
    }
    slots(manilaDay(),next.times,1)
    if(next.automatic){
      if(!await status())throw Error('Connect a YouTube channel before enabling auto-post.')
      if(!confirm('Authorize every new batch to publish up to '+next.immediate+' videos publicly now and schedule up to '+next.later+' more for public release at '+next.times+' Manila time?'))return
    }
    autoSettings=next;await put('settings',next,'preferences');note('Posting preferences saved.')
  })
  async function auto(items){
    const settings=autoSettings
    if(!settings.automatic||!connected)return
    const clips=items.filter(c=>!settings.skip||(!checks(current(),c).length&&!c.muted&&!mustMute(c,current().flags))).sort((a,b)=>b.score-a.score)
    const posts=[]
    for(const c of clips.slice(0,settings.immediate+settings.later)){
      if(await get('posts',c.id))continue
      const title=settings.titleMode==='hook'?(c.hook+' ✨ #Shorts').slice(0,100):c.uploadTitle
      const post=await makePost(c,current(),null,{title,kids:settings.audience,privacy:posts.length<settings.immediate?'public':'scheduled'})
      if(post)posts.push(post)
    }
    await schedule(posts.slice(settings.immediate),'later',manilaDay(),settings.times,true,settings.daily)
    await send(posts.slice(0,settings.immediate),settings.daily,false)
  }
  async function submit(items,script){
    const posts=[]
    for(const c of items){
      if(await get('posts',c.id))continue
      const post=await makePost(c,current(),null,{kids:script.kids,privacy:script.posting})
      if(post)posts.push(post)
    }
    if(script.posting==='scheduled')await schedule(posts,'now',manilaDay(),autoSettings.times,true,script.daily)
    else await send(posts,script.daily,false)
  }
  function values(){
    return Object.fromEntries([...$('settings').elements].filter(x=>x.name).map(input=>[input.name,input.type==='checkbox'?input.checked:input.value]))
  }
  function fill(values){
    for(const input of $('settings').elements){
      if(!input.name)continue
      if(input.type==='checkbox')input.checked=!!values[input.name]
      else input.value=values[input.name]??({provider:'local',layout:'template'}[input.name]||'')
    }
  }
  $('settings').onsubmit=e=>e.preventDefault()
  $('scriptMode').onchange=safe(()=>{
    if($('scriptMode').checked)$('jsonScript').value=JSON.stringify(validate(values()),null,2)
    else{
      try{fill(validate(JSON.parse($('jsonScript').value)))}
      catch(e){$('scriptMode').checked=true;throw e}
    }
    $('settings').hidden=$('scriptMode').checked
    $('jsonScript').hidden=!$('scriptMode').checked
  })
  async function saveScript(){
    const data=validate($('scriptMode').checked?JSON.parse($('jsonScript').value):values())
    const script={...data,id:editing||uid(),active:false}
    await put('scripts',script);editing=null
    await scripts();note('Workflow saved.');return script
  }
  async function run(script,resuming=false){
    if(script.posting!=='files'&&!await status())throw Error('Connect YouTube first or prepare files only.')
    const source=script.url||current()?.name
    if(!source)throw Error('Open a project first.')
    if(!resuming&&!confirm('Run this workflow on '+source+'? Confirm you have permission to use the source. '+(script.posting==='files'?'Prepare files only.':'Upload up to '+script.max+' videos to YouTube · '+visibility[script.posting]+'.')))return
    script.active=script.resume&&script.posting==='files'
    script.projectId=current()?.id
    await put('scripts',script)
    try{
      await busy(script.name,async(signal,step)=>runScript(script,signal,step))
      await log(script.name+' · finished');note('Workflow completed. Review your exports.')
    }catch(e){await log(script.name+' · '+e.message);throw e}
    finally{script.active=false;await put('scripts',script);await scripts()}
  }
  $('saveFlow').onclick=safe(saveScript)
  $('runFlow').onclick=safe(async()=>run(await saveScript()))
  async function scripts(){
    await status()
    const rows=await list('scripts')
    $('scripts').replaceChildren()
    for(const script of rows){
      const update=button('Edit',()=>{
        editing=script.id
        $('scriptMode').checked=false;$('jsonScript').hidden=true;$('settings').hidden=false
        fill(script);note('Editing '+script.name)
      })
      const del=button('Delete',async()=>{if(confirm('Delete this saved script?')){await remove('scripts',script.id);await scripts()}})
      $('scripts').append(line(el('strong',script.name),row(update,button('Run',()=>run(script)),del)))
    }
    if(!rows.length)$('scripts').append(el('p','Save a workflow to run it again.'))
    await logs($('activity'))
  }
  async function resume(){
    for(const script of await list('scripts'))if(script.active&&script.posting==='files'&&(script.url||current()?.id===script.projectId))await run(script,true)
  }
  async function setup(){
    await status()
    autoSettings={...initial,...await get('settings','preferences')}
    for(const [key,value] of Object.entries(autoSettings)){
      if(typeof value==='boolean')$(key).checked=value
      else $(key).value=value
    }
    $('firstDay').value=manilaDay()
    renderTimes()
    if(local)setInterval(safe(async()=>{
      if(running||!connected)return
      const due=(await list('posts')).filter(p=>p.auto&&!p.video&&Date.parse(p.release)-Date.now()<10800000)
      for(const p of due){
        if(Date.parse(p.release)<=Date.now()+60000){p.auto=false;p.state='Missed release · reschedule';await put('posts',p);continue}
        await send([p],p.daily,false)
      }
    }),30000)
  }
  return {setup,calendar,scripts,add,auto,submit,resume}
}

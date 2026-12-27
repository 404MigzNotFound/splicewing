// Media is stored separately so small edits never rewrite a multi-GB file.
let database
function connect(){
  return database??=new Promise((resolve,reject)=>{
    const request=indexedDB.open('splicewing-production-v1',1)
    request.onupgradeneeded=()=>{
      for(const key of ['projects','media','posts','scripts','history','settings'])request.result.createObjectStore(key)
    }
    request.onsuccess=()=>resolve(request.result)
    request.onerror=()=>reject(request.error)
  })
}
async function transaction(table,method,...args){
  const db=await connect()
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(table,['get','getAll'].includes(method)?'readonly':'readwrite')
    const req=tx.objectStore(table)[method](...args)
    tx.oncomplete=()=>resolve(req.result)
    tx.onabort=()=>reject(tx.error||Error('Local storage is full.'))
  })
}
export const get=(table,id)=>transaction(table,'get',id)
export const list=table=>transaction(table,'getAll')
export const put=(table,row,id=row.id)=>transaction(table,'put',row,id)
export const remove=(table,id)=>transaction(table,'delete',id)
export async function saveProject(p,file){
  p.updated=Date.now()
  if(file)await put('media',file,p.id)
  await put('projects',p)
}
export const local=globalThis.location?.hostname==='127.0.0.1'&&globalThis.location.port==='4178'
export async function api(path,body={},signal){
  if(!local)throw Error('Start node server.mjs and open the local edition for this feature.')
  const binary=body instanceof Blob
  const response=await fetch('/studio/'+path,{method:'POST',headers:{'X-Splicewing':'studio','Content-Type':binary?'application/octet-stream':'application/json'},body:binary?body:JSON.stringify(body),signal})
  if(!response.ok)throw Error((await response.json().catch(()=>({}))).error||'The local companion could not finish that step.')
  return response.headers.get('content-type')?.startsWith('video/')?response.blob():response.json()
}

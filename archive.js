// Store media without recompressing. Emit ZIP32 headers and CRCs in
// ascending file order. All archive paths are supplied by the editor.
const table=Array.from({length:256},(_,v)=>{
  for(let j=0;j<8;j++)v=(v>>>1)^((v&1)?0xedb88320:0)
  return v>>>0
})
async function crc32(blob){
  let crc=0xffffffff
  for(let i=0;i<blob.size;i+=1024*1024){
    const bytes=new Uint8Array(await blob.slice(i,i+1024*1024).arrayBuffer())
    for(const b of bytes)crc=table[(crc^b)&255]^(crc>>>8)
  }
  return (crc^0xffffffff)>>>0
}
function fields(...values){
  const bytes=new Uint8Array(values.reduce((n,x)=>n+(Array.isArray(x)?4:2),0))
  const view=new DataView(bytes.buffer)
  let index=0
  for(const value of values){
    if(Array.isArray(value)){view.setUint32(index,value[0],true);index+=4}
    else {view.setUint16(index,value,true);index+=2}
  }
  return bytes
}
export async function archive(files){
  const records=[],directory=[]
  let offset=0,size=0
  for(const {name,blob} of files){
    if(!/^[a-zA-Z0-9._-]+$/.test(name)||offset+blob.size>=0xffff0000)throw Error('Invalid ZIP entry')
    const path=new TextEncoder().encode(name)
    const values=[20,0x800,0,0,33,[await crc32(blob)],[blob.size],[blob.size],path.length,0]
    const header=fields([0x04034b50],...values)
    const central=fields([0x02014b50],20,...values,0,0,0,[0],[offset])
    records.push(header,path,blob)
    directory.push(central,path)
    offset+=header.length+path.length+blob.size
    size+=central.length+path.length
  }
  const footer=fields([0x06054b50],0,0,files.length,files.length,[size],[offset],0)
  return new Blob([...records,...directory,footer],{type:'application/zip'})
}

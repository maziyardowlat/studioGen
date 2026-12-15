// Recover AAC-LC from unfragmented QuickTime files when the video codec
// prevents decodeAudioData from recognizing the container.
export function extractAAC(buffer) {
  const view=new DataView(buffer), bytes=new Uint8Array(buffer);
  const u=i=>view.getUint32(i);
  function boxes([start,end],name) {
    const found=[];
    for(let i=start;i+8<=end;){
      const size=u(i);
      if(size<8 || size>end-i) break;
      if(String.fromCharCode(...bytes.subarray(i+4,i+8))===name) found.push([i+8,i+size]);
      i+=size;
    }
    return found;
  }
  const child=(parent,name)=>boxes(parent,name)[0];
  const movie=child([0,buffer.byteLength],'moov');
  const media=boxes(movie,'trak').map(t=>child(t,'mdia')).find(m=>m && u(child(m,'hdlr')[0]+8)===0x736f756e);
  const table=child(child(media,'minf'),'stbl');
  const offset=name=>child(table,name)[0];
  const config=bytes.subarray(...child(table,'stsd'));
  // Apple's ES descriptor uses a four-byte variable-length size.
  const index=config.findIndex((b,i)=>b===5 && config[i+1]===128 && config[i+2]===128 && config[i+3]===128 && config[i+4]===2);
  if(index<0 || config[index+5]>>3!==2) throw Error('Unsupported audio codec');
  const rate=(config[index+5]&7)*2+(config[index+6]>>7),channels=(config[index+6]>>3)&15;
  const chunks=offset('stco'),map=offset('stsc'),sizes=offset('stsz');
  const count=u(sizes+8);
  if(count>100000 || u(chunks+4)>count) throw Error('Invalid sample table');
  let row=0,n=0,total=0;
  const packets=[];
  for(let i=1;i<=u(chunks+4);i++){
    let pos=u(chunks+4+i*4);
    if(row+1<u(map+4) && i===u(map+20+row*12)) row++;
    const samples=u(map+12+12*row);
    if(n+samples>count) throw Error('Invalid chunk');
    for(let j=0;j<samples;j++,n++){
      const size=u(sizes+4)||u(sizes+12+n*4);
      if(size>8184 || pos+size>bytes.length || total>bytes.length+7*count) throw Error('Invalid AAC packet');
      packets.push(bytes.subarray(pos,pos+size));
      total+=size+7;
      pos+=size;
    }
  }
  if(n!==count) throw Error('Incomplete audio');
  const result=new Uint8Array(total);
  let p=0;
  for(const packet of packets){
    const len=packet.length+7;
    result.set([255,241,64|(rate<<2)|(channels>>2),((channels&3)<<6)|(len>>11),len>>3,((len&7)<<5)|31,252],p);
    result.set(packet,p+7);
    p+=len;
  }
  return result.buffer;
}

import { WORLDS } from './engine.js';
const $=id=>document.getElementById(id);
let database;
function db(){return database||=(new Promise((resolve,reject)=>{const request=indexedDB.open('formant-artwork',1);request.onupgradeneeded=()=>request.result.createObjectStore('images',{keyPath:'id'});request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);}));}
async function readImages(){const database=await db();return new Promise((resolve,reject)=>{const request=database.transaction('images').objectStore('images').getAll();request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});}
async function saveImage(image){const database=await db();return new Promise((resolve,reject)=>{const tx=database.transaction('images','readwrite');tx.objectStore('images').put(image);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);});}
function loadImage(dataURL){return new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(new Error('An artwork image could not be decoded.'));image.src=dataURL;});}
function layeredImage(image){
  const front=document.createElement('canvas');front.width=image.naturalWidth;front.height=image.naturalHeight;const c=front.getContext('2d');c.drawImage(image,0,0);c.globalCompositeOperation='destination-in';
  const mask=c.createLinearGradient(0,0,0,front.height);mask.addColorStop(0,'#0000');mask.addColorStop(.6,'#0000');mask.addColorStop(.9,'#0009');mask.addColorStop(1,'#000f');c.fillStyle=mask;c.fillRect(0,0,front.width,front.height);
  return {base:image,front,generated:true};
}

export class ArtworkLibrary {
  constructor(renderer,canPrepare,onChange){
    this.renderer=renderer;this.canPrepare=canPrepare;this.onChange=onChange;this.records=[];this.config=null;this.generating=false;this.cancelAfterCurrent=false;
    $('artwork-button').addEventListener('click',()=>this.open());$('artwork-generate').addEventListener('click',()=>this.generate());
    $('artwork-cancel').addEventListener('click',()=>{this.cancelAfterCurrent=true;$('artwork-feedback').textContent='The current image will finish and be saved. Remaining images will be skipped.';});
    for(const id of ['artwork-aspect','artwork-quality','artwork-cost'])$(id).addEventListener('change',()=>this.update());
    $('artwork-export').addEventListener('click',()=>this.export());$('artwork-import').addEventListener('change',event=>this.import(event.target.files[0]));
  }
  async restore(){
    try {
      const response=await fetch('/artwork-pack.json');
      if(response.ok){const pack=await response.json();if(pack.format==='formant-artwork'&&Array.isArray(pack.images))this.records=pack.images;}
    } catch { /* Bundled artwork is optional; local saved art remains available. */ }
    try {
      const saved=await readImages();
      for(const record of saved){this.records=this.records.filter(item=>item.id!==record.id);this.records.push(record);}
    } catch { $('artwork-feedback').textContent='Browser storage is unavailable. Download an artwork pack to keep any newly generated images.'; }
    for(const record of this.records){try{await this.apply(record);}catch{this.records=this.records.filter(item=>item.id!==record.id);}}
    this.onChange();
  }
  async apply(record){
    const image=await loadImage(record.dataURL),art=layeredImage(image);
    if(record.aspect==='portrait')this.renderer.portraitArtwork[record.world]=art;
    else{
      this.renderer.artwork[record.world]=art;
      const portrait=this.renderer.portraitArtwork[record.world];
      if(!portrait.generated||portrait.reframed)this.renderer.portraitArtwork[record.world]={...art,reframed:true,focalX:{forest:.5,storm:.5,cosmos:.61,city:.55}[record.world]};
    }
  }
  async open(){
    $('artwork-dialog').showModal();this.update();
    try{const response=await fetch('/api/artwork/config');if(!response.ok)throw new Error();this.config=await response.json();}catch{this.config={configured:false};$('artwork-feedback').textContent='The preparation server is unavailable. Use npm run dev for the local app.';}
    this.update();
  }
  update(){
    const aspect=$('artwork-aspect').value,quality=$('artwork-quality').value;
    const count=this.records.filter(r=>r.aspect===aspect).length;
    $('artwork-readiness').textContent=`${count} of 4 ${aspect} worlds prepared`;
    $('artwork-key-status').textContent=this.config?.configured?'OpenAI key connected securely':'OpenAI key not connected yet';
    $('artwork-key-status').classList.toggle('connected',Boolean(this.config?.configured));
    $('artwork-setup').hidden=Boolean(this.config?.configured);
    const price=(this.config?.outputPrices?.[quality]||(quality==='high'?.165:.041))*4;
    $('artwork-estimate').textContent=`Estimated image output: US$${price.toFixed(3)} for 4 images, plus prompt tokens. Prices checked October 11, 2026.`;
    $('artwork-generate').textContent=this.generating?'Preparing your worlds…':`Generate 4 ${aspect} worlds`;
    $('artwork-generate').disabled=this.generating||!this.config?.configured||!$('artwork-cost').checked||!this.canPrepare();
    $('artwork-session-hint').hidden=this.canPrepare();
    $('artwork-cancel').hidden=!this.generating;
    $('artwork-export').disabled=!this.records.length||this.generating;
    for(const id of ['artwork-aspect','artwork-quality','artwork-style','artwork-cost','artwork-import'])$(id).disabled=this.generating;
    $('artwork-thumbnails').replaceChildren();
    for(const world of WORLDS){const record=this.records.find(r=>r.world===world.id&&r.aspect===aspect);const div=document.createElement('div');const img=document.createElement('img');img.alt=world.name;img.src=record?.dataURL||document.querySelector(`[data-world="${world.id}"] img`).src;const text=document.createElement('span');text.textContent=world.name;const status=document.createElement('small');status.textContent=record?'AI artwork saved':aspect==='portrait'&&this.renderer.portraitArtwork[world.id].reframed?'Landscape AI · reframed':'Procedural placeholder';div.append(img,text,status);$('artwork-thumbnails').append(div);}
  }
  async generate(){
    if(this.generating||!this.config?.configured||!$('artwork-cost').checked||!this.canPrepare())return;
    this.generating=true;this.cancelAfterCurrent=false;this.update();this.onChange();
    const aspect=$('artwork-aspect').value,quality=$('artwork-quality').value,style=$('artwork-style').value;
    let completed=0;
    try{
      for(const world of WORLDS){
        if(this.cancelAfterCurrent)break;
        $('artwork-feedback').textContent=`Creating ${world.name} · ${completed+1} / 4. This can take a minute or more per image.`;
        // On a shared copy the server wants the invite code entered on the painting page.
        let invite='';try{invite=localStorage.getItem('formant.invite')||'';}catch{}
        const response=await fetch('/api/artwork/generate',{method:'POST',headers:{'Content-Type':'application/json',...(invite?{'X-Formant-Invite':invite}:{})},body:JSON.stringify({world:world.id,aspect,quality,style,costConfirmed:true})});
        const result=await response.json();if(!response.ok)throw new Error(result.error||'Image generation failed.');
        const record={...result,id:`${world.id}:${aspect}`};
        // Save each completed image immediately so a later failure doesn't discard paid work.
        this.records=this.records.filter(r=>r.id!==record.id);this.records.push(record);
        try{await saveImage(record);}catch{await this.apply(record);this.onChange();throw new Error('Artwork was generated, but browser storage is full. Download your artwork pack now to keep it.');}
        await this.apply(record);completed++;this.update();this.onChange();
      }
      $('artwork-feedback').textContent=this.cancelAfterCurrent?`${completed} image${completed===1?'':'s'} saved. Remaining images were skipped.`:'All four AI worlds are saved and ready to perform. No more API calls are needed for live playback.';
    }catch(error){$('artwork-feedback').textContent=error.message;}
    finally{this.generating=false;$('artwork-cost').checked=false;this.update();this.onChange();}
  }
  export(){
    if(!this.records.length)return;const blob=new Blob([JSON.stringify({format:'formant-artwork',version:1,images:this.records})],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='formant-artwork-pack.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
  }
  async import(file){
    if(!file||this.generating)return;
    if(!this.canPrepare()){$('artwork-feedback').textContent='Stop your session before loading an artwork pack.';return;}
    try{
      if(file.size>100*1024*1024)throw new Error('This artwork pack is too large (maximum 100 MB).');
      const pack=JSON.parse(await file.text());if(pack.format!=='formant-artwork'||pack.version!==1||!Array.isArray(pack.images)||pack.images.length>8)throw new Error('Choose a valid Formant artwork pack.');
      for(const record of pack.images){if(!WORLDS.some(w=>w.id===record.world)||!['landscape','portrait'].includes(record.aspect)||typeof record.dataURL!=='string'||!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(record.dataURL))throw new Error('An image in this pack is invalid.');}
      for(const item of pack.images){const record={...item,id:`${item.world}:${item.aspect}`};await this.apply(record);await saveImage(record);this.records=this.records.filter(r=>r.id!==record.id);this.records.push(record);}
      $('artwork-feedback').textContent='Your prepared artwork is loaded. No API calls were made.';this.onChange();
    }catch(error){$('artwork-feedback').textContent=error.message;}finally{$('artwork-import').value='';this.update();}
  }
}

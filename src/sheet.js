// The piano score on the page. Verovio, downloaded on first use like Basic Pitch, engraves the
// MusicXML from musicxml.js as one long page that follows playback: the notes sounding light up
// and scroll into view, and tapping a note seeks there. Print lays it out on A4 pages.
import {quartersAt,secondsAt} from './score.js';

const VEROVIO='https://cdn.jsdelivr.net/npm/verovio@6.4.1/dist/';
let toolkit;
function loadToolkit(){
  toolkit??=Promise.all([import(VEROVIO+'verovio-module.mjs'),import(VEROVIO+'verovio.mjs')])
    .then(async([{default:create},{VerovioToolkit}])=>new VerovioToolkit(await create()))
    .catch(e=>{toolkit=null;throw e});
  return toolkit;
}
const SCREEN={scale:38,breaks:'auto',adjustPageHeight:true,pageHeight:60000,pageMarginTop:40,pageMarginBottom:40,
  pageMarginLeft:40,pageMarginRight:40,font:'Leland',header:'auto',footer:'none',spacingSystem:14,svgViewBox:false};

export function createSheet(paper,{onSeek=()=>{},status=()=>{}}={}){
  let tk=null,xml='',score=null,onsets=[],quarterOf=new Map(),lit=[],shownWidth=0,version=0;
  // Every attack in the engraving: where it falls in quarter notes and the notes it starts.
  function index(){
    onsets=[];quarterOf=new Map();
    for(const entry of tk.renderToTimemap({includeMeasures:false})){
      if(!entry.on?.length)continue;
      onsets.push({q:entry.qstamp,ids:entry.on});
      for(const id of entry.on)quarterOf.set(id,entry.qstamp);
    }
  }
  function draw(){
    const width=Math.max(480,paper.clientWidth-8);
    tk.setOptions({...SCREEN,pageWidth:Math.round(width*100/SCREEN.scale)});
    tk.loadData(xml);
    paper.innerHTML=tk.renderToSVG(1);
    shownWidth=width;lit=[];
    index();
  }
  async function show(nextXml,nextScore){
    const run=++version;
    xml=nextXml;score=nextScore;
    if(!tk){
      status('Loading the engraver (Verovio, about 3 MB)…');
      try{tk=await loadToolkit()}
      catch{if(run===version)status('The engraver could not load. MusicXML ↓ still saves the score for MuseScore, Sibelius or Dorico.');return false}
    }
    if(run!==version)return false;
    draw();
    return true;
  }
  paper.addEventListener('click',e=>{
    const note=e.target.closest?.('g.note,g.chord');
    if(!note || !score)return;
    const ids=[note.id,...[...note.querySelectorAll('g.note')].map(n=>n.id)];
    const q=ids.map(id=>quarterOf.get(id)).find(x=>x!==undefined);
    if(q!==undefined)onSeek(Math.max(0,secondsAt(score,q)));
  });
  let resizeTimer;
  addEventListener('resize',()=>{
    clearTimeout(resizeTimer);
    resizeTimer=setTimeout(()=>{if(tk && xml && Math.abs(paper.clientWidth-8-shownWidth)>40)draw()},250);
  });
  // Light the attack sounding at t and keep it in view.
  function follow(t,{scroll=true}={}){
    if(!score || !onsets.length)return;
    const q=quartersAt(score,t)+1e-3;
    let lo=0,hi=onsets.length-1,at=-1;
    while(lo<=hi){const mid=(lo+hi)>>1;if(onsets[mid].q<=q){at=mid;lo=mid+1}else hi=mid-1}
    const ids=at>=0?onsets[at].ids:[];
    if(ids.join()===lit.join())return;
    for(const id of lit)paper.querySelector('#'+CSS.escape(id))?.classList.remove('playing');
    lit=ids;
    let first=null;
    for(const id of ids){const g=paper.querySelector('#'+CSS.escape(id));g?.classList.add('playing');first??=g}
    if(scroll && first){
      const box=paper.getBoundingClientRect(),r=first.getBoundingClientRect();
      if(r.top<box.top+20 || r.bottom>box.bottom-20)paper.scrollTop+=r.top-box.top-box.height*.3;
    }
  }
  // A4 pages in a frame of their own, printed (or saved as PDF) from there.
  function print(title){
    if(!tk || !xml)return;
    tk.setOptions({...SCREEN,adjustPageHeight:false,pageWidth:2100,pageHeight:2970,pageMarginTop:100,pageMarginBottom:100,pageMarginLeft:110,pageMarginRight:110,scale:100,svgViewBox:true});
    tk.loadData(xml);
    const pages=Array.from({length:tk.getPageCount()},(_,i)=>tk.renderToSVG(i+1));
    draw();
    const frame=document.createElement('iframe');
    frame.style.cssText='position:fixed;width:0;height:0;border:0;right:0;bottom:0';
    document.body.append(frame);
    const doc=frame.contentDocument;
    doc.open();
    doc.write('<!doctype html><title>'+String(title).replace(/[<&]/g,'')+'</title><style>@page{size:A4;margin:0}body{margin:0}'+
      '.page{width:210mm;height:297mm;page-break-after:always;overflow:hidden}.page svg{width:210mm;height:297mm}</style>'+
      pages.map(p=>'<div class="page">'+p+'</div>').join(''));
    doc.close();
    setTimeout(()=>{frame.contentWindow.focus();frame.contentWindow.print();setTimeout(()=>frame.remove(),60000)},300);
  }
  return {show,follow,print,get ready(){return Boolean(tk && xml)}};
}

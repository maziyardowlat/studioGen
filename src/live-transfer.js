// Transfer the selected File only to the same-origin window opened by this button.
export function liveTransfer(stopPlayback){
  const button=document.getElementById('open-live');
  let recording,child;
  button.onclick=()=>{
    if(!recording)return;
    stopPlayback();
    child=window.open('/live.html#recording','_blank');
    if(!child)button.textContent='Allow pop-ups to open Live';
  };
  window.addEventListener('message',event=>{
    if(child && event.source===child && event.origin===location.origin &&
        event.data==='formant-ready' && recording){
      child.postMessage({recording},location.origin);
      child=null;
    }
  });
  return file=>{
    recording=file instanceof File?file:null;
    button.hidden=!recording || location.protocol==='file:';
  };
}

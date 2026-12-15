// Renders the high-gain rig away from the page, so playback controls stay responsive.
import {renderRig} from './amp.js';
self.onmessage=({data})=>{
  try{
    const [left,right]=renderRig(data.performance,data.seconds,data.options);
    self.postMessage({id:data.id,left,right},[left.buffer,right.buffer]);
  }catch(error){self.postMessage({id:data.id,error:String(error?.message||error)})}
};

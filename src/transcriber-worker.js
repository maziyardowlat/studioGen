// One recording's notes, heard away from the page. Each transcription gets a worker of its own,
// ended when it is done: its model's TensorFlow.js never meets the other model's, and the GPU
// memory it used is given back.
import {runModel} from './note-models.js';
// Basic Pitch's bundle looks for window; a worker's global stands in for it.
self.window??=self;
self.onmessage=async({data:{model,audio}})=>{
  try{
    const notes=await runModel(model,audio,p=>self.postMessage({progress:p}));
    self.postMessage({notes});
  }catch(error){self.postMessage({error:String(error?.message||error)})}
};

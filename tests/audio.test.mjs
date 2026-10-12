import test from 'node:test';
import assert from 'node:assert/strict';
import {Microphone,microphoneError} from '../src/audio.js';

test('cancelling while permission is pending releases a subsequently granted microphone',async()=>{
 let grant,stops=0;const permission=new Promise(resolve=>{grant=resolve;});
 const oldWindow=globalThis.window,oldNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 globalThis.window={isSecureContext:true};Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:{getUserMedia:()=>permission}}});
 try{
  const mic=new Microphone(),pending=mic.start();await mic.stop();grant({getTracks:()=>[{stop(){stops++;}}]});
  assert.equal(await pending,false);assert.equal(stops,1);assert.equal(mic.stream,null);assert.equal(mic.analyser,null);
 }finally{if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;if(oldNavigator)Object.defineProperty(globalThis,'navigator',oldNavigator);else delete globalThis.navigator;}
});
test('permission denial leaves the microphone reusable and gives actionable recovery',async()=>{
 const oldWindow=globalThis.window,oldNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 const denied=Object.assign(new Error('denied'),{name:'NotAllowedError'});let calls=0;
 globalThis.window={isSecureContext:true};Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:{getUserMedia:async()=>{calls++;throw denied;}}}});
 try{
  const mic=new Microphone();await assert.rejects(()=>mic.start(),{name:'NotAllowedError'});assert.equal(mic.stream,null);await assert.rejects(()=>mic.start(),{name:'NotAllowedError'});assert.equal(calls,2);assert.match(microphoneError(denied),/allow Microphone/);assert.match(microphoneError(denied),/demo/);
 }finally{if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;if(oldNavigator)Object.defineProperty(globalThis,'navigator',oldNavigator);else delete globalThis.navigator;}
});
test('an insecure origin fails before attempting microphone capture',async()=>{
 const oldWindow=globalThis.window;globalThis.window={isSecureContext:false};
 try{await assert.rejects(()=>new Microphone().start(),/INSECURE/);assert.match(microphoneError(new Error('INSECURE')),/HTTPS or localhost/);}finally{if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;}
});

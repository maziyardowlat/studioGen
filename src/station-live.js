const switches=['drummer','disco','rain','meteors','notes','dim'];
const colors=['purple','blue','green','red','pink','orange','gold','warm','teal','white'];
const grooves=['straight','soft','shuffle','funk'];
const properties={
  ...Object.fromEntries(switches.map(key=>[key,{type:'BOOLEAN'}])),
  reset:{type:'BOOLEAN'}, color:{type:'STRING',enum:colors},
  groove:{type:'STRING',enum:grooves},
  volume:{type:'NUMBER',description:'Drum volume 0 to 1'},
  ships:{type:'INTEGER',description:'Number of flying saucers, 0 to 3'},
  speed:{type:'NUMBER',description:'Visual motion only, 0.45 to 2'}
};

function changeRoom(room,args) {
  if(args.reset===true) room.command('reset');
  for(const key of switches) if(typeof args[key]==='boolean') room.target[key]=Number(args[key]);
  if(colors.includes(args.color)) room.command(args.color);
  if(grooves.includes(args.groove)) room.target.groove=args.groove;
  for(const [key,min,max] of [['volume',0,1],['ships',0,3],['speed',.45,2]]) {
    if(Number.isFinite(args[key])) room.target[key]=Math.min(max,Math.max(min,args[key]));
  }
  return {...room.target};
}

export class StationLive {
  constructor(room,report,changed,ended,director) {
    this.director=director;
    Object.assign(this,{room,report,changed,ended});
    this.playing=new Set();
    this.next=0;
  }
  async connect(getStream) {
    this.audio=new AudioContext({sampleRate:16000,latencyHint:'interactive'});
    await this.audio.resume();
    const response=await fetch('/api/station-token',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
    const data=await response.json().catch(()=>({error:'Gemini Live needs the local Formant server.'}));
    if(!response.ok || !data.token) throw Error(data.error || 'Live authorization failed.');
    if(this.closed) return;
    const stream=await getStream();
    if(this.closed) return;
    if(!stream) throw Error('Start the piano microphone first.');
    const c=this.audio;
    await c.audioWorklet.addModule('/src/station-capture.js');
    if(this.closed) return;
    this.source=c.createMediaStreamSource(stream);
    this.capture=new AudioWorkletNode(c,'station-voice');
    const url='wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=';
    const ws=this.socket=new WebSocket(url+encodeURIComponent(data.token));
    ws.binaryType='arraybuffer';
    this.timer=setTimeout(()=>this.close('Gemini Live timed out. Reconnect to try again.'),16000);
    ws.onopen=()=>this.send({setup:{
      ...(this.director?.heard?{inputAudioTranscription:{}}:{}),
      model:data.model,generationConfig:{responseModalities:['AUDIO']},
      systemInstruction:{parts:[{text:this.director?.instruction ?? 'You are Astra, the playful director of a cartoon space piano lounge. Listen for spoken requests, including natural follow-ups, without needing a wake word. Never respond to music, silence, drums or background sounds. Use change_room for all changes. Use reset for the initial scene. Turn drummer on for accompaniment or groove requests. Keep confirmations to a few quiet words. The local drummer follows piano attacks automatically. You cannot add other instruments. Initial settings: '+JSON.stringify(this.room.target)}]},
      tools:[{functionDeclarations:[{...this.director?.tool ?? {name:'change_room',description:'Read or update the live scene and percussion. Omit unchanged fields. Empty object reads current settings.',parameters:{type:'OBJECT',properties}}}]}]
    }});
    ws.onclose=event=>this.close('Gemini Live disconnected ('+event.code+'). Reconnect when ready.');
    ws.onmessage=event=>{
      if(this.closed) return;
      try { this.receive(JSON.parse(typeof event.data==='string'?event.data:new TextDecoder().decode(event.data))); }
      catch { this.close('Gemini Live returned an unreadable response.'); }
    };
  }
  send(payload) {
    if(this.socket?.readyState===1) this.socket.send(JSON.stringify(payload));
  }
  receive(message) {
    if(message.error) return this.close('Gemini Live rejected the session. Check model access.');
    if(message.setupComplete) {
      clearTimeout(this.timer);
      this.ready=true;
      this.report('Gemini Live listening · speak naturally');
      this.capture.port.onmessage=({data})=>{
        if(this.closed || this.socket.bufferedAmount>64000) return;
        this.send({realtimeInput:{audio:{mimeType:'audio/pcm;rate=16000',data:btoa(String.fromCharCode(...new Uint8Array(data)))}}});
      };
      this.source.connect(this.capture).connect(this.audio.destination);
    }
    if(message.toolCall?.functionCalls?.length) {
      const functionResponses=message.toolCall.functionCalls.map(({id,name,args})=>{
        const response=this.director ? this.director.invoke(name,args||{}) : name==='change_room'?changeRoom(this.room,args||{}):{error:'Unknown action'};
        return {id,name,response};
      });
      this.changed();
      if(!this.director) this.report('Gemini Live · room updated');
      this.send({toolResponse:{functionResponses}});
    }
    const content=message.serverContent;
    if(content?.inputTranscription?.text) this.director?.heard?.(content.inputTranscription.text);
    // Studio commands are confirmed by the mixer after applying the edit.
    if(this.director?.silent) return;
    if(content?.interrupted) this.silence();
    for(const part of content?.modelTurn?.parts||[]) {
      const chunk=part.inlineData;
      if(!chunk?.mimeType?.startsWith('audio/pcm')) continue;
      const pcm=new Int16Array(Uint8Array.from(atob(chunk.data),x=>x.charCodeAt(0)).buffer);
      const c=this.audio, source=c.createBufferSource(), gain=c.createGain();
      source.buffer=c.createBuffer(1,pcm.length,Number(chunk.mimeType.match(/rate=(\d+)/)?.[1]||24000));
      const output=source.buffer.getChannelData(0);
      for(let i=0;i<pcm.length;i++) output[i]=pcm[i]/32768;
      gain.gain.value=.55;
      source.connect(gain).connect(c.destination);
      source.onended=()=>this.playing.delete(source);
      this.playing.add(source);
      this.next=Math.max(c.currentTime+.015,this.next);
      source.start(this.next);
      this.next+=source.buffer.duration;
    }
  }
  silence() {
    for(const source of this.playing) source.stop();
    this.playing.clear();
    this.next=0;
  }
  close(message='Gemini Live off') {
    if(this.closed) return;
    this.closed=true;
    clearTimeout(this.timer);
    this.socket?.close();
    this.source?.disconnect();
    this.capture?.disconnect();
    this.silence();
    this.audio?.close();
    this.ended(message);
  }
}

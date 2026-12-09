// Gemini Live: a new, short-lived token and streaming connection for each take.
const sleep = ms => new Promise(r=>setTimeout(r,ms));
const MAX_SECONDS=120;
// A second pass can revise spelling/script, but never silently erase the raw result.
export function wavBlob(frames) {
  const samples=frames.reduce((n,f)=>n+f.length,0);
  const bytes=new ArrayBuffer(44+samples*2),v=new DataView(bytes);
  const tag=(i,t)=>{for(let n=0;n<t.length;n++)v.setUint8(i+n,t.charCodeAt(n));};
  tag(0,'RIFF');v.setUint32(4,36+samples*2,true);tag(8,'WAVE');tag(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);tag(36,'data');v.setUint32(40,samples*2,true);
  let i=44;for(const frame of frames)for(const sample of frame){const x=Math.max(-1,Math.min(1,sample||0));v.setInt16(i,x<0?x*32768:x*32767,true);i+=2;}
  return new Blob([bytes],{type:'audio/wav'});
}
export function pcmBase64(frame) {
  const bytes=new Uint8Array(frame.length*2), view=new DataView(bytes.buffer);
  for(let i=0;i<frame.length;i++) {const v=Math.max(-1,Math.min(1,frame[i]||0));view.setInt16(i*2,v<0?v*32768:v*32767,true);}
  return btoa(String.fromCharCode(...bytes));
}
export class Recording {
  constructor(language,events){Object.assign(this,{language,events,committed:[],interim:'',frames:[],total:0});}
  async start(sample=false,file=null){
    try {
      this.context=new AudioContext({sampleRate:16000}); await this.context.resume();
      if(this.closed)return;
      if(this.context.sampleRate!==16000) throw Error('This browser could not capture 16 kHz audio. Try Chrome or an uploaded audio file.');
      let pcm;
      if(file||sample){
        this.events.status('Preparing','Decoding audio…');
        const bytes=file?await file.arrayBuffer():await (await fetch('/studio/soundcheck.wav')).arrayBuffer();
        const decoded=await this.context.decodeAudioData(bytes);
        if(decoded.duration>MAX_SECONDS)throw Error('Cloud demo: choose audio up to two minutes. Longer files can use the offline engine.');
        const offline=new OfflineAudioContext(1,Math.max(1,Math.ceil(decoded.duration*16000)),16000);
        const source=offline.createBufferSource();source.buffer=decoded;source.connect(offline.destination);source.start();
        pcm=(await offline.startRendering()).getChannelData(0);
      } else {
        if(!navigator.mediaDevices?.getUserMedia)throw Error('Use HTTPS or localhost and allow microphone access.');
        this.events.status('Preparing','Allow microphone access…');
        const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true}});
        if(this.closed){stream.getTracks().forEach(t=>t.stop());return;}
        this.stream=stream;stream.getTracks().forEach(t=>{t.enabled=false;});
        await this.context.audioWorklet.addModule('/studio/capture-worklet.js');
      }
      if(this.closed)return;
      this.events.status('Preparing','Connecting to Gemini Live…');
      // Initialize the same browser-session cookie used by the archive.
      const init=await fetch('/api/transcripts',{cache:'no-store'});if(!init.ok)throw Error('Could not initialize studio session.');
      const r=await fetch('/api/gemini/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({language:this.language})});
      const info=await r.json().catch(()=>({}));if(!r.ok)throw Error(info.error||'Cloud speech service is unavailable.');
      if(this.closed)return;
      this.pcm=pcm;
      const ws=new WebSocket('wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token='+encodeURIComponent(info.token));
      ws.binaryType='arraybuffer';this.ws=ws;
      this.connectTimer=setTimeout(()=>this.finish('Gemini connection timed out. Try again.'),20000);
      ws.onopen=()=>{if(!this.closed)this.send({setup:info.setup});};
      ws.onmessage=e=>{if(this.closed)return;try{const msg=JSON.parse(typeof e.data==='string'?e.data:new TextDecoder().decode(e.data));this.handle(msg);}catch{this.finish('Unexpected response from Gemini.');}};
      ws.onerror=()=>this.finish('Gemini Live connection failed. Check internet access and API quota.');
      ws.onclose=e=>{if(!this.closed)this.finish('Gemini connection closed ('+e.code+'). Review any partial transcript and try again.');};
    }catch(e){this.finish(e.name==='NotAllowedError'?'Microphone access was declined. Allow access or upload audio.':e.message);}
  }
  send(message){if(this.closed||this.ws?.readyState!==1)return false;this.ws.send(JSON.stringify(message));return true;}
  handle(msg){
    if(msg.error){this.finish('Gemini rejected the request. Check API access and selected language.');return;}
    if(Object.hasOwn(msg,'setupComplete')&&!this.ready){clearTimeout(this.connectTimer);this.ready=true;this.send({realtimeInput:{activityStart:{}}});void this.capture().catch(e=>this.finish(e.message));return;}
    const c=msg.serverContent;if(!c)return;
    if(typeof c.interimInputTranscription?.text==='string'){
      this.interim=c.interimInputTranscription.text;
      this.render();
    }
    if(c.inputTranscription){
      const text=c.inputTranscription.text?.trim() || '';
      if(text) this.committed.push(text);
      else if(this.interim.trim()) this.committed.push(this.interim.trim());
      this.interim='';this.render();
      if(this.ending){clearTimeout(this.finalTimer);this.finalTimer=setTimeout(()=>this.finish(this.committed.length?undefined:'No speech was recognized.',true),2500);}
    }
  }
  render(){this.events.replace([...this.committed,this.interim].filter(Boolean).join(' '));}
  async capture(){
    if(this.pcm){this.events.status('Model test','Streaming audio to Gemini…');for(let i=0;i<this.pcm.length&&!this.closed&&!this.ending;i+=1600){this.receive(this.pcm.subarray(i,i+1600));await sleep(100);}if(!this.closed&&!this.ending)this.end();return;}
    this.source=this.context.createMediaStreamSource(this.stream);this.tap=new AudioWorkletNode(this.context,'spool-capture');const mute=this.context.createGain();mute.gain.value=0;this.source.connect(this.tap).connect(mute).connect(this.context.destination);
    this.tap.port.onmessage=({data})=>{if(this.closed)return;if(data==='end'){this.end();return;}this.receive(data);};
    this.stream.getTracks().forEach(t=>{t.enabled=true;t.onended=()=>this.stop();});this.events.status('Recording','Gemini Live · Microphone on');
  }
  receive(frame){
    if(this.closed||this.ending)return;
    if(this.ws.bufferedAmount>512000){this.finish('Network is too slow. Partial transcript retained.');return;}
    const remaining=MAX_SECONDS*16000-this.total;
    if(remaining<=0){this.stop();return;}
    if(frame.length>remaining)frame=frame.subarray(0,remaining);
    if(this.language==='auto')this.frames.push(new Float32Array(frame));
    this.total+=frame.length;this.events.time(Math.floor(this.total/16000));
    this.events.meter(Math.min(1,9*Math.sqrt(frame.reduce((s,v)=>s+v*v,0)/frame.length)));
    this.send({realtimeInput:{audio:{data:pcmBase64(frame),mimeType:'audio/pcm;rate=16000'}}});
    if(this.total>=MAX_SECONDS*16000&&!this.stopping){this.warning='Two-minute cloud demo limit reached.';this.stop();}
  }
  stop(){if(this.closed||this.stopping)return;this.stopping=true;if(!this.ready){this.finish();return;}this.events.status('Finishing','Waiting for final transcription…');if(this.tap)this.tap.port.postMessage('stop');else this.end();}
  end(){if(this.closed||this.ending)return;this.ending=true;this.events.status('Finishing','Waiting for final transcription…');this.release();this.send({realtimeInput:{activityEnd:{}}});this.finalTimer=setTimeout(()=>this.finish('Final transcription timed out. Review any partial text before saving.',true),15000);}
  release(){this.stream?.getTracks().forEach(t=>{t.onended=null;t.stop();});this.tap?.disconnect();this.source?.disconnect();if(this.context&&this.context.state!=='closed')void this.context.close().catch(()=>{});}
  async finish(message, refine=false){
    if(this.closed)return;
    this.closed=true;clearTimeout(this.connectTimer);clearTimeout(this.finalTimer);this.release();if(this.ws&&this.ws.readyState<2)this.ws.close();this.events.meter(0);
    const raw=[...this.committed,this.interim].filter(Boolean).join(' ').trim();
    let result=raw,notice=message||this.warning;
    try {
      if(refine&&this.language==='auto'&&this.frames.length&&this.total>=1600){
        this.events.status('Finishing','Checking original languages…');
        const r=await fetch('/api/gemini/finalize',{method:'POST',headers:{'Content-Type':'audio/wav'},body:wavBlob(this.frames),signal:AbortSignal.timeout(30000)});
        const data=await r.json();const text=typeof data.text==='string'?data.text.trim():'';
        // Refuse conspicuously truncated or bloated revisions; different scripts can change length.
        const count=t=>[...t.replace(/[^\p{L}\p{N}]/gu,'')].length;
        if(!r.ok||!text||(count(raw)>20&&(count(text)<count(raw)*0.25||count(text)>count(raw)*4)))throw Error('No usable refinement');
        result=text;notice=this.warning||'Transcript ready.';
      }
    }catch{notice='Language refinement unavailable. Original live-engine transcript retained; review before saving.';}
    finally{this.frames=[];}
    this.events.replace(result);
    if(raw&&raw!==result)this.events.original?.(raw,result);
    this.events.done(notice);
  }
}

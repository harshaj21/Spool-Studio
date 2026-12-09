import test from 'node:test';
import assert from 'node:assert/strict';
import {geminiToken,hints} from '../src/gemini-token.js';
import {openLocalDb} from '../src/local-db.mjs';
import {pcmBase64,Recording} from '../public/studio/audio.js';
import {cloudCodes} from '../public/studio/languages.js';
const req=(language='kn',origin='http://localhost',cookie='a'.repeat(64))=>new Request('http://localhost/api/gemini/token',{method:'POST',headers:{Origin:origin,Cookie:'spool_session='+cookie,'Content-Type':'application/json'},body:JSON.stringify({language})});
test('token scope, language mapping, no key returned, request cap',async()=>{
 const db=openLocalDb(':memory:');const env={GEMINI_API_KEY:'fake-test-key',GEMINI_DAILY_SESSIONS:2};
 let calls=0;
 const mock=async (url,opts)=>{calls++;assert.equal(opts.headers['x-goog-api-key'],env.GEMINI_API_KEY);assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/auth_tokens');const p=JSON.parse(opts.body);assert.equal(p.uses,1);assert.deepEqual(p.bidiGenerateContentSetup.inputAudioTranscription.languageCodes,calls===1?['kn-IN']:[]);return Response.json({name:'auth_tokens/test'});};
 try{assert.equal((await geminiToken(req('kn','http://other'),env,db,mock)).status,403);assert.equal((await geminiToken(req('kn'),{},db,mock)).status,503);assert.equal((await geminiToken(req('xx'),env,db,mock)).status,400);let r=await geminiToken(req(),env,db,mock);assert.equal(r.status,200);const body=await r.json();assert.equal(body.token,'auth_tokens/test');assert.ok(!JSON.stringify(body).includes(env.GEMINI_API_KEY));assert.equal((await geminiToken(req('auto'),env,db,mock)).status,200);assert.equal((await geminiToken(req('auto'),env,db,mock)).status,429);assert.equal(calls,2);}finally{db.close();}
});
test('PCM and language selector',()=>{assert.deepEqual([...Buffer.from(pcmBase64([-1,0,1]),'base64')],[0,128,0,0,255,127]);assert.ok(cloudCodes.every(c=>hints[c]));});
test('interim replaced; finalized segments appended',()=>{let text='';const r=new Recording('auto',{replace:t=>text=t});r.handle({serverContent:{interimInputTranscription:{text:'hel'}}});assert.equal(text,'hel');r.handle({serverContent:{interimInputTranscription:{text:'hello'}}});assert.equal(text,'hello');r.handle({serverContent:{inputTranscription:{text:'hello'}}});r.handle({serverContent:{interimInputTranscription:{text:'world'}}});assert.equal(text,'hello world');r.handle({serverContent:{inputTranscription:{text:'world'}}});assert.equal(text,'hello world');});

import {geminiFinalize} from '../src/gemini-token.js';
import {wavBlob} from '../public/studio/audio.js';
test('final endpoint: native script instruction, WAV validation, limits and server key only', async()=>{
 const db=openLocalDb(':memory:');const env={GEMINI_API_KEY:'test-private',GEMINI_DAILY_SESSIONS:1};
 const wav=wavBlob([Float32Array.of(-1,0,1)]);
 const req=(origin='http://localhost',body=wav)=>new Request('http://localhost/api/gemini/finalize',{method:'POST',headers:{Origin:origin,Cookie:'spool_session='+'a'.repeat(64),'Content-Type':'audio/wav'},body});
 let calls=0;const mock=async(url,opts)=>{calls++;assert.match(url,/gemini-3.5-flash-lite:generateContent$/);assert.equal(opts.headers['x-goog-api-key'],'test-private');const p=JSON.parse(opts.body);assert.match(p.contents[0].parts[0].text,/ANY language/);assert.equal(Buffer.from(p.contents[0].parts[1].inlineData.data,'base64').toString('ascii',0,4),'RIFF');return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:'Hi, मेरा नाम हर्ष है। ನನಗೆ AI ಇಷ್ಟ.'}]}}]});};
 try{assert.equal((await geminiFinalize(req('http://other'),env,db,mock)).status,403);assert.equal((await geminiFinalize(req('http://localhost',new Blob(['no'])),env,db,mock)).status,400);const res=await geminiFinalize(req(),env,db,mock);assert.equal(res.status,200);assert.deepEqual(await res.json(),{text:'Hi, मेरा नाम हर्ष है। ನನಗೆ AI ಇಷ್ಟ.'});assert.equal((await geminiFinalize(req(),env,db,mock)).status,429);assert.equal(calls,1);}finally{db.close();}
});
test('finalized complete result supersedes incomplete interim and refinement retains original',async()=>{
 const raw='Hi, good morning everyone. Mera naam Harsh hai. Nanage AI analytics andre tumba ishta.';const native='Hi, good morning everyone. मेरा नाम हर्ष है। ನನಗೆ AI analytics ಅಂದ್ರೆ ತುಂಬಾ ಇಷ್ಟ.';
 const originalFetch=globalThis.fetch;let text,done,original;const r=new Recording('auto',{replace:t=>text=t,meter:()=>{},status:()=>{},done:t=>done=t,original:(a,b)=>original=[a,b]});
 try{r.handle({serverContent:{interimInputTranscription:{text:'Hi, good morning everyone. मेरा नाम'}}});r.handle({serverContent:{inputTranscription:{text:raw}}});assert.equal(text,raw);r.frames=[new Float32Array(1600)];r.total=1600;globalThis.fetch=async()=>Response.json({text:native});await r.finish(undefined,true);assert.equal(text,native);assert.deepEqual(original,[raw,native]);assert.match(done,/Transcript ready/);}finally{globalThis.fetch=originalFetch;}
});
test('failed refinement keeps complete final without mandatory modal',async()=>{const originalFetch=globalThis.fetch;let text,done;const r=new Recording('auto',{replace:t=>text=t,meter:()=>{},status:()=>{},done:t=>done=t});try{r.committed=['Complete final, including the rest of the sentence.'];r.frames=[new Float32Array(1600)];r.total=1600;globalThis.fetch=async()=>Response.json({error:'quota'},{status:429});await r.finish(undefined,true);assert.equal(text,r.committed[0]);assert.match(done,/retained/);}finally{globalThis.fetch=originalFetch;}});
test('configurable browser quota applies to refinement', async()=>{
 const db=openLocalDb(':memory:');const env={GEMINI_API_KEY:'private-test',GEMINI_DAILY_SESSIONS:100,GEMINI_BROWSER_DAILY_SESSIONS:60};
 const wav=wavBlob([Float32Array.of(0,0,0)]);const day=new Date().toISOString().slice(0,10);const cookie='a'.repeat(64);
 const req=()=>new Request('http://localhost/api/gemini/finalize',{method:'POST',headers:{Origin:'http://localhost',Cookie:'spool_session='+cookie,'Content-Type':'audio/wav'},body:wav});
 try{db.prepare('CREATE TABLE IF NOT EXISTS speech_quota (bucket TEXT PRIMARY KEY, count INTEGER NOT NULL)').bind().run();db.prepare('INSERT INTO speech_quota(bucket,count) VALUES(?,?)').bind(day+':final:'+cookie,59).run();const mock=async()=>Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:'Hi, where are you from? मेरा नाम हर्ष है।'}]}}]});assert.equal((await geminiFinalize(req(),env,db,mock)).status,200);assert.equal((await geminiFinalize(req(),env,db,mock)).status,429);}finally{db.close();}
});

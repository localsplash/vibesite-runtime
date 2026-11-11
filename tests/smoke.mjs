// Smoke test: load a VibeSite in headless Chrome (started with --remote-debugging-port=9333) with the runtime injected,
// run the given expressions, save a screenshot, and list JS errors.
// Usage: node tests/smoke.mjs <url> <out.png> '["js expression", ...]'
import fs from 'fs';
const [url,out,actions]=process.argv.slice(2);
const js=fs.readFileSync(''+new URL('../src/',import.meta.url).pathname+'vibesite-runtime.js','utf8'), css=fs.readFileSync(''+new URL('../src/',import.meta.url).pathname+'vibesite-runtime.css','utf8');
const tabs=await (await fetch('http://127.0.0.1:9333/json/new?about:blank',{method:'PUT'})).json();
const ws=new WebSocket(tabs.webSocketDebuggerUrl); let id=0; const pend={}; const errs=[];
const send=(m,p={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method:m,params:p}))});
ws.onmessage=e=>{const d=JSON.parse(e.data); if(d.id&&pend[d.id]) pend[d.id](d.result||d.error); if(d.method==='Runtime.exceptionThrown') errs.push(d.params.exceptionDetails.exception?.description?.split('\n')[0]||d.params.exceptionDetails.text)};
await new Promise(r=>ws.onopen=r);
await send('Runtime.enable');await send('Page.enable');await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
await send('Page.addScriptToEvaluateOnNewDocument',{source:`document.addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');s.textContent=${JSON.stringify(css)};document.head.appendChild(s)});`+js});
await send('Page.navigate',{url}); await new Promise(r=>setTimeout(r,6000));
const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true}); return r.result?.value ?? JSON.stringify(r.exceptionDetails?.exception?.description)};
for (const a of JSON.parse(actions||'[]')) { console.log('>',a.slice(0,80),'=>',await ev(a)); await new Promise(r=>setTimeout(r,900)); }
const shot=await send('Page.captureScreenshot',{format:'png'}); fs.writeFileSync(out,Buffer.from(shot.data,'base64'));
console.log('errors:',errs); process.exit(0);

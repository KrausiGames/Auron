(()=>{
if(globalThis.auronV024)return;globalThis.auronV024=true;
let state;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const visible=e=>!!e&&e.getClientRects().length>0;
const field=()=>{const p=document.querySelector('#prompt-textarea');const a=[p,p?.querySelector('[contenteditable=true],textarea'),...document.querySelectorAll('main [contenteditable=true][role=textbox],main div.ProseMirror[contenteditable=true],main textarea,form [contenteditable=true]')];return a.find(e=>visible(e)&&(e.isContentEditable||e.tagName==='TEXTAREA'||e.tagName==='INPUT'));};
const txt=e=>(e?.value??e?.innerText??e?.textContent??'').trim();
const busy=()=>!!document.querySelector('[data-testid="stop-button"],[data-testid="composer-stop-button"],button[aria-label="Stop generating"],button[aria-label="Generierung stoppen"]');
const users=()=>[...document.querySelectorAll('[data-message-author-role="user"]')];
const answers=()=>[...document.querySelectorAll('[data-message-author-role="assistant"]')];
const sendButton=f=>[...document.querySelectorAll('#composer-submit-button,[data-testid="send-button"],[data-testid="composer-submit-button"],button[aria-label="Send prompt"],button[aria-label="Nachricht senden"],button[aria-label="Send"],button[aria-label="Senden"]'),...((f?.closest('form'))?.querySelectorAll('button[type=submit]')??[])].find(b=>visible(b)&&!b.disabled&&b.getAttribute('aria-disabled')!=='true');
const req=(s,type,extra={})=>chrome.runtime.sendMessage({type,key:s.key,connection:s.connection,...extra});
async function report(s,stage){if(s.stage===stage)return;s.stage=stage;await req(s,'status',{reply:{stage}});}
function stop(){if(state){const s=state;state=null;clearInterval(s.timer);req(s,'disconnect').catch(()=>{});}}
function fill(f,t){
 f.focus();
 if(f.tagName==='TEXTAREA'||f.tagName==='INPUT'){
 const proto=f.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
 Object.getOwnPropertyDescriptor(proto,'value').set.call(f,t);f.dispatchEvent(new Event('input',{bubbles:true}));
 }else{
 const sel=getSelection(),range=document.createRange();range.selectNodeContents(f);sel.removeAllRanges();sel.addRange(range);
 document.execCommand('insertText',false,t);
 }
}
const normalize=t=>t.replace(/\s+/g,' ').trim();
const same=(a,b)=>normalize(a)===normalize(b);
const userKey=e=>e.dataset.messageId||e.closest('[data-message-id]')?.dataset.messageId||null;
async function poll(s){
 if(state!==s||s.running)return;s.running=true;
 try{
 const r=await req(s,'take',{ready:true});if(!r?.ok){s.stage='';return;}
 const t=r.text||'',id=r.id||'';
 if(!id){s.attempt=null;if(!busy())await report(s,field()?'Chat bereit':'Eingabefeld nicht gefunden');return;}
 let a=s.attempt;
 if(!a||a.id!==id){
 a=s.attempt={id,text:t,beforeCount:users().length,beforeKeys:new Set(users().map(userKey).filter(Boolean)),baseline:new Set(answers()),filled:false,clicked:false,confirmed:false,changed:Date.now(),last:''};
 if(r.claimed){a.filled=true;a.clicked=true;await report(s,'Frage bereits übernommen – bitte Chat prüfen; kein erneutes Einfügen');}
 }
 if(r.awaiting){a.confirmed=true;}
 const fresh=users().find((e,i)=>(i>=a.beforeCount||(userKey(e)&&!a.beforeKeys.has(userKey(e))))&&same(txt(e),t));
 if(!a.confirmed&&fresh){
 const res=await req(s,'confirm',{sent:true,reply:{id}});
 if(res?.ok){a.confirmed=true;await report(s,'Gesendet – warte auf Antwort');}
 }
 if(!a.confirmed&&!a.clicked){
 let f=field();
 if(!f)await report(s,'Eingabefeld nicht gefunden – Chat öffnen');
 else if(busy())await report(s,'ChatGPT antwortet noch');
 else if(txt(f)&&!same(txt(f),t))await report(s,'Anderer Text im Chat – bitte prüfen');
 else{
 if(!a.filled){
 // Claim on the desktop before any DOM write. A lost acknowledgement fails closed.
 const claim=await req(s,'claim',{reply:{id}});
 a.filled=true;
 if(!claim?.ok||!claim.granted){a.clicked=true;await report(s,'Übernahme nicht bestätigt – kein erneutes Einfügen');return;}
 if(state!==s)return;
 if(!txt(f))fill(f,t);
 await sleep(350);
 }
 f=field();
 if(!f||!same(txt(f),t))await report(s,'Einfügen nicht bestätigt – bitte Frage zurückholen; kein Wiederholen');
 else{
 const b=sendButton(f);
 if(b&&state===s){
 a.clicked=true;b.click();await report(s,'Sendeklick einmal ausgeführt – warte auf Bestätigung');
 }else await report(s,'Text eingefügt – Sendetaste nicht erkannt; bitte Pfeil manuell klicken');
 }
 }
 }
 if(!a.confirmed&&a.clicked&&Date.now()-a.changed>12000)await report(s,'Senden unbestätigt – Chat prüfen; keine Wiederholung');
 if(a.confirmed){
 const n=answers().at(-1);
 // Only a new assistant turn after this request; never replay chat history.
 if(n&&!a.baseline.has(n)&&(!fresh||!!(fresh.compareDocumentPosition(n)&Node.DOCUMENT_POSITION_FOLLOWING))){
 const v=txt(n.querySelector('.markdown')||n);
 if(n!==a.lastNode||v!==a.last||busy()){a.lastNode=n;a.last=v;a.changed=Date.now();}
 else if(v&&Date.now()-a.changed>5000){
 const out=await req(s,'reply',{reply:{id,text:v.slice(0,16000),final:true}});
 if(out?.ok){s.attempt=null;await report(s,'Antwort empfangen');}
 }
 }
 }
 }catch(e){try{await report(s,'Browserfehler: '+String(e.message).slice(0,180));}catch{}}finally{s.running=false;}
}
chrome.runtime.onMessage.addListener((m,s,reply)=>{if(s.id!==chrome.runtime.id)return;if(m.type==='disconnect'){stop();reply({ok:true});}else if(m.type==='connect'){stop();const a={key:m.key,connection:m.connection,seen:new WeakSet(answers()),last:'',changed:0,stage:''};state=a;a.timer=setInterval(()=>poll(a),1000);poll(a);reply({ok:true,field:!!field()});}});
window.addEventListener('pagehide',stop);
})();
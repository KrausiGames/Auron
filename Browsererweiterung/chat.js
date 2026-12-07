(()=>{
if(globalThis.auronV023)return;globalThis.auronV023=true;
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
function fill(f,t){f.focus();if(f.tagName==='TEXTAREA'||f.tagName==='INPUT'){const proto=f.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(f,t);f.dispatchEvent(new Event('input',{bubbles:true}));}else{const sel=getSelection(),range=document.createRange();range.selectNodeContents(f);sel.removeAllRanges();sel.addRange(range);document.execCommand('insertText',false,t);if(txt(f)!==t){const dt=new DataTransfer();dt.setData('text/plain',t);f.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));}}}
async function poll(s){if(state!==s||s.running)return;s.running=true;try{
const f=field();const r=await req(s,'take',{ready:true});if(!r?.ok){s.stage='';return;}
const t=r.text||'',id=r.id||'';
if(!t){if(!busy())await report(s,f?'Chat bereit':'Eingabefeld nicht gefunden');s.attempt=null;}
if(t&&id){
let a=s.attempt;if(!a||a.id!==id){a=s.attempt={id,text:t,before:new Set(users()),clicked:false};}
const submitted=users().some(e=>!a.before.has(e)&&txt(e).includes(t.trim()));
if(submitted){await req(s,'confirm',{sent:true,reply:{id}});await report(s,'Nachricht im Chat bestätigt');s.attempt=null;}
else if(a.clicked){await report(s,'Sendeklick erfolgt – warte auf sichtbare Nachricht');}
else if(!f){await report(s,'Eingabefeld nicht gefunden – Chat öffnen');}
else if(busy()){await report(s,'ChatGPT antwortet noch');}
else if(txt(f)&&txt(f)!==t.trim()){await report(s,'Eingabefeld enthält anderen Text – bitte leeren');}
else{
if(!txt(f)){fill(f,t);await sleep(250);}
if(txt(f)!==t.trim()){await report(s,'Einfügen fehlgeschlagen – Chatfenster aktivieren');}
else{let b=sendButton(f);if(!b){await sleep(300);b=sendButton(f);}
if(b&&state===s){a.clicked=true;b.click();await report(s,'Sendeklick erfolgt – warte auf sichtbare Nachricht');}else await report(s,'Text eingefügt – Sendetaste nicht gefunden (manuell senden möglich)');}
}}
const n=answers().at(-1);if(n&&!s.seen.has(n)){const v=txt(n.querySelector('.markdown')||n);if(n!==s.lastNode||v!==s.last){s.lastNode=n;s.last=v;s.changed=Date.now();}else if(v&&!busy()&&Date.now()-s.changed>5000){const out=await req(s,'reply',{reply:{id:n.dataset.messageId||crypto.randomUUID(),text:v.slice(0,16000),final:true}});if(out?.ok)s.seen.add(n);}}
}catch(e){try{await report(s,'Browserfehler: '+String(e.message).slice(0,180));}catch{}}finally{s.running=false;}}
chrome.runtime.onMessage.addListener((m,s,reply)=>{if(s.id!==chrome.runtime.id)return;if(m.type==='disconnect'){stop();reply({ok:true});}else if(m.type==='connect'){stop();const a={key:m.key,connection:m.connection,seen:new WeakSet(answers()),last:'',changed:0,stage:''};state=a;a.timer=setInterval(()=>poll(a),1000);poll(a);reply({ok:true,field:!!field()});}});
window.addEventListener('pagehide',stop);
})();
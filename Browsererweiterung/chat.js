(()=>{
if(globalThis.auronV028)return;globalThis.auronV028=true;
let state;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const visible=e=>!!e&&e.getClientRects().length>0;
const field=()=>{const p=document.querySelector('#prompt-textarea');const a=[p,p?.querySelector('[contenteditable=true],textarea'),...document.querySelectorAll('main [contenteditable=true][role=textbox],main div.ProseMirror[contenteditable=true],main textarea,form [contenteditable=true]')];return a.find(e=>visible(e)&&(e.isContentEditable||e.tagName==='TEXTAREA'||e.tagName==='INPUT'));};
const txt=e=>(e?.value??e?.innerText??e?.textContent??'').trim();
const busy=()=>[...document.querySelectorAll('[data-testid="stop-button"],[data-testid="composer-stop-button"],button[aria-label="Stop generating"],button[aria-label="Generierung stoppen"]')].some(visible);
const turns=()=>[...document.querySelectorAll('[data-testid^="conversation-turn-"],article[data-turn],section[data-turn]')];
const roleNodes=role=>{
 const direct=[...document.querySelectorAll('[data-message-author-role="'+role+'"]')];
 if(direct.length)return direct;
 return turns().filter(e=>e.getAttribute('data-turn')===role||e.querySelector('[data-message-author-role="'+role+'"]')||(role==='assistant'&&e.querySelector('.markdown'))).map(e=>e.querySelector('[data-message-author-role="'+role+'"]')||e);
};
const users=()=>roleNodes('user');
const answers=()=>{
 const explicit=roleNodes('assistant');if(explicit.length)return explicit;
 // Fallback restricted to rendered assistant answer formatting in main.
 return [...document.querySelectorAll('main .markdown,main [data-message-author-role="assistant"]')].filter(e=>!e.closest?.('#prompt-textarea,[contenteditable=true]')&&!e.parentElement?.closest?.('.markdown'));
};
const answerText=n=>{
 if(!n)return '';
 const parts=[...((n.querySelectorAll?.('.markdown'))??[])].filter(e=>!e.parentElement?.closest?.('.markdown'));
 return parts.length?parts.map(txt).filter(Boolean).join('\n\n'):txt(n.querySelector?.('.markdown')||n.querySelector?.('[data-message-author-role="assistant"]')||n);
};
const lastAnswer=()=>answers().at(-1);
const sendButton=f=>[...document.querySelectorAll('#composer-submit-button,[data-testid="send-button"],[data-testid="composer-submit-button"],button[aria-label="Send prompt"],button[aria-label="Nachricht senden"],button[aria-label="Send"],button[aria-label="Senden"]'),...((f?.closest('form'))?.querySelectorAll('button[type=submit]')??[])].find(b=>visible(b)&&!b.disabled&&b.getAttribute('aria-disabled')!=='true');
const req=(s,type,extra={})=>chrome.runtime.sendMessage({type,key:s.key,connection:s.connection,...extra});
const currentRoute=()=>typeof location==='undefined'?'':location.pathname;
function routeOK(a){const now=currentRoute();if(now===a.route)return true;if(a.route==='/'&&/^\/c\//.test(now)&&a.owned){a.route=now;return true;}return false;}
async function report(s,stage){if(s.stage===stage)return;s.stage=stage;await req(s,'status',{reply:{stage}});}
function stop(){if(state){const s=state;state=null;clearInterval(s.timer);s.observer?.disconnect();req(s,'disconnect').catch(()=>{});}}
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
const normalize=t=>t.normalize('NFKC').replace(/[\u200B-\u200F\uFEFF]/g,'').replace(/\s+/g,' ').trim();
const comparable=t=>normalize(t).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const matches=(actual,expected)=>{const a=comparable(actual),b=comparable(expected);return !!b&&(a===b||a==='du '+b||a==='you said '+b||a==='du hast gesagt '+b||a==='you '+b||(' '+a+' ').includes(' '+b+' '));};
const same=(a,b)=>normalize(a)===normalize(b);
const userKey=e=>e.dataset?.messageId||e.closest?.('[data-message-id]')?.dataset?.messageId||null;
const answerKey=e=>userKey(e)||e.closest?.('[data-testid^="conversation-turn-"]')?.getAttribute('data-testid')||null;
async function deliver(s,id,v,manual=false){
 if(state!==s)return {ok:false,error:'Chat nicht verbunden'};
 // Both paths use exactly the same authenticated reply endpoint and question ID.
 const confirm=await req(s,'confirm',{sent:true,reply:{id}});
 if(state!==s)return {ok:false,error:'Verbindung gewechselt'};
 const out=await req(s,'reply',{reply:{id,text:v.slice(0,16000),final:true}});
 if(out?.ok){s.attempt=null;await report(s,manual?'Antwort manuell übernommen':'Antwort automatisch übernommen');return {ok:true};}
 return {ok:false,error:out?.error||confirm?.error||'Keine Rückmeldung'};
}
async function poll(s){
 if(state!==s||s.running)return;s.running=true;
 try{
 const r=await req(s,'take',{ready:true});if(!r?.ok){s.stage='';return;}
 const t=r.text||'',id=r.id||'';
 if(!id){s.attempt=null;if(!busy())await report(s,field()?'Chat bereit':'Eingabefeld nicht gefunden');return;}
 let a=s.attempt;
 if(!a||a.id!==id){
 a=s.attempt={id,text:t,beforeCount:users().length,beforeKeys:new Set(users().map(userKey).filter(Boolean)),baseline:new Set(answers()),baselineKeys:new Set(answers().map(answerKey).filter(Boolean)),baselineCount:answers().length,baselineText:answerText(answers().at(-1)),filled:false,clicked:false,confirmed:false,changed:Date.now(),last:'',route:currentRoute()};
 if(r.claimed){a.filled=true;a.clicked=true;await report(s,'Frage bereits übernommen – bitte Chat prüfen; kein erneutes Einfügen');}
 }
 if(!routeOK(a)){await report(s,'Chat gewechselt – bitte ursprünglichen Chat öffnen oder Warten abbrechen');return;}
 if(r.awaiting)a.confirmed=true;
 const fresh=users().find((e,i)=>(i>=a.beforeCount||(userKey(e)&&!a.beforeKeys.has(userKey(e))))&&matches(txt(e),t));
 const newUsers=users().filter((e,i)=>i>=a.beforeCount||(userKey(e)&&!a.beforeKeys.has(userKey(e))));
 const n=lastAnswer(),v=answerText(n),k=n?answerKey(n):null;
 const fNow=field();
 const cleared=!fNow||!txt(fNow);
 const later=!!(fresh&&n&&(fresh.compareDocumentPosition(n)&Node.DOCUMENT_POSITION_FOLLOWING));
 const isNew=!!n&&!!v&&(later||answers().length>a.baselineCount||(k&&!a.baselineKeys.has(k))||v!==a.baselineText);
 const submitted=!!fresh||(a.owned&&cleared&&(busy()||isNew)&&newUsers.length<=1);
 if(!a.confirmed&&submitted){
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
 a.owned=true;
 if(!txt(f))fill(f,t);
 await sleep(350);
 }
 f=field();
 if(!f||!same(txt(f),t))await report(s,'Einfügen nicht bestätigt – bitte Frage zurückholen; kein Wiederholen');
 else{
 const b=sendButton(f);
 if(b&&state===s){
 a.clicked=true;a.localClick=true;a.changed=Date.now();b.click();await report(s,'Sendeklick einmal ausgeführt – warte auf Bestätigung');
 }else await report(s,'Text eingefügt – Sendetaste nicht erkannt; bitte Pfeil manuell klicken');
 }
 }
 }
 // The user-confirmed working manual import is also the automatic delivery path.
 // Never require an empty composer after sending: ChatGPT may restore a draft.
 // Require a new answer and evidence that this turn was actually initiated here.
 const lastUser=users().at(-1);
 const conflict=!!lastUser&&newUsers.includes(lastUser)&&!matches(txt(lastUser),t)&&!(a.localClick&&newUsers.length===1&&n&&(lastUser.compareDocumentPosition(n)&Node.DOCUMENT_POSITION_FOLLOWING));
 const correlated=!!fresh&&later||((a.localClick||a.confirmed)&&!conflict&&newUsers.length<=1);
 if(isNew&&correlated&&(r.claimed||a.owned||a.confirmed)){
 const doneControl=n.closest?.('[data-testid^="conversation-turn-"],article[data-turn],section[data-turn]')?.querySelector?.('[data-testid="copy-turn-action-button"],[data-testid="good-response-turn-action-button"],button[aria-label="Copy response"],button[aria-label="Antwort kopieren"]');
 const finished=!!doneControl&&visible(doneControl);
 const generating=busy();
 if(v!==a.last||generating){a.last=v;a.changed=Date.now();}
 const stable=Date.now()-a.changed;
 if(!generating&&stable>=(finished?900:2200)){
 await report(s,'Antwort erkannt – automatische Übernahme');
 const out=await deliver(s,id,v);
 if(!out.ok)await report(s,'Rückübertragung abgelehnt: '+out.error);
 }else await report(s,'Antwort erkannt – warte auf Abschluss');
 }else if(a.confirmed||a.clicked||a.owned){
 await report(s,'Automatik: Antworten '+answers().length+' | neu '+(isNew?'ja':'nein')+' | Zuordnung '+(correlated?'ja':'nein')+' | Sendeklick '+(a.localClick?'ja':'nein'));
 }

 }catch(e){try{await report(s,'Browserfehler: '+String(e.message).slice(0,180));}catch{}}finally{s.running=false;}
}
async function importAnswer(s,selected){
 if(!s||state!==s)return {ok:false,error:'Chat zuerst verbinden'};
 if(s.running)return {ok:false,error:'Übertragung läuft – bitte erneut klicken'};
 s.running=true;
 try{
 const r=await req(s,'take',{ready:true});
 if(!r?.ok||!r.id||!r.claimed)return {ok:false,error:'Keine übernommene Frage vorhanden'};
 if(busy())return {ok:false,error:'ChatGPT schreibt noch'};
 const v=(selected||answerText(lastAnswer())).trim();
 if(!v)return {ok:false,error:'Antworttext im Chat markieren und erneut klicken'};
 return await deliver(s,r.id,v,true);
 }catch(e){return {ok:false,error:String(e.message)}}finally{s.running=false;}
}
chrome.runtime.onMessage.addListener((m,s,reply)=>{if(s.id!==chrome.runtime.id)return;if(m.type==='import'){importAnswer(state,String(m.selected||getSelection()?.toString()||'')).then(reply);return true;}if(m.type==='disconnect'){stop();reply({ok:true});}else if(m.type==='connect'){stop();const a={key:m.key,connection:m.connection,seen:new WeakSet(answers()),last:'',changed:0,stage:''};state=a;a.timer=setInterval(()=>poll(a),500);if(typeof MutationObserver!=='undefined'){a.observer=new MutationObserver(()=>{if(!a.running)poll(a);});a.observer.observe(document.body,{subtree:true,childList:true,characterData:true});}poll(a);reply({ok:true,field:!!field()});}});
window.addEventListener('pagehide',stop);
})();
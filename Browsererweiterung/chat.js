(()=>{
if(globalThis.auronV029)return;globalThis.auronV029=true;
let state;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const visible=e=>!!e&&e.getClientRects().length>0;
const field=()=>{const p=document.querySelector('#prompt-textarea');const a=[p,p?.querySelector('[contenteditable=true],textarea'),...document.querySelectorAll('main [contenteditable=true][role=textbox],main div.ProseMirror[contenteditable=true],main textarea,form [contenteditable=true]')];return a.find(e=>visible(e)&&(e.isContentEditable||e.tagName==='TEXTAREA'||e.tagName==='INPUT'));};
const txt=e=>(e?.value??e?.innerText??e?.textContent??'').trim();
const busy=()=>[...document.querySelectorAll('[data-testid="stop-button"],[data-testid="composer-stop-button"],button[aria-label="Stop generating"],button[aria-label="Generierung stoppen"]')].some(visible);
// Read the rendered conversation, including open shadow roots. Do not read
// hidden conversation state, clipboard, cookies or network traffic.
const roots=()=>{
 const result=[document];
 for(let i=0;i<result.length;i++)for(const e of result[i].querySelectorAll('*'))if(e.shadowRoot)result.push(e.shadowRoot);
 return result;
};
const all=q=>roots().flatMap(r=>[...r.querySelectorAll(q)]);
const TURN='[data-testid^="conversation-turn-"],[data-turn],article,[role="article"]';
const COPY='[data-testid="copy-turn-action-button"],[data-testid="copy-response-button"],[data-testid="good-response-turn-action-button"],[data-testid="bad-response-turn-action-button"],button[aria-label="Copy response"],button[aria-label="Antwort kopieren"],button[aria-label="Good response"],button[aria-label="Gute Antwort"],button[aria-label="Read aloud"],button[aria-label="Vorlesen"]';
const BODY='.markdown,.prose,[data-message-content],[data-testid="assistant-message"],[data-testid="message-content"],[class*="markdown"]';
const unique=nodes=>[...new Set(nodes)].filter(e=>!nodes.some(other=>other!==e&&other.contains?.(e)));
// Read visible conversation markup, including open shadow roots and same-origin frames.
const roots=()=>{
 const list=[document],seen=new Set(list);
 for(let i=0;i<list.length;i++){
 for(const e of list[i].querySelectorAll('*')){
 let child=e.shadowRoot;
 if(!child&&e.tagName==='IFRAME')try{child=e.contentDocument;}catch{}
 if(child&&!seen.has(child)){seen.add(child);list.push(child);}
 }
 }
 return list;
};
let scanRoots=null;
let lastDiagnostic=null;
const query=q=>[...new Set((scanRoots||roots()).flatMap(r=>[...r.querySelectorAll(q)]))];
const unique=nodes=>[...new Set(nodes)].filter(e=>e&&!e.closest?.('#prompt-textarea,[contenteditable=true],nav,aside,header,footer'));
const turns=()=>query('[data-testid^="conversation-turn-"],[data-turn],article,[role="article"]');
const roleNodes=role=>{
 const direct=unique(query('[data-message-author-role="'+role+'"]'));
 if(direct.length)return direct;
 return unique(turns().filter(e=>e.getAttribute?.('data-turn')===role||e.getAttribute?.('data-role')===role||e.querySelector?.('[data-message-author-role="'+role+'"]')).map(e=>e.querySelector?.('[data-message-author-role="'+role+'"]')||e));
};
const users=()=>roleNodes('user');
const controlSelector='button,[role="button"]';
const controlName=e=>[e.getAttribute?.('aria-label'),e.getAttribute?.('title'),e.getAttribute?.('data-testid'),e.getAttribute?.('data-state')].filter(Boolean).join(' ');
const answerAction=e=>{
 const s=controlName(e);
 if(/^(copy|kopieren)$/i.test(e.getAttribute?.('aria-label')||'')&&e.closest?.('article,[role="article"],[data-turn],[data-testid^="conversation-turn-"]'))return true;
 return /copy-turn|copy-response|read-aloud|read.response|good-response|bad-response|regenerate-response|antwort kopieren|antwort vorlesen|gute antwort|schlechte antwort|copy response|read aloud|good response|bad response/i.test(s);
};
const contentSelector='.markdown,.prose,[data-message-content],[data-testid="message-content"],[data-testid="assistant-message-content"]';
const cleanText=n=>{
 if(!n)return '';
 if(!n.cloneNode)return txt(n);
 const copy=n.cloneNode(true);
 for(const e of copy.querySelectorAll('button,[role="button"],svg,script,style,nav,aside,[aria-hidden="true"],.sr-only,.visually-hidden'))e.remove();
 return (copy.textContent||'').trim();
};
function actionContent(button){
 // Walk from an assistant-specific action to its nearest message container.
 // Never take the entire conversation or composer as a reply.
 let e=button.parentElement;
 for(let i=0;e&&i<9;i++,e=e.parentElement){
 if(/^(MAIN|BODY|HTML|NAV|ASIDE|FORM)$/.test(e.tagName)||e.querySelector?.('#prompt-textarea,[contenteditable=true]'))break;
 const semantic=e.querySelector?.(contentSelector);
 if(semantic&&cleanText(semantic))return semantic;
 if(e.matches?.('[data-message-author-role="assistant"],[data-turn="assistant"],article,[role="article"],[data-testid^="conversation-turn-"]')&&cleanText(e))return e;
 const blocks=[...(e.querySelectorAll?.('p,pre,blockquote,ul,ol,table')||[])].filter(x=>!x.closest?.('button,[role="button"]'));
 if(blocks.length&&cleanText(e))return e;
 }
 return null;
}
function answers(){
 const explicit=roleNodes('assistant');if(explicit.length)return explicit;
 const semantic=unique(query('[data-role="assistant"],[data-author="assistant"],[data-testid="assistant-message"],[data-testid="assistant-response"],[data-turn="assistant"],[aria-label="ChatGPT"],[aria-label="ChatGPT said:"]')).filter(e=>cleanText(e));
 if(semantic.length)return semantic;
 const actions=unique(query(controlSelector).filter(answerAction).map(actionContent));
 if(actions.length)return actions.filter(e=>!actions.some(other=>other!==e&&other.contains?.(e)));
 // Accessible speaker headings can survive a full redesign of the message markup.
 const headings=unique(query('h1,h2,h3,h4,h5,h6,[role="heading"]')).filter(e=>/^(chatgpt|assistant|chatgpt (said|sagt|hat gesagt|antwortet))\s*[:：]?$/i.test(txt(e)));
 const labeled=unique(headings.map(h=>{
 let e=h.parentElement;
 for(let i=0;e&&i<6;i++,e=e.parentElement){
 if(/^(MAIN|BODY|HTML|NAV|ASIDE|FORM)$/.test(e.tagName)||e.querySelector?.('#prompt-textarea,[contenteditable=true]'))break;
 const part=e.querySelector?.(contentSelector);
 if(part&&cleanText(part))return part;
 if(e.querySelector?.('p,pre,blockquote,ul,ol')&&cleanText(e)!==txt(h))return e;
 }
 return null;
 }));
 if(labeled.length)return labeled;
 // Rich text fallback only inside a conversation region, not arbitrary page copy.
 return unique(query(contentSelector).filter(e=>e.closest?.('main,[role="main"],[data-testid*="conversation"],[data-testid*="thread"],article,[role="article"]')&&!e.parentElement?.closest?.(contentSelector))).filter(e=>cleanText(e));
}
const answerText=n=>{
 if(!n)return '';
 const parts=[...((n.querySelectorAll?.(contentSelector))??[])].filter(e=>!e.parentElement?.closest?.(contentSelector));
 return parts.length?parts.map(e=>txt(e)||cleanText(e)).filter(Boolean).join('\n\n'):n.matches?.(contentSelector)?txt(n):cleanText(n);
};
const lastAnswer=()=>answers().at(-1);
const diagnostic=()=>({roots:(scanRoots||roots()).length,turns:turns().length,rich:query(contentSelector).length,actions:query(controlSelector).filter(answerAction).length,answers:answers().length,visibility:document.visibilityState||'unknown'});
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
 scanRoots=roots();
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
 const doneControl=n.querySelector?.(COPY)||n.closest?.(TURN)?.querySelector?.(COPY);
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
 await report(s,'Automatik: Antworten '+answers().length+' | neu '+(isNew?'ja':'nein')+' | Zuordnung '+(correlated?'ja':'nein')+' | Sendeklick '+(a.localClick?'ja':'nein')+' | Antwortaktionen '+all(COPY).length+' | Textblöcke '+all(BODY).length);
 }

 }catch(e){try{await report(s,'Browserfehler: '+String(e.message).slice(0,180));}catch{}}finally{s.running=false;scanRoots=null;}
}
async function importAnswer(s,selected){
 if(!s||state!==s)return {ok:false,error:'Chat zuerst verbinden'};
 if(s.running)return {ok:false,error:'Übertragung läuft – bitte erneut klicken'};
 s.running=true;
 scanRoots=roots();
 try{
 const r=await req(s,'take',{ready:true});
 if(!r?.ok||!r.id||!r.claimed)return {ok:false,error:'Keine übernommene Frage vorhanden'};
 if(busy())return {ok:false,error:'ChatGPT schreibt noch'};
 const v=(selected||answerText(lastAnswer())).trim();
 if(!v)return {ok:false,error:'Antworttext im Chat markieren und erneut klicken'};
 return await deliver(s,r.id,v,true);
 }catch(e){return {ok:false,error:String(e.message)}}finally{s.running=false;scanRoots=null;}
}
chrome.runtime.onMessage.addListener((m,s,reply)=>{if(s.id!==chrome.runtime.id)return;if(m.type==='diagnose'){reply({ok:true,live:diagnostic(),automatic:lastDiagnostic});return;}if(m.type==='import'){importAnswer(state,String(m.selected||getSelection()?.toString()||'')).then(reply);return true;}if(m.type==='disconnect'){stop();reply({ok:true});}else if(m.type==='connect'){stop();const a={key:m.key,connection:m.connection,seen:new WeakSet(answers()),last:'',changed:0,stage:''};state=a;a.timer=setInterval(()=>poll(a),500);if(typeof MutationObserver!=='undefined'){a.observer=new MutationObserver(()=>{if(!a.running)poll(a);});a.observer.observe(document.body,{subtree:true,childList:true,characterData:true});}poll(a);reply({ok:true,field:!!field()});}});
window.addEventListener('pagehide',stop);
})();
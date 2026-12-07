const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync('Browsererweiterung/chat.js','utf8');
async function run(mode){
let listener,tick,insertions=0,clicks=0,claimed=false,text='',user=[],answers=[],actionButtons=[],shadowNodes=[],clock=0,replyCount=0,awaiting=false,partialCount=0,generating=false;
const f={querySelector:()=>null,isContentEditable:true,tagName:'DIV',get innerText(){return text},focus(){},getClientRects(){return [1]},closest(){return null}};
const b={getClientRects:()=>[1],getAttribute:()=>null,disabled:false,click(){clicks++}};
const document={querySelector(q){return q==='#prompt-textarea'?f:null},querySelectorAll(q){if(q==='*')return shadowNodes;if(q.includes('stop-button'))return generating?[b]:[];if(q.includes('copy-turn-action-button')||q.startsWith('button,[role='))return actionButtons;if(q.includes('data-message-author-role="user"'))return user;if(q.includes('data-message-author-role="assistant"'))return mode==='action-only'||mode==='shadow-root'?[]:answers;if(q.includes('composer-submit-button'))return [b];return []},createRange(){return {selectNodeContents(){}}},execCommand(){insertions++;text='Testfrage';return true}};
const ctx={document,getSelection:()=>({removeAllRanges(){},addRange(){}}),setInterval(fn){tick=fn;return 1},clearInterval(){},setTimeout(fn){fn()},window:{addEventListener(){}},Date:{now:()=>clock},Node:{DOCUMENT_POSITION_FOLLOWING:4},chrome:{runtime:{id:'test',onMessage:{addListener(fn){listener=fn}},async sendMessage(m){if(m.type==='take')return {ok:true,id:replyCount?'':'id1',text:replyCount?'':'Testfrage',claimed,awaiting};if(m.type==='claim'){let granted=!claimed;claimed=true;return {ok:true,granted}}if(m.type==='confirm'){if(mode==='confirm-failed')return {ok:false,error:'simulated lost acknowledgement'};awaiting=true;}if(m.type==='reply'){assert.equal(m.reply.id,'id1');assert.equal(claimed,true);if(!m.reply.final){assert.equal(mode,'streaming');assert.equal(m.reply.text,'Dies ist ein erster fertiger Satz.');partialCount++;}else{assert.equal(m.reply.text,mode==='streaming'?'Dies ist ein erster fertiger Satz. Und hier ist der Rest.':'Antwort');replyCount++;}}return {ok:true}}}}};
vm.runInNewContext(source,ctx);
listener({type:'connect',key:'k',connection:'c'},{id:'test'},()=>{});
await new Promise(setImmediate);
for(let i=0;i<8;i++){clock+=1000;await tick();}
assert.equal(insertions,1);assert.equal(clicks,1);assert.equal(replyCount,0);
text=mode==='restored-draft'?'Entwurf bleibt stehen':'';for(let i=0;i<8;i++){clock+=1000;await tick();}
assert.equal(insertions,1);assert.equal(clicks,1);
if(!['missing-user','confirm-failed','recreated-node','restored-draft'].includes(mode))user.push({innerText:mode==='changed-text'?'Du hast gesagt: Testfrage …':'Testfrage',dataset:{messageId:'u1'},closest:()=>null,compareDocumentPosition:()=>4});
const response={innerText:'Antwort',querySelector:()=>null};if(mode==='action-only'){
 const body={innerText:'Antwort',closest:()=>null,querySelector:()=>null,matches:()=>true};
 const turn={tagName:'ARTICLE',getAttribute:()=>null,querySelector(q){return q.includes('markdown')?body:null},querySelectorAll(q){return q.includes('markdown')?[body]:[]},closest:()=>null};
 actionButtons.push({parentElement:turn,tagName:'BUTTON',getAttribute:k=>k==='data-testid'?'copy-turn-action-button':null,closest:()=>turn,getClientRects:()=>[1]});
}else if(mode==='shadow-root'){
 shadowNodes.push({shadowRoot:{querySelectorAll(q){return q.includes('data-message-author-role="assistant"')?[response]:[]}}});
}else answers.push(response);
if(mode==='streaming'){generating=true;response.innerText='Dies ist ein erster fertiger Satz.';clock+=1000;await tick();assert.equal(partialCount,1);assert.equal(replyCount,0);response.innerText+=' Und hier ist der Rest.';generating=false;}
for(let i=0;i<8;i++){if(mode==='recreated-node')answers[0]={innerText:'Antwort',querySelector:()=>null};clock+=1000;await tick();}
assert.equal(replyCount,1);assert.equal(insertions,1);assert.equal(clicks,1);
console.log('PASS: '+mode+' – no duplicate insertion or click, answer forwarded once');
}
(async()=>{for(const mode of ['normal','changed-text','missing-user','confirm-failed','recreated-node','restored-draft','action-only','shadow-root','streaming'])await run(mode);})().catch(e=>{console.error(e);process.exitCode=1});

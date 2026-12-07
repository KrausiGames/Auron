const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync('Browsererweiterung/chat.js','utf8');
async function run(mode){
let listener,tick,insertions=0,clicks=0,claimed=false,text='',user=[],answers=[],clock=0,replyCount=0,awaiting=false;
const f={querySelector:()=>null,isContentEditable:true,tagName:'DIV',get innerText(){return text},focus(){},getClientRects(){return [1]},closest(){return null}};
const b={getClientRects:()=>[1],getAttribute:()=>null,disabled:false,click(){clicks++}};
const document={querySelector(q){return q==='#prompt-textarea'?f:null},querySelectorAll(q){if(q.includes('data-message-author-role="user"'))return user;if(q.includes('data-message-author-role="assistant"'))return answers;if(q.includes('composer-submit-button'))return [b];return []},createRange(){return {selectNodeContents(){}}},execCommand(){insertions++;text='Testfrage';return true}};
const ctx={document,getSelection:()=>({removeAllRanges(){},addRange(){}}),setInterval(fn){tick=fn;return 1},clearInterval(){},setTimeout(fn){fn()},window:{addEventListener(){}},Date:{now:()=>clock},Node:{DOCUMENT_POSITION_FOLLOWING:4},chrome:{runtime:{id:'test',onMessage:{addListener(fn){listener=fn}},async sendMessage(m){if(m.type==='take')return {ok:true,id:replyCount?'':'id1',text:replyCount?'':'Testfrage',claimed,awaiting};if(m.type==='claim'){let granted=!claimed;claimed=true;return {ok:true,granted}}if(m.type==='confirm'){if(mode==='confirm-failed')return {ok:false,error:'simulated lost acknowledgement'};awaiting=true;}if(m.type==='reply'){assert.equal(m.reply.id,'id1');assert.equal(m.reply.text,'Antwort');assert.equal(claimed,true);replyCount++;}return {ok:true}}}}};
vm.runInNewContext(source,ctx);
listener({type:'connect',key:'k',connection:'c'},{id:'test'},()=>{});
await new Promise(setImmediate);
for(let i=0;i<8;i++){clock+=1000;await tick();}
assert.equal(insertions,1);assert.equal(clicks,1);assert.equal(replyCount,0);
text=mode==='restored-draft'?'Entwurf bleibt stehen':'';for(let i=0;i<8;i++){clock+=1000;await tick();}
assert.equal(insertions,1);assert.equal(clicks,1);
if(!['missing-user','confirm-failed','recreated-node','restored-draft'].includes(mode))user.push({innerText:mode==='changed-text'?'Du hast gesagt: Testfrage …':'Testfrage',dataset:{messageId:'u1'},closest:()=>null,compareDocumentPosition:()=>4});
const response={innerText:'Antwort',querySelector:()=>null};answers.push(response);
for(let i=0;i<8;i++){if(mode==='recreated-node')answers[0]={innerText:'Antwort',querySelector:()=>null};clock+=1000;await tick();}
assert.equal(replyCount,1);assert.equal(insertions,1);assert.equal(clicks,1);
console.log('PASS: '+mode+' – no duplicate insertion or click, answer forwarded once');
}
(async()=>{for(const mode of ['normal','changed-text','missing-user','confirm-failed','recreated-node','restored-draft'])await run(mode);})().catch(e=>{console.error(e);process.exitCode=1});

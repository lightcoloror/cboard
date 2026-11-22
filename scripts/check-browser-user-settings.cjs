/* eslint-env node */
/* global chrome */
const {chromium}=require('playwright');
const {expect}=require('@playwright/test');
const fs=require('node:fs');const path=require('node:path');const {strict:assert}=require('node:assert');
let root, runId, baseURL;
const helpers=fs.readFileSync(path.resolve(__dirname,'../tests/offline/helpers/communicationSupport.js'),'utf8');
const start=helpers.indexOf('export async function installBrowserTtsHarness('),end=helpers.indexOf('export async function completeCommunicationOnboarding',start);
// Reuse only the repository's local deterministic TTS fixture, never remote code.
// eslint-disable-next-line no-new-func
const installTts=new Function('return '+helpers.slice(start,end).replace(/^export /,''))();
const cases=[{id:'normal',font:16,zoom:1},{id:'default-font-32',font:32,zoom:1},{id:'page-zoom-200',font:16,zoom:2},{id:'reflow-320',font:16,zoom:1,width:320},{id:'zoom-200-reflow-320',font:16,zoom:2,windowWidth:658},{id:'default-font-32-reflow-320',font:32,zoom:1,width:320}];
const source='我今晚不回家吃饭，明晚七点半请你带两瓶水。';
const report={runId,source,cases:[],scope:'Real isolated Chrome native preferences/settingsPrivate; production build; no CSS/application zoom or font overrides'};
function save(){fs.writeFileSync(path.join(root,runId+'-results.json'),JSON.stringify(report,null,2));}
async function captureNative(context,page,file){
 const session=await context.newCDPSession(page);
 try{
  const shot=await session.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,fromSurface:true});
  const png=Buffer.from(shot.data,'base64');fs.writeFileSync(file,png);
  const view=await page.evaluate(()=>({width:window.innerWidth,height:window.innerHeight,dpr:window.devicePixelRatio}));
  assert.equal(png.readUInt32BE(16),Math.round(view.width*view.dpr),'Native screenshot must cover the full physical viewport');
  return{method:'native viewport capture',width:png.readUInt32BE(16),height:png.readUInt32BE(20),...view};
 }finally{await session.detach();}
}
async function metrics(page,scope){return page.locator(scope).evaluate(node=>{
 const rows=[...node.querySelectorAll('button,textarea,input,.CommunicationSupportPanel__originalText,.Symbol__label')].filter(n=>n.getBoundingClientRect().width>0&&n.getBoundingClientRect().height>0).map(n=>{const r=n.getBoundingClientRect(),s=getComputedStyle(n);const scroller=n.closest('.CommunicationSupportPanel__displayOverlay');const horizontalSequence=Boolean(scroller&&['auto','scroll'].includes(getComputedStyle(scroller).overflowX)&&scroller.scrollWidth>scroller.clientWidth+1);return{horizontalSequence,tag:n.tagName,text:n.value||n.textContent||n.getAttribute('aria-label'),className:String(n.className),font:s.fontSize,line:s.lineHeight,left:r.left,right:r.right,top:r.top,bottom:r.bottom,height:r.height,width:r.width,scrollWidth:n.scrollWidth,clientWidth:n.clientWidth,scrollHeight:n.scrollHeight,clientHeight:n.clientHeight,overflowX:s.overflowX,overflowY:s.overflowY}});
 return {viewport:{innerWidth:window.innerWidth,outerWidth:window.outerWidth,innerHeight:window.innerHeight,outerHeight:window.outerHeight,dpr:window.devicePixelRatio,visualScale:window.visualViewport.scale,rootFont:getComputedStyle(document.documentElement).fontSize},documentWidth:document.documentElement.scrollWidth,scopeWidth:node.scrollWidth,scopeClient:node.clientWidth,rows};});}
function inspect(result,stage,x){
 if(x.documentWidth>x.viewport.innerWidth+1)result.issues.push({stage,type:'document-horizontal-overflow',width:x.documentWidth,viewport:x.viewport.innerWidth});
 for(const n of x.rows){
  if((n.overflowX==='hidden'||n.overflowX==='clip')&&n.scrollWidth>n.clientWidth+2&&n.tag!=='INPUT')result.issues.push({stage,type:'clipped-horizontal',node:n});
  if((n.overflowY==='hidden'||n.overflowY==='clip')&&n.scrollHeight>n.clientHeight+2)result.issues.push({stage,type:'clipped-vertical',node:n});
  if((n.left< -1||n.right>x.viewport.innerWidth+1)&&!(n.tag==='P'&&n.className.includes('Symbol__label')&&n.horizontalSequence))result.issues.push({stage,type:'control-outside-viewport',node:n});
 }
}
async function run(){
 root=process.env.CBOARD_BROWSER_SETTINGS_EVIDENCE_DIR;
 if(!root)throw new Error('CBOARD_BROWSER_SETTINGS_EVIDENCE_DIR must name an isolated test directory');
 fs.mkdirSync(root,{recursive:true});
 runId=process.env.ZOOM_RUN_ID||'candidate';
 baseURL=process.env.CBOARD_BROWSER_SETTINGS_BASE_URL||'http://127.0.0.1:18924';
 report.runId=runId;
 for(const cfg of cases){
  const result={id:cfg.id,config:cfg,issues:[],requests:[],audio:[],stages:{}};
  const c=await chromium.launchPersistentContext(path.join(root,runId+'-profile-'+cfg.id),{channel:'chrome',headless:true,viewport:null,deviceScaleFactor:undefined,screen:undefined,isMobile:false,hasTouch:false,args:[`--window-size=${cfg.windowWidth||1280},1000`],serviceWorkers:'block'});
  try{
   await c.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===new URL(baseURL).origin&&!u.pathname.startsWith('/api/'))return r.continue();result.requests.push({path:u.pathname,method:r.request().method()});return r.abort();});
   const p=c.pages()[0];p.setDefaultTimeout(12000);
   await installTts(p);
   await p.goto('chrome://settings/appearance');
   result.native=await p.evaluate(async cfg=>{
    const call=(fn,...args)=>new Promise(resolve=>chrome.settingsPrivate[fn](...args,resolve));
    const fontSet=await call('setPref','webkit.webprefs.default_font_size',cfg.font,'');
    const zoomSet=await call('setDefaultZoom',cfg.zoom);
    return{fontSet,zoomSet,font:await call('getPref','webkit.webprefs.default_font_size'),zoom:await call('getDefaultZoom')};
   },cfg);
   assert.equal(result.native.font.value,cfg.font);assert.equal(result.native.zoom,cfg.zoom);
   if(cfg.width)await p.setViewportSize({width:cfg.width,height:900});
   await p.goto(baseURL+'/board/root');
   await p.locator('.CommunicationSupportPanel').waitFor();
   const skip=p.locator('[data-test-id="button-skip"]');if(await skip.isVisible())await skip.click();
   await p.locator('.CommunicationSupportPanel').getByRole('button',{name:'接收理解',exact:true}).click();
   const first=p.getByRole('button',{name:'开始使用',exact:true});if(await first.isVisible())await first.click();
   const workspace=p.getByRole('dialog',{name:/接收理解/}).filter({has:p.locator('#receiver-input')});
   await workspace.locator('#receiver-input').fill(source);
   await workspace.getByRole('button',{name:'生成图片序列',exact:true}).click();
   await workspace.getByRole('textbox',{name:'分词结果（可修改）'}).waitFor();
   const keeps=workspace.locator('.CommunicationSupportPanel__matchRow')
     .filter({has:p.locator('.CommunicationSupportPanel__missingPreview')})
     .getByRole('button',{name:'保留文字',exact:true});
   while(await keeps.count())await keeps.first().click();
   result.stages.review=await metrics(p,'[role="dialog"]:has(#receiver-input)');inspect(result,'review',result.stages.review);
   result.reviewCapture=await captureNative(c,p,path.join(root,`${runId}-${cfg.id}-review.png`));
   // Cancel the assistance dialog once, then reopen and explicitly confirm.
   await workspace.getByRole('button',{name:'全屏展示',exact:true}).click();
   await p.getByRole('button',{name:'返回复核',exact:true}).click();
   assert.equal(await workspace.locator('#receiver-input').inputValue(),source);
   await workspace.getByRole('button',{name:'全屏展示',exact:true}).click();
   await p.getByRole('button',{name:'我会辅助解释，继续展示',exact:true}).click();
   const display=p.locator('[role="dialog"]').filter({has:p.locator('.CommunicationSupportPanel__originalText')}).last();
   assert.equal(await display.locator('.CommunicationSupportPanel__originalText').innerText(),source);
   result.before=await p.evaluate(()=>JSON.parse(localStorage.getItem('cboard_communication_receiver_records')||'[]'));
   result.pictureIds=result.before.flatMap(record=>record.output.filter(item=>!item.textOnly&&item.image).map(item=>item.id));
   assert(result.pictureIds.length>=2,'Keep actual matched pictures; do not turn the entire test into text-only');
   result.stages.display=await metrics(p,'[role="dialog"]:has(.CommunicationSupportPanel__originalText)');inspect(result,'display',result.stages.display);
   const cards=display.locator('.CommunicationSupportPanel__displayItem');const cardCount=await cards.count();
   assert(cardCount>0);result.reachableCardPositions=[];result.cardGeometry=[];
   for(const index of [...new Set([0,Math.floor(cardCount/2),cardCount-1])]){
    const card=cards.nth(index);
    await card.evaluate(node=>node.scrollIntoView({block:'center',inline:'start'}));
    await expect.poll(async()=>card.evaluate(node=>{
     const r=node.getBoundingClientRect();return r.top>=-1&&r.bottom<=window.innerHeight+1&&r.left>=-1&&r.right<=window.innerWidth+1;
    }),{timeout:3000,intervals:[50,100,200],message:'Wait for the native scroll animation to put the complete card in view'}).toBe(true);
    const box=await card.evaluate(node=>node.getBoundingClientRect().toJSON());
    const automationBox=await card.boundingBox();const height=await p.evaluate(()=>window.innerHeight);const width=await p.evaluate(()=>window.innerWidth);
    result.cardGeometry.push({index,cssBox:box,automationBox,viewportHeight:height});
    assert(box&&box.top>=-1&&box.bottom<=height+1&&box.left>=-1&&box.right<=width+1,'First/middle/last sequence cards must be fully reachable in both axes in native CSS coordinates');
    result.reachableCardPositions.push(index);
   }
   const stop=display.getByRole('button',{name:'停止播报',exact:true});await stop.scrollIntoViewIfNeeded();await stop.click();
   const repeat=display.getByRole('button',{name:/^再说一次$|^再说$|^再听$|^再听一次$/}).first();
   result.displayButtons=await display.getByRole('button').allTextContents();
   assert.equal(await repeat.count(),1);await repeat.scrollIntoViewIfNeeded();await repeat.click();
   const segmented=display.getByRole('button',{name:'按原文分段阅读',exact:true});
   if(await segmented.count()&&await segmented.isEnabled()){
    await segmented.click();const next=display.getByRole('button',{name:'下一段',exact:true});if(await next.isEnabled())await next.click();
    const whole=display.getByRole('button',{name:'返回完整原句和图片',exact:true});await whole.click();
    assert.equal(await display.locator('.CommunicationSupportPanel__originalText').innerText(),source);
   }
   await display.locator('.CommunicationSupportPanel__reading').scrollIntoViewIfNeeded();
   result.displayCapture=await captureNative(c,p,path.join(root,`${runId}-${cfg.id}-display.png`));
   result.audio=await p.evaluate(()=>window.__cboardTtsHarness.calls);
   result.after=await p.evaluate(()=>JSON.parse(localStorage.getItem('cboard_communication_receiver_records')||'[]'));
   const identity=rows=>rows.map(({id,inputText,labels,output,pictogramSequence})=>({id,inputText,labels,output,pictogramSequence}));
   assert.deepEqual(identity(result.after),identity(result.before));result.snapshotExact=true;
   result.explicitRepeatFeedback=result.after.find(r=>r.id===result.before[0].id)?.patientFeedback;
   assert.equal(result.explicitRepeatFeedback,'repeat_requested');
   assert(result.audio.some(call=>call.text===source),'Replay must receive the complete source text');
   const back=display.locator('.MuiToolbar-root').getByRole('button').first();
   result.backLabel=await back.getAttribute('aria-label');await back.click();
   assert.equal(await workspace.locator('#receiver-input').inputValue(),source);
   assert.deepEqual(identity(await p.evaluate(()=>JSON.parse(localStorage.getItem('cboard_communication_receiver_records')||'[]'))),identity(result.before));
   result.returnToReviewExact=true;
   result.modelRequests=result.requests.filter(x=>/gpt|chat\/completions|funding|usage/.test(x.path));assert.equal(result.modelRequests.length,0);
   const view=result.stages.display.viewport;
   assert.equal(parseFloat(view.rootFont),cfg.font*0.875,'CBoard standard root must scale from browser default, preserving 14px at the default 16px');assert.equal(view.dpr,cfg.zoom);assert.equal(view.visualScale,1);
   if(cfg.width||cfg.windowWidth)assert.equal(view.innerWidth,320);
   result.completed=true;
  }catch(e){result.error=e.stack;result.completed=false;}
  finally{await c.close();report.cases.push(result);save();console.log(cfg.id,'completed',result.completed,'issues',result.issues.length,result.error?.slice(0,100));}
 }
 report.complete=report.cases.every(c=>c.completed);
 const base=report.cases.find(x=>x.id==='normal'),large=report.cases.find(x=>x.id==='default-font-32');
 const f=x=>parseFloat(x.stages.display.rows.find(n=>n.className==='CommunicationSupportPanel__originalText').font);
 report.defaultFontInheritance={normal:f(base),large:f(large),ratio:f(large)/f(base)};
 if(report.defaultFontInheritance.ratio<1.99)large.issues.push({stage:'display',type:'browser-default-font-not-inherited',...report.defaultFontInheritance});
 report.pass=report.complete&&report.cases.every(c=>!c.issues.length);save();
return report;
}
module.exports=run;
if(require.main===module)run().then(r=>{if(!r.pass)process.exitCode=1;}).catch(e=>{console.error(e);process.exitCode=1;save();});

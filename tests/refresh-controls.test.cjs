'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../refresh-controls.js'),'utf8');
function fixture(refresh=async()=>({ok:true})){
 const listeners={},nodes=new Map(),classes=new Set();
 const node=id=>({id,textContent:'',dataset:{},style:{},hidden:false,disabled:false,attributes:{},listeners:{},
  setAttribute(k,v){this.attributes[k]=v;},addEventListener(k,v){this.listeners[k]=v;},querySelector(){return null;},closest(){return null;},
  scrollHeight:100,clientHeight:100,scrollWidth:100,clientWidth:100,parentElement:null});
 const button=node('refresh'),status=node('status'),body=node('body');button.textContent='Refresh';body.appendChild=n=>{nodes.set('indicator',n);};
 nodes.set('refresh',button);nodes.set('status',status);
 const document={body,activeElement:body,documentElement:{classList:{toggle(k,on){on?classes.add(k):classes.delete(k);}}},scrollingElement:{scrollTop:0},
  getElementById:id=>nodes.get(id),createElement:()=>node('indicator'),querySelectorAll:()=>[],addEventListener:(k,v)=>{listeners[k]=v;}};
 let enabled=true,busy=false,currentScope='home',calls=0;
 const window={document,scrollY:0,scrollX:0,visualViewport:{scale:1},getComputedStyle:n=>n.overflow||{overflowY:'visible',overflowX:'visible'},
  scrollTo(options){this.scrollY=options.top;this.scrollX=options.left;},addEventListener(){}};
 vm.runInNewContext(source,{window,globalThis:window,Date,Promise,Error,setTimeout:()=>1,clearTimeout(){}});
 const api=window.RefreshControls.mount({button:'refresh',status:'status',enabled:()=>enabled,isBusy:()=>busy,scope:()=>currentScope,refresh:()=>{calls++;return refresh();}});
 function event(type,{x=0,y=0,touches=1,target=node('content')}={}){const e={touches:Array.from({length:touches},()=>({clientX:x,clientY:y})),target,cancelable:true,preventDefault(){this.prevented=true;}};listeners[type](e);return e;}
 return {api,window,button,status,event,node,nodes,document,get calls(){return calls;},enable:v=>enabled=v,busy:v=>busy=v,scope:v=>currentScope=v};
}
test('button and pull share one in-flight refresh and truthful completion',async()=>{
 let finish;const f=fixture(()=>new Promise(r=>finish=r));
 const a=f.api.run(),b=f.api.run();assert.equal(a,b);assert.equal(f.button.disabled,true);await Promise.resolve();assert.equal(f.calls,1);
 assert.equal(f.status.textContent,'Refreshing…');finish({ok:true});assert.equal(await a,true);assert.equal(f.button.disabled,false);assert.match(f.status.textContent,/Updated/);
});
test('deliberate downward release at the page top refreshes once',async()=>{
 const f=fixture();f.event('touchstart');const move=f.event('touchmove',{y:100});assert.equal(move.prevented,true);f.event('touchend');await f.api.run();assert.equal(f.calls,1);
});
test('short pulls, horizontal swipes, upward swipes and cancelled gestures do not refresh',async()=>{
 for(const spec of [{x:0,y:40},{x:100,y:100},{x:0,y:-20},{x:0,y:100,cancel:true}]){
  const f=fixture();f.event('touchstart');f.event('touchmove',spec);f.event(spec.cancel?'touchcancel':'touchend');await Promise.resolve();assert.equal(f.calls,0);
 }
});
test('scrolling below the top, editing fields, nested scrollers and zoom never trigger refresh',async()=>{
 for(const setup of [f=>{f.window.scrollY=20;},f=>{f.target=f.node('field');f.target.closest=()=>({});},f=>{f.target=f.node('nested');f.target.scrollHeight=300;f.target.overflow={overflowY:'auto',overflowX:'visible'};},f=>{f.target=f.node('rail');f.target.scrollWidth=500;f.target.overflow={overflowY:'visible',overflowX:'auto'};},f=>{f.window.visualViewport.scale=2;}]){
  const f=fixture();setup(f);f.event('touchstart',{target:f.target});f.event('touchmove',{y:120});f.event('touchend');await Promise.resolve();assert.equal(f.calls,0);
 }
});
test('multi-touch and page changes cancel an armed pull',async()=>{
 const f=fixture();f.event('touchstart');f.event('touchmove',{y:100,touches:2});f.event('touchend');await Promise.resolve();assert.equal(f.calls,0);
 f.event('touchstart');f.event('touchmove',{y:100});f.scope('other');f.event('touchend');await Promise.resolve();assert.equal(f.calls,0);
});
test('failure keeps retry available and never receives an updated timestamp',async()=>{
 const f=fixture(async()=>({ok:false,message:'Provider unavailable; previous results kept'}));
 assert.equal(await f.api.run(),false);assert.equal(f.api.lastUpdated,'');assert.match(f.status.textContent,/previous results kept/);assert.equal(f.button.disabled,false);assert.equal(f.status.dataset.state,'error');
});
test('disabled playback scope and an existing source request do not launch another request',async()=>{
 const f=fixture();f.enable(false);f.api.sync();assert.equal(f.button.hidden,true);await f.api.run();f.enable(true);f.busy(true);f.api.sync();await f.api.run();assert.equal(f.calls,0);
});
test('synchronous redraw restores scrolling and keyboard focus without reloading',()=>{
 const f=fixture();f.window.scrollY=422;const old=f.node('search');old.selectionStart=2;old.selectionEnd=4;f.document.activeElement=old;
 const next=f.node('search');next.focus=options=>{assert.equal(options.preventScroll,true);f.document.activeElement=next;};next.setSelectionRange=(a,b)=>{next.selection=[a,b];};
 f.window.RefreshControls.preserve(()=>{f.window.scrollY=0;f.document.activeElement=f.document.body;f.nodes.set('search',next);});
 assert.equal(f.window.scrollY,422);assert.equal(f.document.activeElement,next);assert.deepEqual(next.selection,[2,4]);
});

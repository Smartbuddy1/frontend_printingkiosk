'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const frontend=fs.existsSync(path.join(root,'frontend/super-admin.js'))?path.join(root,'frontend'):root;
const admin=fs.readFileSync(path.join(frontend,'super-admin.js'),'utf8');
function fn(source,name){const start=source.search(new RegExp(`(?:async )?function ${name}\\(`));assert.ok(start>=0,name);const tail=source.slice(start);const next=tail.slice(1).search(/\n(?:async )?function /);return next<0?tail:tail.slice(0,next+1);}
test('admin reports actual shared readiness without claiming credentials are pending or sending admin credentials',async()=>{
  let reply={ready:true,service:'printing-kiosk-digilocker'},requests=0;
  const note={outerHTML:''},ctx={state:{digilockerStatusCheckedAt:0},REAL_BACKEND_URL:'https://api.example.test',Date,AbortSignal,document:{querySelectorAll:()=>[note]},fetch:async(url,options)=>{
    requests++;assert.equal(url,'https://api.example.test/api/digilocker/health');assert.equal(options.credentials,'omit');assert.equal(options.headers,undefined);return {ok:true,json:async()=>reply};
  }};
  vm.createContext(ctx);vm.runInContext(fn(admin,'renderDigiLockerProviderStatus')+fn(admin,'refreshDigiLockerProviderStatus'),ctx);
  await ctx.refreshDigiLockerProviderStatus();assert.match(note.outerHTML,/DigiLocker connected/);assert.equal(ctx.state.digilockerProviderStatus,'ready');
  await ctx.refreshDigiLockerProviderStatus();assert.equal(requests,1,'polling is bounded');
  reply.ready=false;ctx.state.digilockerStatusCheckedAt=0;await ctx.refreshDigiLockerProviderStatus();assert.match(note.outerHTML,/temporarily unavailable/);
  ctx.fetch=async()=>{throw Error('offline');};ctx.state.digilockerStatusCheckedAt=0;await ctx.refreshDigiLockerProviderStatus();assert.match(note.outerHTML,/status unavailable/);assert.doesNotMatch(note.outerHTML,/connected/);
  assert.doesNotMatch(admin,/Provider (?:credentials are pending|setup pending)/);
});
test('assigned DigiLocker works without another Upload service or a legacy kiosk activation checkbox',async()=>{
  const services=[{id:'locker-only',mode:'digilocker',enabled:true}],requests=[];
  const state={mode:'customer',customerLanguage:'en',kioskCustomerSettings:{digilocker:false}};
  const ctx={window:{DigiLockerConfig:{enabled:true,hosted:true,apiBase:'https://api.example.test',translations:{en:{}}}},state,services,KIOSK_ID:'TEST-A',URL,AbortController,AbortSignal,WeakSet,
    serviceAvailableForKiosk:s=>s.enabled!==false,printerReadyForCustomerFlow:()=>true,render:()=>{},applyServicePrintDefaults:()=>{},clearCurrentFile:()=>{},stopUploadPolling:()=>{},stopPaymentPolling:()=>{},checkCustomerInactivityDeadline:()=>false,
    clearTimeout:()=>{},clearInterval:()=>{},setTimeout:()=>1,setInterval:()=>1,fetch:async(url,options={})=>{
      requests.push(String(url));if(String(url).endsWith('/sessions')){assert.equal(JSON.parse(options.body).kioskId,'TEST-A');return {ok:true,json:async()=>({sessionId:'offline-fixture',kioskSecret:'fixture',expiresAt:Date.now()+60000})};}
      return {ok:true,json:async()=>({kioskKey:'fixture'})};
    }};
  vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.join(frontend,'digilocker/kiosk.js'),'utf8'),ctx);
  assert.equal(ctx.window.DigilockerUI.serviceAvailable(),true);
  await ctx.window.DigilockerUI.start('locker-only');assert.equal(state.selectedService,'locker-only');assert.equal(state.step,1);assert.equal(requests.filter(p=>p.endsWith('/sessions')).length,1);
  ctx.window.DigilockerUI.cancel();services[0].enabled=false;const count=requests.length;
  await ctx.window.DigilockerUI.start('locker-only');assert.equal(requests.length,count);assert.equal(ctx.window.DigilockerUI.serviceAvailable(),false);
});

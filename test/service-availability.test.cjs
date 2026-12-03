'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
function functionSource(name) {
  const start=source.search(new RegExp(`(?:async )?function ${name}\\(`));
  assert.ok(start>=0,name);
  const tail=source.slice(start),next=tail.slice(1).search(/\n(?:async )?function /);
  return next<0?tail:tail.slice(0,next+1);
}
function rig(native=true) {
  const events={};let nativeUpdate,renders=0;
  const ctx={state:{mode:'customer',step:0,printer:{online:false,checking:true},printerHealth:{available:false},internetOnline:null},
    navigator:{onLine:true},DEMO_KIOSK_MODE:false,window:{addEventListener:(name,fn)=>events[name]=fn},
    render:()=>renders++,renderIdleScreensaver:()=>{},Date};
  if(native)ctx.window.kioskInternetStatus={onUpdate:fn=>nativeUpdate=fn};
  vm.createContext(ctx);
  for(const name of ['printerIssueStatus','customerSafePrinterMessage','customerPrinterIssueFromMessage','customerPrinterHealthIssue','customerPrinterAgentIssue','customerPrinterBlockIssue','printerReadyForCustomerFlow','customerKioskBlockStatus','customerInternetBlockStatus','preserveOfflinePayment','clearOfflinePaymentRecovery','expireOfflinePaymentFiles','settleOfflinePayment','reconcileOfflinePayment','initInternetStatusIpc'])vm.runInContext(functionSource(name),ctx);
  const initial=source.match(/internetOnline: (typeof window\.kioskInternetStatus[^\n]+),/)[1];
  ctx.state.internetOnline=vm.runInContext(initial,ctx);
  ctx.initInternetStatusIpc();
  return {ctx,events,report:value=>nativeUpdate(value),get renders(){return renders;},readyPrinter(){ctx.state.printer={online:true,checking:false,agent:'Running',statusText:'Ready'};}};
}

test('payment recovery reserves service admission only while private files are retained',()=>{
  const r=rig();r.readyPrinter();r.report({online:true});
  r.ctx.state.offlinePaymentRecovery={expired:false};assert.equal(r.ctx.printerReadyForCustomerFlow(),false);
  r.ctx.state.offlinePaymentRecovery.expired=true;assert.equal(r.ctx.printerReadyForCustomerFlow(),true);
});
test('startup remains blocked until both printer and native internet are confirmed',()=>{
  const r=rig();assert.equal(r.ctx.printerReadyForCustomerFlow(),false);
  assert.equal(r.ctx.customerInternetBlockStatus().kind,'checking-internet');
  r.readyPrinter();assert.equal(r.ctx.printerReadyForCustomerFlow(),false);
  r.report({online:true});assert.equal(r.ctx.printerReadyForCustomerFlow(),true);
  r.ctx.state.printer={online:false,checking:false,agent:'Offline'};
  assert.equal(r.ctx.printerReadyForCustomerFlow(),false);
  assert.equal(r.ctx.customerKioskBlockStatus().title,'Offline');
});
test('offline blocks immediately and reconnect waits for fresh native confirmation',()=>{
  const r=rig();r.readyPrinter();r.report({online:true});
  r.ctx.navigator.onLine=false;r.events.offline();assert.equal(r.ctx.printerReadyForCustomerFlow(),false);
  r.report({online:true});assert.equal(r.ctx.printerReadyForCustomerFlow(),true);
  r.ctx.navigator.onLine=true;r.events.online();assert.equal(r.ctx.printerReadyForCustomerFlow(),false);
  r.report({online:'true'});assert.equal(r.ctx.printerReadyForCustomerFlow(),false);
  r.report({online:true});assert.equal(r.ctx.printerReadyForCustomerFlow(),true);
  r.report({online:false});assert.equal(r.ctx.printerReadyForCustomerFlow(),false);
  assert.ok(r.renders>=4);
});
test('browser fallback requires a printer result and respects offline events',()=>{
  const r=rig(false);assert.equal(r.ctx.printerReadyForCustomerFlow(),false);
  r.readyPrinter();assert.equal(r.ctx.printerReadyForCustomerFlow(),true);
  r.ctx.navigator.onLine=false;r.events.offline();assert.equal(r.ctx.printerReadyForCustomerFlow(),false);
  r.ctx.navigator.onLine=true;r.events.online();assert.equal(r.ctx.printerReadyForCustomerFlow(),true);
});
test('all printer faults and visible offline notices block service admission',()=>{
  const r=rig();r.readyPrinter();r.report({online:true});
  for(const fault of [{online:false},{workOffline:true},{paperJam:true},{paper:false},{doorOpen:true},{tonerEmpty:true},{outputBinFull:true},{serviceRequested:true},{queueError:true},{errorMessage:'Printer unavailable'}]){
    r.ctx.state.printerHealth={available:true,online:true,ready:true,paper:true,...fault};
    assert.equal(r.ctx.printerReadyForCustomerFlow(),false,JSON.stringify(fault));
  }
  r.ctx.state.printerHealth={available:true,online:true,ready:true,paper:true};
  assert.equal(r.ctx.printerReadyForCustomerFlow(),true);
  r.ctx.state.customerPrinterNotice={kind:'offline',title:'Offline'};
  assert.equal(r.ctx.printerReadyForCustomerFlow(),false);
});
test('offline card-body clicks cannot enter upload, scan, forms or DigiLocker',async()=>{
  const r=rig(),ctx=r.ctx;
  ctx.services=[{id:'print',mode:'upload'},{id:'scan',mode:'scan'},{id:'forms',mode:'form'},{id:'locker',mode:'digilocker'}];
  Object.assign(ctx,{serviceAvailableForKiosk:()=>true,isDigiLockerService:s=>s.mode==='digilocker'});
  ctx.window.DigilockerUI={start:()=>assert.fail('DigiLocker entered offline')};
  const begin=source.indexOf('async function handleClick(event) {'),end=source.indexOf('\n  if (target.dataset.adminPage)',begin);
  vm.runInContext(source.slice(begin,end)+'\n}',ctx);
  for(const service of ctx.services){
    await ctx.handleClick({target:{closest:()=>({dataset:{service:service.id}})}});
    assert.equal(ctx.state.step,0);
  }
});
for(const file of ['digilocker/kiosk.js'])test(`${file}: direct entry is blocked before any session request`,async()=>{
  const r=rig();r.readyPrinter();r.report({online:false});const ctx=r.ctx;
  ctx.window.DigiLockerConfig={enabled:true,preview:true};
  Object.assign(ctx,{AbortController,services:[{id:'print',mode:'upload'},{id:'locker',mode:'digilocker'}],customerServices:()=>ctx.services,isFormTemplateService:()=>false,serviceAvailableForKiosk:()=>true,fetch:()=>assert.fail('Session request while offline')});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),ctx);
  await ctx.window.DigilockerUI.start('locker');assert.equal(ctx.state.step,0);
});
test('low ink and toner remain admin warnings without blocking any service; mixed faults still block',()=>{
 const r=rig();r.readyPrinter();r.report({online:true});
 for(const message of ['Toner low','Low toner','Ink low','Low ink','Toner level is low','Very low toner']) {
  r.ctx.state.printerHealth={available:true,online:true,ready:true,paper:true,tonerLow:true,errorMessage:message};
  assert.equal(r.ctx.printerReadyForCustomerFlow(),true,message);
  assert.equal(r.ctx.state.printerHealth.errorMessage,message);
  for(const fault of [{paperJam:true},{paper:false},{doorOpen:true},{queueError:true},{online:false},{tonerEmpty:true},{serviceRequested:true}]) {
   Object.assign(r.ctx.state.printerHealth,fault);assert.equal(r.ctx.printerReadyForCustomerFlow(),false,JSON.stringify(fault));
   r.ctx.state.printerHealth={available:true,online:true,ready:true,paper:true,tonerLow:true,errorMessage:message};
  }
 }
});


test('public badge label and colour agree through supply warning, fault and reconnect transitions',()=>{
 const r=rig();r.readyPrinter();r.report({online:true});r.ctx.uiIcon=()=>'';
 for(const name of ['renderCustomerPrinterStatusBadge','renderNmcKioskStatus'])vm.runInContext(functionSource(name),r.ctx);
 const check=(online)=>{
  const badge=r.ctx.renderCustomerPrinterStatusBadge();
  assert.match(badge,new RegExp('class="kiosk-public-printer-status status-'+(online?'online':'offline')+'"'));
  assert.match(badge,new RegExp('class="printer-status-text">'+(online?'Online':'Offline')+'<'));
  assert.match(r.ctx.renderNmcKioskStatus(),new RegExp('is-'+(online?'online':'offline')));
 };
 for(const message of ['Toner low','Very low toner','Ink low','']){
  r.ctx.state.printerHealth={available:true,online:true,ready:true,paper:true,tonerLow:!!message,errorMessage:message};
  check(true);
  r.ctx.state.printerHealth.paperJam=true;check(false);
  r.ctx.state.printerHealth.paperJam=false;check(true);
  r.report({online:false});check(false);r.report({online:true});check(true);
  assert.equal(r.ctx.state.printerHealth.errorMessage,message,'Admin warning remains available');
 }
});

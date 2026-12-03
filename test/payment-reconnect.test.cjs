'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
function rig(){
 let now=1000,prints=0,resets=0,orders=0,calls=0;const events={};
 const state={mode:'customer',step:3,activeJobId:'same-job',paymentStatus:'Waiting',paymentOrder:{paymentId:'same-payment',qrSvg:'original'},internetOnline:true,files:[{printContentBase64:'private'}],selectedService:'print'};
 const c={state,document:{getElementById:()=>null},Date:{now:()=>now},AbortSignal,window:{addEventListener:(n,f)=>events[n]=f,setTimeout:()=>1,clearTimeout(){ }},navigator:{onLine:true},setInterval:()=>1,clearInterval(){},isMobilePaymentEntry:false,
 CUSTOMER_INACTIVITY_TIMEOUTS:{payment:180000,error:30000},PAYMENT_STATUS_POLL_MS:5000,BACKEND_URL:'http://fixture.test',currentJobId:()=>state.activeJobId,
 jobFiles:()=>state.files,isFormTemplateService:()=>false,paymentVerificationInProgress:()=>state.paymentBusy,printingInProgress:()=>state.paymentStatus==='Success',idleScreensaverHasUsableMedia:()=>false,
 updateCustomerIdleNotice(){},refreshPrinterStatus(){},renderIdleScreensaver(){},settleOfflinePayment:()=>false,reconcileOfflinePayment(){},clearOfflinePaymentRecovery(){},preserveOfflinePayment(){throw Error('Must not reserve payment on Home');},
 resetCustomer(){resets++;state.step=0;state.activeJobId=null;state.paymentOrder=null;state.files=[];state.paymentReconnectDeadline=0;state.paymentStatusRequest=null;c.stopPaymentPolling();c.stopCustomerInactivityTimer();},
 render(){c.scheduleCustomerInactivityTimer();},beginPrintFlowAfterPayment(){prints++;state.step=4;},startRazorpayPayment(){orders++;},fetch:async()=>{calls++;return {ok:true,json:async()=>({paymentStatus:'Payment Pending'})};}};
 vm.createContext(c);
 for(const name of ['stopPaymentPolling','checkKioskPaymentStatus','startPaymentPolling','pollCurrentPayment','stopCustomerInactivityTimer','customerInactivityScreenKey','scheduleCustomerInactivityTimer','checkCustomerInactivityDeadline','initInternetStatusIpc']){
  const a=source.search(new RegExp('(?:async )?function '+name+'\\('));vm.runInContext(source.slice(a,source.indexOf('\n}',a)+2),c);
 }
 c.initInternetStatusIpc();c.render();
 return {c,state,events,advance:ms=>now+=ms,get prints(){return prints;},get resets(){return resets;},get orders(){return orders;},get calls(){return calls;}};
}
test('offline retains same QR/files and original deadline; repeated offline and reconnect never extend it',async()=>{
 const r=rig(),order=r.state.paymentOrder,deadline=r.state.customerInactivityDeadline;r.advance(60000);r.events.offline();
 await r.c.pollCurrentPayment();assert.equal(r.state.step,3);assert.equal(r.state.paymentOrder,order);assert.equal(r.state.files.length,1);assert.equal(r.state.paymentReconnectDeadline,deadline);
 r.advance(30000);r.events.offline();r.events.online();assert.equal(r.state.customerInactivityDeadline,deadline);assert.equal(r.orders,0);assert.equal(r.resets,0);
});
test('reconnected verified same payment prints once even with duplicate status responses',async()=>{
 const r=rig();r.events.offline();await new Promise(setImmediate);
 r.c.fetch=async()=>({ok:true,json:async()=>({paymentStatus:'Payment Success'})});
 r.events.online();await new Promise(setImmediate);await r.c.pollCurrentPayment();
 assert.equal(r.prints,1);assert.equal(r.orders,0);assert.equal(r.state.paymentStatus,'Success');
});
test('offline timeout closes session, clears files, and a late verified response cannot print',async()=>{
 const r=rig();let reply;r.c.fetch=()=>new Promise(resolve=>reply=resolve);r.events.offline();
 r.advance(180001);r.c.checkCustomerInactivityDeadline();assert.equal(r.resets,1);assert.equal(r.state.files.length,0);
 reply({ok:true,json:async()=>({paymentStatus:'Payment Success'})});await new Promise(setImmediate);assert.equal(r.prints,0);assert.equal(r.state.step,0);
});
test('success arriving after deadline cannot beat a suspended browser timer',async()=>{
 const r=rig();let reply;r.c.fetch=()=>new Promise(resolve=>reply=resolve);r.events.offline();r.advance(180001);
 reply({ok:true,json:async()=>({paymentStatus:'Payment Success'})});await new Promise(setImmediate);assert.equal(r.prints,0);assert.equal(r.resets,1);
});
test('failed old payment is not replaced during reconnect recovery',async()=>{
 const r=rig();r.c.fetch=async()=>({ok:true,json:async()=>({paymentStatus:'Payment Failed'})});r.events.offline();await new Promise(setImmediate);
 assert.equal(r.orders,0);assert.equal(r.state.paymentOrder.paymentId,'same-payment');assert.equal(r.state.paymentStatus,'Failed');assert.equal(r.state.customerInactivityTimerKey,'payment');
});
test('polls are single flight, bounded, and network errors do not replace the payment timer',async()=>{
 const r=rig();let reject,options;r.c.fetch=(url,opt)=>{options=opt;return new Promise((_,fail)=>reject=fail);};r.events.offline();const request=r.state.paymentStatusRequest;
 await r.c.pollCurrentPayment();assert.equal(r.state.paymentStatusRequest,request);assert.ok(options.signal);reject(Error('network error'));await new Promise(setImmediate);
 assert.equal(r.state.paymentError,'');assert.equal(r.state.customerInactivityTimerKey,'payment');assert.equal(r.state.paymentStatusRequest,null);
});
test('loss during QR creation gets bounded waiting without creating another order',async()=>{
 const r=rig();r.state.paymentOrder=null;r.state.paymentBusy=true;r.state.paymentStatus='Creating';r.c.render();r.events.offline();
 assert.equal(r.state.step,3);assert.equal(r.state.customerInactivityTimerKey,'payment');r.advance(180001);r.c.checkCustomerInactivityDeadline();assert.equal(r.resets,1);assert.equal(r.orders,0);
});

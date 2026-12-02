'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
test('dashboard selects only enrolled devices that trust the chosen release',async()=>{
 const kiosks=[{kioskId:'OLD',managedUpdatePolicy:'application-v2',managedUpdateEnabled:true,managedUpdateChannel:'production'},
 {kioskId:'NEW',managedUpdatePolicy:'application-v2',managedUpdateEnabled:true,managedUpdateChannel:'production',managedUpdateSigningKeyIds:['newpc']},
 {kioskId:'OTHER-CHANNEL',managedUpdatePolicy:'application-v2',managedUpdateEnabled:true,managedUpdateChannel:'staging',managedUpdateSigningKeyIds:['newpc']},
 {kioskId:'KIOSK-01',managedUpdatePolicy:'application-v2',managedUpdateEnabled:true,managedUpdateChannel:'production',managedUpdateSigningKeyIds:['newpc']}];
 const context={window:{},data:name=>name==='kiosks'?kiosks:[],render:()=>{},renderHeader:()=>'',escapeHtml:s=>s,formatDateTime:s=>s};
 vm.createContext(context);vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../assets/managed-updates.js'),'utf8'),context);
 const input={type:'change',target:{dataset:{managedFile:''},files:[{name:'release.pkrelease',size:100,text:async()=>JSON.stringify({manifest:{format:'printing-kiosk-files-v1',policy:'application-v2',channel:'production',version:'1.2.20-rc.24.1',signingKeyId:'newpc',sizeBytes:10},artifact:'e30='})}]}};
 await context.window.ManagedUpdates.input(input);
 const markup=context.window.ManagedUpdates.render();
 assert.match(markup,/data-managed-kiosk="NEW"/);
 for(const id of ['OLD','OTHER-CHANNEL','KIOSK-01'])assert.ok(!markup.includes('data-managed-kiosk="'+id+'"'),id);
});

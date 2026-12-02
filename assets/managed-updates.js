/* Super Admin release control. Signing keys never enter the browser. */
(() => {
  'use strict';
  const policy='application-v2', format='printing-kiosk-files-v1';
  let payload=null, selected=new Set(), busy=false, message='', error='', generation=0;
  const eligible=()=>data('kiosks').filter(k=>k.managedUpdateEnabled && k.managedUpdatePolicy===policy && (!payload || (k.managedUpdateChannel===payload.manifest.channel && (k.managedUpdateSigningKeyIds||['primary']).includes(payload.manifest.signingKeyId) && !(k.kioskId==='KIOSK-01'&&payload.manifest.signingKeyId!=='primary'))));
  const rows=()=>data('releases').filter(r=>r.format===format && r.policy===policy);
  const recent=k=>{const t=Date.parse(k.managedUpdateLastCheckAt);return Number.isFinite(t)&&Date.now()-t>=0&&Date.now()-t<120000;};
  const e=s=>escapeHtml(String(s??''));
  function reset(){generation++;payload=null;selected.clear();busy=false;message='';error='';}
  function markup(){
    const kiosks=eligible(), releases=rows();
    return `${renderHeader('Kiosk Updates','Upload a signed update, choose new kiosks, and track installation.')}
      <div class="managed-updates">
        ${message?`<p role="status" class="save-note">${e(message)}</p>`:''}
        ${error?`<p role="alert" class="update-error">${e(error)}</p>`:''}
        <section class="module-card">
          <h2>Publish an update</h2>
          <p>For kiosks installed with the new remote-update setup. Existing installations are excluded.</p>
          <label class="setting-field">Signed release file
            <input type="file" accept=".pkrelease" data-managed-file ${busy?'disabled':''} />
          </label>
          ${payload?`<p><strong>${e(payload.manifest.version)}</strong> · ${e(payload.manifest.channel)} · ${(payload.manifest.sizeBytes/1048576).toFixed(1)} MB</p><p>${e(payload.manifest.notes||'')}</p>`:'<p class="helper-text">Choose the .pkrelease produced with the release signing tool.</p>'}
          <fieldset ${busy?'disabled':''}><legend>Choose kiosks</legend>
          <div class="managed-kiosk-choices">${kiosks.map(k=>`<label><input type="checkbox" data-managed-kiosk="${e(k.kioskId)}" ${selected.has(k.kioskId)?'checked':''} /> <strong>${e(k.kioskId)}</strong> ${e(k.name)} <small>${recent(k)?'Recent check-in':'No recent check-in'}</small></label>`).join('')||'<p>No compatible enrolled kiosks for this release. Check that the new setup is installed and has checked in.</p>'}</div></fieldset>
          <div class="flow-actions"><button class="primary-button" data-managed-action="publish" ${busy||!payload||!selected.size?'disabled':''}>${busy?'Working…':'Publish to selected kiosks'}</button><button class="ghost-button" data-managed-action="refresh" ${busy?'disabled':''}>Refresh status</button><button class="ghost-button" data-managed-action="reset" ${busy?'disabled':''}>Clear</button></div>
          <p class="helper-text">Publishing queues the update. It installs when the kiosk is online and idle, with no pending payment or print job.</p>
        </section>
        <section class="module-card"><h2>Release history</h2><div class="table-wrap"><table><thead><tr><th>Version</th><th>Kiosks</th><th>Status</th><th>Action</th></tr></thead><tbody>
          ${releases.map(r=>`<tr><td>${e(r.version)}<br><small>${e(r.channel)}</small></td><td>${e(r.targetKioskIds?.join(', '))}</td><td>${r.active?'Active':'Paused'}</td><td><button class="ghost-button" data-managed-action="${r.active?'pause':'resume'}" data-managed-release="${e(r.releaseId)}" ${busy?'disabled':''}>${r.active?'Pause':'Resume'}</button></td></tr>`).join('')||'<tr><td colspan="4">No new-install releases published.</td></tr>'}
        </tbody></table></div></section>
        <section class="module-card"><h2>Kiosk status</h2><div class="table-wrap"><table><thead><tr><th>Kiosk</th><th>Installed version</th><th>Update status</th><th>Last check-in</th></tr></thead><tbody>
          ${data('kiosks').map(k=>`<tr><td>${e(k.kioskId)}<br><small>${k.managedUpdatePolicy===policy?'New remote-update setup':'Existing setup · not targeted here'}</small></td><td>${e(k.managedVersion||'Not reported')}</td><td>${e(k.managedUpdateStatus||'Not reported')}${k.managedUpdateTarget?` → ${e(k.managedUpdateTarget)}`:''}<br><small>${e(k.managedUpdateError||'')}</small></td><td>${e(k.managedUpdateLastCheckAt?formatDateTime(k.managedUpdateLastCheckAt):'Never')}<br><small>${recent(k)?'Recent check-in':'No recent check-in'}</small></td></tr>`).join('')||'<tr><td colspan="4">No kiosks yet.</td></tr>'}
        </tbody></table></div></section>
      </div>`;
  }
  async function input(event){
    const el=event.target;
    if(el.dataset.managedKiosk!==undefined){el.checked?selected.add(el.dataset.managedKiosk):selected.delete(el.dataset.managedKiosk);render();return true;}
    if(el.dataset.managedFile===undefined)return false;
    // Both input and change are wired by the host page; read each selection once.
    if(event.type!=='change')return true;
    const file=el.files?.[0], epoch=++generation;payload=null;selected.clear();error='';message='';
    if(!file){render();return true;}
    try{
      if(!file.name.endsWith('.pkrelease')||file.size>90*1024*1024)throw Error('Choose a signed .pkrelease file smaller than 90 MB.');
      const candidate=JSON.parse(await file.text());if(epoch!==generation)return true;
      const m=candidate.manifest;
      if(m?.format!==format||m.policy!==policy||!['production','staging'].includes(m.channel)||typeof candidate.artifact!=='string'||!Number.isSafeInteger(m.sizeBytes)||m.sizeBytes<1||m.sizeBytes>64*1024*1024)throw Error('This file is not a supported new-install release.');
      payload=candidate;message='Release loaded. Select kiosks to publish. The server will verify the signature and file hashes.';
    }catch(ex){error=ex.message||'Release could not be read.';}
    render();return true;
  }
  async function click(event){
    const button=event.target.closest('[data-managed-action]');if(!button)return false;
    if(busy||button.disabled)return true;
    const action=button.dataset.managedAction;
    if(action==='reset'){reset();render();return true;}
    busy=true;error='';message='';render();const epoch=generation;
    try{
      if(action==='publish'){
        if(!payload||!selected.size)throw Error('Select a release and at least one kiosk.');
        await loadSnapshot({quiet:true});
        const ids=[...selected].sort(), allowed=new Set(eligible().map(k=>k.kioskId));
        if(ids.some(id=>!allowed.has(id)))throw Error('A kiosk assignment or channel changed. Select the eligible kiosks again.');
        const caps=await fetchJson('/api/super-admin/managed-update/capabilities');
        if(!caps.policies?.includes(policy))throw Error('Backend update support must be deployed first.');
        if(!await window.customConfirm(`Queue ${payload.manifest.version} for ${ids.join(', ')}?`))return true;
        if(epoch!==generation||!state.authed)return true;
        const idBytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([payload.manifest.sha256,ids])));
        const releaseId='REL-ADMIN-'+Array.from(new Uint8Array(idBytes),b=>b.toString(16).padStart(2,'0')).join('').slice(0,32);
        await fetchJson('/api/super-admin/managed-update/artifacts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
        if(epoch!==generation||!state.authed)return true;
        const existing=data('releases').find(r=>r.releaseId===releaseId);
        if(existing&&(existing.sha256!==payload.manifest.sha256||existing.policy!==policy||JSON.stringify([...existing.targetKioskIds].sort())!==JSON.stringify(ids)))throw Error('Conflicting release record. Refresh and review before retrying.');
        await fetchJson('/api/super-admin/releases'+(existing?'/'+encodeURIComponent(releaseId):''),{method:existing?'PATCH':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(existing?{active:true}:{...payload.manifest,releaseId,targetKioskIds:ids,rolloutPercentage:0,active:true,mandatory:false})});
        message=`Queued for ${ids.join(', ')}. Check device status for installation confirmation.`;
      }else if(action==='pause'||action==='resume'){
        const release=rows().find(r=>r.releaseId===button.dataset.managedRelease);if(!release)throw Error('Release not found. Refresh status.');
        if(!await window.customConfirm(`${action==='pause'?'Pause':'Resume'} ${release.version} for ${release.targetKioskIds.join(', ')}?`))return true;
        if(epoch!==generation||!state.authed)return true;
        await fetchJson('/api/super-admin/releases/'+encodeURIComponent(release.releaseId),{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({active:action==='resume'})});
        message=action==='pause'?'New installations of this release are paused. An apply already in progress may finish.':'Release resumed for its selected kiosks.';
      }
      await loadSnapshot({quiet:true});
    }catch(ex){error=ex.message||'Update operation failed.';}
    finally{if(epoch===generation){busy=false;render();}}
    return true;
  }
  window.ManagedUpdates={render:markup,input,click,reset};
})();

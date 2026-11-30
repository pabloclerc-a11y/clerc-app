(function(){
'use strict';
const base='https://qmycdyktiyxlnnawbreb.supabase.co',pub='sb_publishable_NmFWm-EpRHZrOUSQF9BFfw_GcGW0xy9',sessionKey='clerc_cloud_session_v1';
const $=id=>document.getElementById(id);
const host=$('exportClients')?.closest('.transfer-box');if(!host)return;
const box=document.createElement('div');box.className='transfer-box';box.innerHTML='<strong>☁ Sincronización entre ordenador y móvil</strong><p>Utiliza la misma cuenta en ambos dispositivos. Tus clientes no se publican en GitHub.</p><div id="cloudLogin"><input id="cloudEmail" type="email" placeholder="Correo electrónico"><input id="cloudPass" type="password" placeholder="Contraseña"><button type="button" id="cloudEnter">Entrar</button> <button type="button" id="cloudSignup">Crear cuenta</button> <button type="button" id="cloudRecover">¿Olvidaste tu contraseña?</button></div><div id="cloudReset" hidden><input id="cloudNewPass" type="password" placeholder="Nueva contraseña"><button type="button" id="cloudChangePass">Guardar contraseña</button></div><div id="cloudActive" hidden><span id="cloudWho"></span> <button type="button" id="cloudSync">Sincronizar ahora</button> <button type="button" id="cloudLogout">Salir</button></div><p id="cloudStatus" role="status">Sin conectar. Los datos locales permanecen intactos.</p>';
host.parentNode.insertBefore(box,host);
const quick=document.createElement('button');quick.type='button';quick.className='btn primary';quick.textContent='☁ INICIAR SESIÓN EN LA NUBE';quick.style='margin:12px 0;padding:12px;font-weight:bold';
quick.onclick=()=>{box.scrollIntoView({behavior:'smooth',block:'center'});if(!$('cloudLogin').hidden)$('cloudEmail').focus()};
box.insertBefore(quick,box.firstChild);

let auth=null,busy=false,queued=false;
function status(s){$('cloudStatus').textContent=s}
function display(){let yes=!!auth?.access_token;quick.textContent=yes?'☁ NUBE CONECTADA · VER SINCRONIZACIÓN':'☁ INICIAR SESIÓN EN LA NUBE';$('cloudLogin').hidden=yes;$('cloudActive').hidden=!yes;$('cloudWho').textContent=yes?(auth.user?.email||'Cuenta conectada'):''}
async function req(path,options={}){let h={'apikey':pub,'Content-Type':'application/json',...(auth?.access_token?{'Authorization':'Bearer '+auth.access_token}:{}),...(options.headers||{})};let r=await fetch(base+path,{...options,headers:h}),t=await r.text(),d;try{d=t?JSON.parse(t):null}catch{d=t}if(!r.ok)throw Error(d?.msg||d?.message||d?.error_description||d?.error||'Error '+r.status);return d}
function setAuth(d){auth=d;localStorage.setItem(sessionKey,JSON.stringify(d));display()}
async function ensure(){if(!auth)return false;if(!navigator.onLine){status('Sin conexión. Sesión conservada; sincronización pendiente.');return false}if(auth.expires_at&&Date.now()<auth.expires_at*1000-60000)return true;if(!auth.refresh_token)return true;try{let d=await req('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:JSON.stringify({refresh_token:auth.refresh_token})});d.expires_at=Math.floor(Date.now()/1000)+(d.expires_in||3600);setAuth(d);return true}catch(e){status('No se pudo renovar la sesión. Se conservan tus datos y la sesión; se reintentará al recuperar conexión. Si persiste, volvé a iniciar sesión.');return false}}
const deletedKey='clerc_deleted_clients_v1';
function deleted(){try{return JSON.parse(localStorage.getItem(deletedKey)||'{}')}catch{return {}}}
function saveDeleted(d){localStorage.setItem(deletedKey,JSON.stringify(d))}
window.clercDeleteClient=async function(id){
 if(!auth){throw Error('Conectate a la nube antes de eliminar un cliente.')}
 if(!await ensure())throw Error('Volvé a iniciar sesión en la nube.');
 const user=await req('/auth/v1/user');
 if(!user?.id)throw Error('No se pudo comprobar la cuenta.');
 const a=load(),client=a.find(x=>String(x.id)===String(id));
 if(!client)throw Error('No se encontró el cliente.');
 const backupKey='clerc_before_delete_'+Date.now();
 localStorage.setItem(backupKey,JSON.stringify(a));
 const d=deleted();d[String(id)]=new Date().toISOString();saveDeleted(d);
 try{
  await req('/rest/v1/clerc_v18_sync?owner_id=eq.'+encodeURIComponent(user.id)+'&record_id=eq.'+encodeURIComponent(String(id)),{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({payload:{id:String(id),_deleted:true},updated_at:new Date().toISOString()})}).then(rows=>{if(!Array.isArray(rows)||rows.length!==1)throw Error('No se confirmó el borrado en la nube.')});
  const p=pending();delete p[String(id)];savePending(p);
  localStorage.setItem(KEY,JSON.stringify(a.filter(x=>String(x.id)!==String(id))));
  render();renderPending();document.dispatchEvent(new Event('clerc-client-changed'));
  return true;
 }catch(e){const next=deleted();delete next[String(id)];saveDeleted(next);throw e}
};
const dirtyKey='clerc_sync_pending_v2';
function pending(){try{return JSON.parse(localStorage.getItem(dirtyKey)||'{}')}catch{return {}}}
function savePending(p){localStorage.setItem(dirtyKey,JSON.stringify(p))}
const oldStore=store;
store=function(records){
 const before=new Map(load().filter(x=>x?.id).map(x=>[String(x.id),JSON.stringify(x)]));
 const p=pending();
 const removed=deleted();
 for(const x of records){if(!x?.id||removed[String(x.id)])continue;const id=String(x.id),value=JSON.stringify(x);if(before.get(id)!==value)p[id]=value}
 savePending(p);
 oldStore(records);
 if(auth)sync();
};
const blockKey='clerc_crew_blocks_v1',blockPending='clerc_crew_blocks_pending_v1',blockPrefix='crewblock:';
function readJson(key,fallback){try{return JSON.parse(localStorage.getItem(key)||JSON.stringify(fallback))}catch{return fallback}}
async function syncBlocks(user,remote){
 const local=readJson(blockKey,[]),changes=readJson(blockPending,{});
 const cloud=new Map((remote||[]).filter(r=>String(r.record_id).startsWith(blockPrefix)).map(r=>[String(r.record_id).slice(blockPrefix.length),r.payload]));
 const merged=new Map([...cloud].filter(([,p])=>p&&!p._deleted&&p.block).map(([id,p])=>[id,p.block]));
 const writes=[];
 for(const [id,change] of Object.entries(changes)){
  if(change===null){merged.delete(id);writes.push({owner_id:user.id,record_id:blockPrefix+id,payload:{_deleted:true},updated_at:new Date().toISOString()})}
  else{merged.set(id,change);writes.push({owner_id:user.id,record_id:blockPrefix+id,payload:{block:change},updated_at:new Date().toISOString()})}
 }
 for(const b of local)if(b?.id&&!cloud.has(String(b.id))&&!Object.prototype.hasOwnProperty.call(changes,String(b.id))){
  merged.set(String(b.id),b);
  writes.push({owner_id:user.id,record_id:blockPrefix+b.id,payload:{block:b},updated_at:new Date().toISOString()});
 }
 if(writes.length){
  await req('/rest/v1/clerc_v18_sync?on_conflict=owner_id,record_id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify(writes)});
  const latest=readJson(blockPending,{});
  for(const [id,change] of Object.entries(changes))if(JSON.stringify(latest[id])===JSON.stringify(change))delete latest[id];
  localStorage.setItem(blockPending,JSON.stringify(latest));
 }
 for(const [id,change] of Object.entries(readJson(blockPending,{})))if(change===null)merged.delete(id);else merged.set(id,change);
 const result=[...merged.values()];
 if(JSON.stringify(result)!==JSON.stringify(local)){
  localStorage.setItem('clerc_blocks_backup_'+new Date().toISOString().slice(0,10),JSON.stringify(local));
  localStorage.setItem(blockKey,JSON.stringify(result));
  document.dispatchEvent(new Event('clerc-blocks-changed'));
 }
 return result.length;
}
async function syncEmployees(user,remote){
 const key='clerc_employees_v1',pk='clerc_employees_pending_v1',prefix='employee:';
 const local=readJson(key,[]),changes=readJson(pk,{}),cloud=new Map(remote.filter(r=>String(r.record_id).startsWith(prefix)).map(r=>[String(r.record_id).slice(prefix.length),r.payload.employee]).filter(([,e])=>e));
 const writes={...changes};for(const e of local)if(!cloud.has(e.id)&&!writes[e.id])writes[e.id]=e;
 if(Object.keys(writes).length){await req('/rest/v1/clerc_v18_sync?on_conflict=owner_id,record_id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify(Object.values(writes).map(e=>({owner_id:user.id,record_id:prefix+e.id,payload:{employee:e},updated_at:new Date().toISOString()})))});const latest=readJson(pk,{});for(const [id,e] of Object.entries(writes)){cloud.set(id,e);if(JSON.stringify(latest[id])===JSON.stringify(e))delete latest[id]}localStorage.setItem(pk,JSON.stringify(latest))}
 for(const [id,e] of Object.entries(readJson(pk,{})))cloud.set(id,e);
 localStorage.setItem(key,JSON.stringify([...cloud.values()]));document.dispatchEvent(new Event('clerc-employees-changed'));
}
async function sync(){
 if(!auth)return;
 if(busy){queued=true;return}
 busy=true;
 try{
  if(!await ensure())return;
  status('Sincronizando…');
  const user=await req('/auth/v1/user');
  if(!user.id)throw Error('No se pudo identificar la cuenta');
  const remote=await req('/rest/v1/clerc_v18_sync?select=record_id,payload,updated_at&owner_id=eq.'+encodeURIComponent(user.id));
  const blockCount=await syncBlocks(user,remote); await syncEmployees(user,remote||[]);
  const tombstones=deleted();for(const r of (remote||[]).filter(r=>!String(r.record_id).startsWith(blockPrefix)&&!String(r.record_id).startsWith('employee:'))){if(r.payload?._deleted)tombstones[String(r.record_id)]=r.updated_at||new Date().toISOString()}saveDeleted(tombstones);const remoteMap=new Map((remote||[]).filter(r=>!String(r.record_id).startsWith(blockPrefix)&&!String(r.record_id).startsWith('employee:')&&r.payload?.id&&!r.payload?._deleted&&!tombstones[String(r.record_id)]).map(r=>[String(r.record_id),r.payload]));
  const local=load();
  const localMap=new Map(local.filter(x=>x?.id&&!tombstones[String(x.id)]).map(x=>[String(x.id),x]));
  const changes=pending();
  const uploads=[];
  for(const [id,x] of localMap){
   if(changes[id]){try{uploads.push(JSON.parse(changes[id]))}catch{uploads.push(x)}}
   else if(!remoteMap.has(id))uploads.push(x);
  }
  if(uploads.length){
   await req('/rest/v1/clerc_v18_sync?on_conflict=owner_id,record_id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify(uploads.map(x=>({owner_id:user.id,record_id:String(x.id),payload:x,updated_at:new Date().toISOString()})))});
   for(const x of uploads)remoteMap.set(String(x.id),x);
   const next=pending();
   for(const x of uploads){const id=String(x.id);if(next[id]===changes[id])delete next[id]}
   savePending(next);
  }
  const stillPending=pending();
  const merged=new Map(remoteMap);
  for(const [id,x] of localMap){if(stillPending[id])merged.set(id,x)}
  const result=[...merged.values()].filter(x=>!tombstones[String(x.id)]);
  if(JSON.stringify(result)!==JSON.stringify(local)){
   localStorage.setItem('clerc_sync_backup_'+new Date().toISOString().slice(0,10),JSON.stringify(local));
   localStorage.setItem(KEY,JSON.stringify(result));
   render();renderPending();document.dispatchEvent(new Event('clerc-client-changed'));
  }
  status('Sincronizados '+result.length+' clientes y '+blockCount+' bloqueos.');
 }catch(e){status('No se pudo sincronizar: '+e.message)}
 finally{busy=false;if(queued){queued=false;sync()}}
}
$('cloudEnter').onclick=async()=>{try{let d=await req('/auth/v1/token?grant_type=password',{method:'POST',body:JSON.stringify({email:$('cloudEmail').value.trim(),password:$('cloudPass').value})});d.expires_at=Math.floor(Date.now()/1000)+(d.expires_in||3600);setAuth(d);await sync()}catch(e){status('No se pudo entrar: '+e.message)}};
$('cloudSignup').onclick=async()=>{try{await req('/auth/v1/signup',{method:'POST',body:JSON.stringify({email:$('cloudEmail').value.trim(),password:$('cloudPass').value})});status('Revisá tu correo para confirmar la cuenta.')}catch(e){status(e.message)}};
$('cloudRecover').onclick=async()=>{try{let email=$('cloudEmail').value.trim();if(!email)throw Error('Escribí tu correo primero');await req('/auth/v1/recover?redirect_to='+encodeURIComponent('https://pabloclerc-a11y.github.io/clerc-app/'),{method:'POST',body:JSON.stringify({email})});status('Revisá tu correo para recuperar la contraseña.')}catch(e){status(e.message)}};
$('cloudChangePass').onclick=async()=>{try{let password=$('cloudNewPass').value;if(password.length<6)throw Error('Mínimo 6 caracteres');await req('/auth/v1/user',{method:'PUT',body:JSON.stringify({password})});$('cloudReset').hidden=true;status('Contraseña actualizada.');await sync()}catch(e){status(e.message)}};
$('cloudSync').onclick=sync;$('cloudLogout').onclick=()=>{auth=null;localStorage.removeItem(sessionKey);display();status('Sesión cerrada. Tus datos locales se conservan.')};
try{auth=JSON.parse(localStorage.getItem(sessionKey)||'null')}catch{}
let hash=new URLSearchParams(location.hash.slice(1));if(hash.get('type')==='recovery'&&hash.get('access_token')){setAuth({access_token:hash.get('access_token'),refresh_token:hash.get('refresh_token'),expires_at:Math.floor(Date.now()/1000)+3600});$('cloudReset').hidden=false;history.replaceState(null,'',location.pathname)}
document.addEventListener('clerc-employees-sync-request',()=>{if(auth)sync()});display();if(auth)sync();document.addEventListener('clerc-blocks-sync-request',()=>{if(auth)sync()});
function resumeSync(){if(auth&&navigator.onLine&&!document.hidden)sync()}
window.addEventListener('focus',resumeSync);
window.addEventListener('online',resumeSync);
document.addEventListener('visibilitychange',resumeSync);
window.addEventListener('pageshow',resumeSync);
setInterval(resumeSync,30000);
})();
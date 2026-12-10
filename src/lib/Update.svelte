<script lang="ts">
  import { onMount } from 'svelte';
  // A new build waits until every tab closes; offer to switch now. Only the tab that asks reloads,
  // because reloading drops whatever another tab holds in memory.
  let {t}: {t:(id:string,en:string)=>string}=$props();
  let waiting=$state.raw<ServiceWorker|null>(null);
  let asked=false;
  // Another tab switched versions; this one keeps running until its user reloads it.
  let switched=$state(false);
  onMount(()=>{
    const sw=navigator.serviceWorker;
    if(!sw) return;
    let registration: ServiceWorkerRegistration | undefined;
    const check=()=>{ if(document.visibilityState==='visible') registration?.update().catch(()=>{}) };
    const watch=(worker:ServiceWorker|null)=>{
      worker?.addEventListener('statechange',()=>{ if(worker.state==='installed' && sw.controller) waiting=worker });
    };
    // The first install also changes the controller; that is not an update.
    let controlled=!!sw.controller;
    const reload=()=>{ if(asked) location.reload(); else if(controlled){ switched=true; waiting=sw.controller } controlled=true };
    sw.ready.then(r=>{
      registration=r;
      if(r.waiting && sw.controller) waiting=r.waiting;
      watch(r.installing);
      r.addEventListener('updatefound',()=>watch(r.installing));
    });
    sw.addEventListener('controllerchange',reload);
    document.addEventListener('visibilitychange',check);
    return ()=>{sw.removeEventListener('controllerchange',reload);document.removeEventListener('visibilitychange',check)};
  });
  function apply(){
    if(switched){ location.reload(); return }
    asked=true;
    waiting?.postMessage('skip-waiting');
  }
</script>

{#if waiting}
  <div class="update" role="alert">
    <span>{switched ? t('Versi baru sudah aktif. Unduh hasilmu, lalu muat ulang tab ini.','The new version is active. Download your results, then reload this tab.') : t('Versi baru tersedia. Memuat ulang akan menutup pekerjaan yang belum diunduh.','A new version is ready. Reloading discards work you have not downloaded.')}</span>
    <button class="primary" onclick={apply}>{t('Muat ulang','Reload')}</button>
    <button class="secondary" onclick={()=>waiting=null}>{t('Nanti','Later')}</button>
  </div>
{/if}

<style>
  .update {position:fixed;z-index:60;left:50%;bottom:16px;transform:translateX(-50%);width:min(92vw,520px);display:flex;flex-wrap:wrap;gap:8px;align-items:center;
    padding:12px 14px;border:1px solid var(--line);border-radius:14px;background:var(--bg);box-shadow:0 8px 28px #0003}
  .update span {flex:1 1 220px;font-size:14px}
</style>

<script lang="ts">
  import { goto } from '$app/navigation';
  import { jobs, type Job } from './jobs.svelte';
  import { tools } from './catalog';
  import { Pause, Play, X, Check, TriangleAlert, Loader } from '@lucide/svelte';
  // Floating tray of background runs: progress, pause, resume, cancel, and a link back to the tool.
  let {lang,t}: {lang:string;t:(id:string,en:string)=>string}=$props();
  let open=$state(false);
  const shown=$derived(jobs.list.filter(j=>j.shown && !(j.attached && (j.status==='done' || j.status==='failed'))));
  const live=$derived(shown.filter(j=>j.status==='running' || j.status==='paused'));
  const percent=$derived(live.length ? Math.round(live.reduce((a,j)=>a+(j.progress ?? 0),0)/live.length*100) : 100);
  const name=(job:Job)=>tools.find(tool=>tool.slug===job.slug)?.name[lang==='en'?1:0] ?? job.slug;
  const status=(job:Job)=>job.status==='done' ? t('Selesai, klik untuk melihat','Done, click to view') : job.status==='failed' ? job.error
    : (job.status==='paused' ? t('Dijeda','Paused') : t('Berjalan','Running'))+(job.progress===null ? '' : ' · '+Math.round(job.progress*100)+'%');
  function view(job:Job){ open=false; goto(`/${lang}/tools/${job.slug}/`) }
</script>

<svelte:window onbeforeunload={e=>{ if(jobs.list.some(j=>j.status==='running' || j.status==='paused')) e.preventDefault() }}/>
{#if shown.length}
  <div class="jobs">
    {#if open}
      <ul aria-label={t('Proses berjalan','Background tasks')}>
        {#each shown as job (job.id)}
          <li>
            <button class="job" onclick={()=>view(job)}><b>{name(job)}</b><small>{status(job)}</small>
              {#if job.status==='running' || job.status==='paused'}<progress max="1" value={job.progress ?? undefined}></progress>{/if}</button>
            {#if job.pausable && job.status==='running'}<button aria-label={t('Jeda','Pause')+' · '+name(job)} onclick={()=>jobs.setPaused(job,true)}><Pause /></button>{/if}
            {#if job.status==='paused'}<button aria-label={t('Lanjutkan','Resume')+' · '+name(job)} onclick={()=>jobs.setPaused(job,false)}><Play /></button>{/if}
            {#if job.status==='running' || job.status==='paused'}<button aria-label={t('Batalkan','Cancel')+' · '+name(job)} onclick={()=>jobs.cancel(job)}><X /></button>
            {:else}<button aria-label={t('Tutup','Dismiss')+' · '+name(job)} onclick={()=>jobs.drop(job)}><X /></button>{/if}
          </li>
        {/each}
      </ul>
    {/if}
    <button class="ring" style:--p={percent+'%'} aria-expanded={open} aria-label={t('Proses','Tasks')+': '+shown.length+' · '+percent+'%'} onclick={()=>open=!open}>
      <span>{#if live.length}{#if live.every(j=>j.status==='paused')}<Pause />{:else if live.every(j=>j.progress===null)}<Loader />{:else}{percent}%{/if}{:else if shown.some(j=>j.status==='failed')}<TriangleAlert />{:else}<Check />{/if}</span>
      {#if shown.length>1}<em>{shown.length}</em>{/if}
    </button>
  </div>
{/if}

<style>
  .jobs {position:fixed;right:16px;bottom:60px;z-index:60;display:flex;flex-direction:column;align-items:flex-end;gap:8px;max-width:calc(100vw - 32px)}
  ul {list-style:none;margin:0;padding:6px;width:320px;max-width:100%;max-height:50vh;overflow:auto;background:var(--bg);border:1px solid var(--line);border-radius:16px;box-shadow:0 12px 32px #0003}
  li {display:flex;align-items:center;gap:4px;padding:2px}
  li > button {min-height:40px;min-width:40px;justify-content:center;padding:0}
  li > .job {flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;padding:6px 8px;text-align:left}
  .job b,.job small {overflow-wrap:anywhere}
  progress {width:100%;height:6px}
  .ring {position:relative;width:60px;height:60px;min-height:60px;border-radius:50%;padding:0;display:grid;place-items:center;border:0;background:conic-gradient(var(--blue) var(--p),var(--line) 0);box-shadow:0 6px 20px #0003}
  .ring:hover {background:conic-gradient(var(--blue) var(--p),var(--line) 0)!important}
  .ring span {display:grid;place-items:center;width:48px;height:48px;border-radius:50%;background:var(--bg);font-weight:800;font-size:13px;font-variant-numeric:tabular-nums}
  .ring em {position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;border-radius:10px;background:var(--ink);color:var(--bg);font-style:normal;font-size:12px;font-weight:700;display:grid;place-items:center;padding:0 5px}
</style>

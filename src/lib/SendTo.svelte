<script lang="ts">
  import { getContext } from 'svelte';
  import { page } from '$app/state';
  import { nextTools } from './catalog';
  // "Continue with…": hands a result straight to another tool, in memory, without downloading it first.
  let {items,from,t,disabled=false}: {items:{name:string;blob?:Blob;url?:string}[];from:string;t:(id:string,en:string)=>string;disabled?:boolean}=$props();
  const send=getContext<(files:File[],slug:string)=>void>('send');
  const i=$derived(page.url.pathname.startsWith('/en')?1:0);
  const targets=$derived(nextTools(items.map(f=>({name:f.name,type:f.blob?.type ?? ''})),from));
  let busy=$state(false);
  async function go(event:Event){
    const select=event.currentTarget as HTMLSelectElement, slug=select.value;
    if(!slug) return;
    busy=true;
    try {
      const files=await Promise.all(items.map(async f=>{
        const blob=f.blob ?? await (await fetch(f.url!)).blob();
        return new File([blob],f.name.split('/').pop()!,{type:blob.type});
      }));
      send(files,slug);
    } finally { busy=false; select.value='' }
  }
</script>

{#if targets.length}
  <select class="send-to" aria-label={t('Lanjutkan ke alat lain','Continue with another tool')} disabled={busy || disabled} onchange={go}>
    <option value="">{t('Lanjutkan ke…','Continue with…')}</option>
    {#each targets as tool}<option value={tool.slug}>{tool.name[i]}</option>{/each}
  </select>
{/if}

<style>
  .send-to {min-height:46px;max-width:100%;padding:0 12px;border:1px solid var(--line);border-radius:12px;background:var(--bg);color:var(--ink);font:inherit;font-weight:600;align-self:flex-start}
  .send-to:disabled {opacity:.5;transition:opacity .15s 1.5s}
</style>

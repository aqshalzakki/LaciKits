<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { RotateCcw, RotateCw, Copy, Trash2, ArrowLeftToLine, ArrowRightToLine, ArrowDownUp, FilePlus2, ListChecks } from '@lucide/svelte';
  import { parsePages, compact } from './pages';
  import { openPdf, thumbnail } from './pdf-thumbs';
  type Entry = {id:number;page:number;rotation:number};
  let {file,count,organize=false,spec=$bindable(),order=$bindable(),changed,t}:
    {file:File;count:number;organize?:boolean;spec:string;order:Entry[];changed:()=>void;t:(id:string,en:string)=>string}=$props();
  let thumbs=$state<string[]>([]);
  let failed=$state(false);
  let next=0;
  let task: Awaited<ReturnType<typeof openPdf>> | undefined;
  let version=0;
  let first=true;
  const selected=$derived(new Set(parsePages(spec,order.length) ?? []));

  function clear(){
    version++;
    task?.destroy();
    task=undefined;
    for(const url of thumbs) if(url) URL.revokeObjectURL(url);
    thumbs=[];
    failed=false;
  }
  onDestroy(clear);
  // New file: fresh page order, then previews one page at a time so large documents stay responsive.
  $effect(()=>{
    const source=file, pages=count;
    untrack(clear);
    const id=version;
    // An order that is already there when the grid first appears was kept from before leaving the page.
    const kept=first ? untrack(()=>order) : [];
    first=false;
    if(!kept.length) order=Array.from({length:pages},(_,i)=>({id:i,page:i,rotation:0}));
    next=Math.max(pages,...kept.map(o=>o.id+1));
    (async()=>{
      try {
        const loading=await openPdf(source);
        if(id!==version){loading.destroy();return}
        task=loading;
        const doc=await loading.promise;
        for(let n=1;n<=Math.min(pages,doc.numPages);n++){
          const url=await thumbnail(doc,n);
          if(id!==version){URL.revokeObjectURL(url);return}
          thumbs[n-1]=url;
        }
      } catch {if(id===version) failed=true}
    })();
  });
  function apply(list:Entry[],keep:number[]=[]){
    order=list;
    spec=compact(keep);
    changed();
  }
  function toggle(index:number){
    const set=new Set(selected);
    if(set.has(index)) set.delete(index); else set.add(index);
    spec=compact([...set]);
    changed();
  }
  const rotate=(delta:number)=>apply(order.map((o,i)=>selected.has(i)?{...o,rotation:(o.rotation+delta+360)%360}:o),[...selected]);
  function moveSelected(toStart:boolean){
    const picked=order.filter((_,i)=>selected.has(i)), rest=order.filter((_,i)=>!selected.has(i));
    const list=toStart?[...picked,...rest]:[...rest,...picked];
    apply(list,picked.map((_,k)=>toStart?k:rest.length+k));
  }
</script>
{#if organize}
  <div class="row actions" role="toolbar" aria-label={t('Atur halaman','Page tools')}>
    <button class="secondary" disabled={!selected.size} onclick={()=>rotate(-90)}><RotateCcw />{t('Putar kiri','Rotate left')}</button>
    <button class="secondary" disabled={!selected.size} onclick={()=>rotate(90)}><RotateCw />{t('Putar kanan','Rotate right')}</button>
    <button class="secondary" disabled={!selected.size} onclick={()=>apply(order.flatMap((o,i)=>selected.has(i)?[o,{...o,id:next++}]:[o]))}><Copy />{t('Gandakan','Duplicate')}</button>
    <button class="secondary" disabled={!selected.size || selected.size===order.length} onclick={()=>apply(order.filter((_,i)=>!selected.has(i)))}><Trash2 />{t('Hapus','Delete')}</button>
    <button class="secondary" disabled={!selected.size} onclick={()=>moveSelected(true)}><ArrowLeftToLine />{t('Ke awal','Move to start')}</button>
    <button class="secondary" disabled={!selected.size} onclick={()=>moveSelected(false)}><ArrowRightToLine />{t('Ke akhir','Move to end')}</button>
    <button class="secondary" disabled={order.length<2} onclick={()=>apply([...order].reverse(),[...selected].map(i=>order.length-1-i))}><ArrowDownUp />{t('Balik urutan','Reverse')}</button>
    <button class="secondary" disabled={!selected.size || selected.size===order.length} onclick={()=>apply(order.filter((_,i)=>selected.has(i)),order.map((_,i)=>i).filter(i=>i<selected.size))}><ListChecks />{t('Ambil yang dipilih','Extract selected')}</button>
    <button class="secondary" onclick={()=>{
      const at=selected.size ? Math.max(...selected)+1 : order.length;
      apply([...order.slice(0,at),{id:next++,page:-1,rotation:0},...order.slice(at)],[at]);
    }}><FilePlus2 />{t('Sisipkan halaman kosong','Insert blank page')}</button>
    <button class="secondary" disabled={!selected.size} onclick={()=>{spec='';changed()}}>{t('Batal pilih','Select none')}</button>
  </div>
{/if}
{#if failed}<p role="alert">{t('Pratinjau halaman tidak tersedia untuk PDF ini.','Page previews are unavailable for this PDF.')}</p>{/if}
<ul class="pdf-pages" aria-label={t('Halaman PDF','PDF pages')}>
  {#each order as entry,index (entry.id)}
    <li>
      <button aria-pressed={selected.has(index)} aria-label={t('Halaman','Page')+' '+(index+1)+(entry.page<0?' ('+t('kosong','blank')+')':organize && entry.page!==index?' ('+t('asli','original')+' '+(entry.page+1)+')':'')+(entry.rotation?' · '+entry.rotation+'°':'')}
        onclick={()=>toggle(index)}>
        {#if thumbs[entry.page]}<img src={thumbs[entry.page]} alt="" style:transform={'rotate('+entry.rotation+'deg)'}/>{:else}<span class="placeholder" class:blank={entry.page<0}></span>{/if}
        <span>{index+1}</span>
      </button>
    </li>
  {/each}
</ul>

<style>
  .pdf-pages {display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:12px;list-style:none;padding:0;margin:16px 0}
  .pdf-pages button {display:grid;justify-items:center;gap:6px;width:100%;padding:10px;border:2px solid var(--line);border-radius:12px;background:var(--soft)}
  .pdf-pages button[aria-pressed="true"] {border-color:var(--accent)}
  .pdf-pages img,.placeholder {width:90px;height:90px;object-fit:contain}
  .placeholder {display:block;background:var(--line);border-radius:6px}
  .blank {background:#fff;border:1px solid var(--line);border-radius:2px;width:64px}
  @media (prefers-reduced-motion:no-preference) {.pdf-pages img {transition:transform .2s}}
</style>

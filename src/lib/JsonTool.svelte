<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import Seg from './Seg.svelte';
  import Copy from './Copy.svelte';
  import JsonTree from './JsonTree.svelte';
  import { save } from './save';
  import { toYaml, toCsv, stats, findTable, toSchema } from './json-views';
  import { FolderOpen, Download, Wand2, AlignLeft, Minimize2, ChevronsDown, ChevronsUp } from '@lucide/svelte';
  let {files=[],preset={},t}: {files?:File[];preset?:Record<string,unknown>;t:(id:string,en:string)=>string}=$props();
  // Starting settings for tools that reuse this component (catalog presets); read once, since the page remounts per tool.
  const init=untrack(()=>preset) as Record<string,any>;
  const id=$props.id();
  let input=$state('');
  let view=$state<string>(init.view ?? 'raw');
  let indent=$state<number|string>(2);
  let sorted=$state<boolean>(init.sorted ?? false);
  let lines=$state(false);
  let expand=$state(1);
  let error=$state('');
  let parsed=$state.raw<{value:any;stringify:(v:any,space?:number|string)=>string}>();
  let picker: HTMLInputElement;
  let gutter=$state<HTMLPreElement>();
  let timer: ReturnType<typeof setTimeout>;
  let version=0;
  let codec: any;
  const sample=JSON.stringify({project:'LaciKit',version:1.2,local:true,tags:['privacy','offline','tools'],
    owner:{name:'Laci',email:'laci@example.com'},
    items:[{id:1,name:'Photo Editor',category:'images',rating:4.8,updated:'2026-09-01T10:00:00Z'},
      {id:2,name:'Merge PDF',category:'pdf',rating:4.6,updated:'2026-08-14T08:30:00Z'},
      {id:3,name:'JSON Formatter',category:'developer',updated:'2026-07-22T17:45:00Z'}]},null,2);

  onMount(()=>{ if(files[0]) open(files[0]) });
  async function open(file:File){
    try { input=await file.text(); lines=/\.jsonl$/i.test(file.name) } catch { error=t('File gagal dibaca.','Could not read the file.') }
  }
  // json-bigint builds null-prototype objects, so BigNumber values are left untouched.
  const sortKeys=(value:any):any=>Array.isArray(value) ? value.map(sortKeys) :
    value && typeof value==='object' && Object.getPrototypeOf(value)===null ?
    Object.fromEntries(Object.keys(value).sort().map(key=>[key,sortKeys(value[key])])) : value;
  // Parse after typing pauses; the version guard drops results for text that has since changed.
  $effect(()=>{
    const text=input, jsonl=lines, current=++version;
    clearTimeout(timer);
    if(!text.trim()){parsed=undefined;error='';return}
    timer=setTimeout(async()=>{
      try {
        codec??=(await import('json-bigint')).default({strict:true,protoAction:'preserve',constructorAction:'preserve'});
        if(current!==version) return;
        const chunks=jsonl ? text.split('\n').filter(l=>l.trim()) : [text];
        const values=chunks.map((chunk,i)=>{
          try { JSON.parse(chunk); return codec.parse(chunk) }
          catch(e){ throw Error((jsonl?t('Baris','Line')+' '+(i+1)+': ':'')+(e instanceof Error?e.message:'')) }
        });
        parsed={value:jsonl?values:values[0],stringify:(v:any,space?:number|string)=>codec.stringify(v,null,space)};
        error='';
      } catch(e) {
        if(current!==version) return;
        parsed=undefined;
        error=e instanceof Error ? e.message : 'JSON';
      }
    },150);
    return ()=>clearTimeout(timer);
  });
  function format(space:number|string){
    if(!parsed) return;
    const value=sorted?sortKeys(parsed.value):parsed.value;
    input=lines ? (value as any[]).map(v=>parsed!.stringify(v)).join('\n')+'\n' : parsed.stringify(value,space);
  }
  const size=$derived(new Blob([input]).size);
  const bytes=(n:number)=>n<1024?n+' B':(n/1024).toFixed(1)+' KB';
  const doc=$derived(parsed ? stats(parsed.value) : null);
  const table=$derived(parsed && view==='table' ? findTable(parsed.value,parsed.stringify) : null);
  const text=$derived(!parsed ? input : view==='yaml' ? toYaml(parsed.value) : view==='csv' ? toCsv(parsed.value,parsed.stringify) :
    view==='schema' ? toSchema(parsed.value) : view==='table' && table ? toCsv(table.rows,parsed.stringify) : input);
  const exportName=$derived(view==='yaml'?'data.yaml':view==='csv'||view==='table'?'data.csv':view==='schema'?'schema.json':lines?'data.jsonl':'data.json');
  const count=$derived(input ? input.split('\n').length : 1);
  const views=$derived([['raw','Raw'],['tree',t('Pohon','Tree')],['table',t('Tabel','Table')],['schema','Schema'],['yaml','YAML'],['csv','CSV']]);
</script>
<input hidden type="file" accept=".json,.jsonl,.txt,application/json" bind:this={picker}
  onchange={()=>{const file=picker.files?.[0];picker.value='';if(file) open(file)}} />

<div class="tool-actions">
  <Copy value={parsed || view==='raw' ? text : ''} {t}/>
  <button class="primary" disabled={!parsed} onclick={()=>save(text,exportName,'application/octet-stream')}><Download />{t('Ekspor','Export')}</button>
</div>

<div class="stage json">
  <div class="tabs" role="tablist" aria-label={t('Tampilan JSON','JSON views')}>
    {#each views as [v,name]}<button role="tab" aria-selected={view===v} disabled={v!=='raw' && !parsed} onclick={()=>view=v}>{name}</button>{/each}
    <span class="spacer"></span>
    {#if view==='tree' && parsed}
      <button onclick={()=>expand=expand===Infinity?-1:Infinity} aria-label={expand===Infinity?t('Ciutkan semua','Collapse all'):t('Buka semua','Expand all')}>{#if expand===Infinity}<ChevronsUp />{:else}<ChevronsDown />{/if}</button>
    {/if}
    <button onclick={()=>picker.click()}><FolderOpen />{t('Buka','Open')}</button>
    <button onclick={()=>{input=sample;lines=false}}><Wand2 />{t('Contoh','Sample')}</button>
  </div>
  {#if view==='raw' || !parsed}
    <div class="code">
      <pre class="gutter" aria-hidden="true" bind:this={gutter}>{Array.from({length:Math.min(count,100000)},(_,i)=>i+1).join('\n')}</pre>
      <textarea id={id+'-in'} aria-label={t('Input JSON','JSON input')} spellcheck="false" wrap="off" bind:value={input}
        onscroll={e=>gutter!.scrollTop=e.currentTarget.scrollTop}
        placeholder={t('Tempel JSON di sini, jatuhkan file .json, atau tekan Buka','Paste JSON here, drop a .json file, or press Open')}></textarea>
    </div>
  {:else if view==='tree'}
    {#key expand}<div class="tree"><JsonTree value={parsed.value} name={t('akar','root')} {t} depth={expand}/></div>{/key}
  {:else if view==='table'}
    {#if table}
      <p>{table.rows.length} {t('baris dari','rows from')} <code>{table.path}</code> · {table.columns.length} {t('kolom · kunci bertingkat diratakan dengan titik','columns · nested keys flattened with dot notation')}</p>
      <div class="table-wrap">
        <table aria-label={t('JSON sebagai tabel','JSON as table')}>
          <thead><tr><th>#</th>{#each table.columns as c}<th>{c}</th>{/each}</tr></thead>
          <!-- shortcut: renders the first 1000 rows, add paging or virtualization for bigger arrays. -->
          <tbody>{#each table.rows.slice(0,1000) as row,i}<tr><td>{i+1}</td>{#each table.columns as c}<td>{row[c] ?? '-'}</td>{/each}</tr>{/each}</tbody>
        </table>
      </div>
    {:else}<p>{t('Tidak ada array berisi objek untuk ditampilkan sebagai tabel.','No array of objects to show as a table.')}</p>{/if}
  {:else}
    <pre class="view">{text}</pre>
  {/if}
  {#if error && input.trim()}<p role="alert">{t('JSON tidak valid. Periksa sintaks dan kunci duplikat.','Invalid JSON. Check syntax and duplicate keys.')} {error}</p>{/if}
</div>

<aside class="inspector" aria-label={t('Detail','Details')}>
  <section><h2>{t('Dokumen','Document')}</h2>
    <!-- Rows are always there, so the settings below do not move while typing. -->
      <dl class="facts plain">
        <dt>{t('Ukuran','Size')}</dt><dd>{doc ? bytes(size) : '—'}</dd>
        <dt>{t('Kedalaman','Depth')}</dt><dd>{doc?.depth ?? '—'}</dd>
        <dt>{t('Kunci','Keys')}</dt><dd>{doc ? doc.keys+' · '+doc.unique+' '+t('unik','unique') : '—'}</dd>
        <dt>{t('Objek','Objects')}</dt><dd>{doc?.objects ?? '—'}</dd>
        <dt>Array</dt><dd>{doc?.arrays ?? '—'}</dd>
        <dt>{t('Nilai','Values')}</dt><dd>{doc?.values ?? '—'}</dd>
      </dl>
  </section>
  <section><h2>{t('Format','Formatting')}</h2>
    <Seg legend={t('Indentasi','Indentation')} options={[[2,t('2 spasi','2 spaces')],[4,t('4 spasi','4 spaces')],['\t','Tab']]} bind:value={indent}/>
    <label class="check"><input type="checkbox" bind:checked={sorted}/>{t('Urutkan kunci','Sort keys')}</label>
    <label class="check"><input type="checkbox" bind:checked={lines}/>{t('JSON Lines (satu nilai per baris)','JSON Lines (one value per line)')}</label>
    <div class="row">
      <button class={init.minify?'secondary':'primary'} disabled={!parsed} onclick={()=>format(indent)}><AlignLeft />{t('Rapikan','Beautify')}</button>
      <button class={init.minify?'primary':'secondary'} disabled={!parsed} onclick={()=>format(0)}><Minimize2 />Minify</button>
    </div>
  </section>
</aside>

<p class="statusline" aria-live="polite">{parsed ? t('JSON valid','Valid JSON')+' · '+bytes(size)+(lines?' · '+(parsed.value as any[]).length+' '+t('nilai','values'):'') : error ? t('JSON tidak valid','Invalid JSON') : t('Tempel, ketik, atau buka JSON','Paste, type or open JSON')}</p>

<style>
  .json {display:flex;flex-direction:column;padding:0}
  .json .tabs {padding:0 12px;margin:0;flex-shrink:0}
  .spacer {flex:1}
  .tabs button:not([role=tab]) {font-size:14px;font-weight:600;padding:0 10px;gap:6px}
  .tabs button:not([role=tab]) :global(svg) {width:17px}
  .code {display:flex;flex:1;min-height:320px}
  .gutter {margin:0;padding:14px 10px;text-align:right;color:var(--muted);background:var(--soft);border-right:1px solid var(--line);
    font:14px/1.6 monospace;overflow:hidden;user-select:none;min-width:3ch}
  .code textarea {flex:1;height:auto;margin:0;border:0;border-radius:0;resize:none;background:var(--bg);font:14px/1.6 monospace;padding:14px;white-space:pre;overflow:auto}
  .tree,.view,.json > p,.table-wrap {margin:0;padding:14px 16px;overflow:auto;flex:1}
  .view {white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.6 monospace}
  .json > p {flex:none}
  .json {position:relative}
  /* The error floats over the bottom of the editor instead of shrinking it. */
  .json > p[role=alert] {position:absolute;left:12px;right:12px;bottom:12px;z-index:2;max-height:40%;overflow:auto;background:var(--bg);border:1px solid var(--line);border-radius:12px;box-shadow:0 6px 20px #0002}
  .json .gutter {min-width:5ch}
  table {border-collapse:collapse;font-size:14px}
  th,td {border:1px solid var(--line);padding:6px 10px;text-align:left;white-space:nowrap;max-width:360px;overflow:hidden;text-overflow:ellipsis}
  th {background:var(--soft);position:sticky;top:0}
  .plain {border:0;padding:0}
  @media(max-width:1023px) {.code {min-height:55vh}}
</style>

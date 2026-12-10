<script lang="ts">
  import { onMount, onDestroy, untrack } from 'svelte';
  import Copy from './Copy.svelte';
  import Seg from './Seg.svelte';
  import SendTo from './SendTo.svelte';
  import { jobs, type Job } from './jobs.svelte';
  import { save } from './save';
  import { zip } from './zip';
  import type { Spec, Field, Result } from './specs/types';
  import { Download, Eraser, Sparkles, RefreshCw, FolderOpen, FileIcon, Square } from '@lucide/svelte';
  // Renders a declarative tool from src/lib/specs: fields in, text, rows, a table or a preview out.
  let {slug,module,detail,files=[],t}: {slug:string;module:string;detail:[string,string];files?:File[];t:(id:string,en:string)=>string}=$props();
  const id=$props.id();
  const loaders=import.meta.glob<{default:Record<string,Spec>}>('./specs/*.ts');
  let spec=$state.raw<Spec>();
  let values=$state<Record<string,any>>({});
  let out=$state.raw<Exclude<Result,string>>({});
  let failed=$state('');
  let seed=$state(0);
  let loadFailed=$state(false);
  let picker=$state<HTMLInputElement>();
  let run=0;
  let clock: ReturnType<typeof setInterval>|undefined;
  const areas=$derived(spec?.fields.filter(f=>f.kind==='area' && visible(f)) ?? []);
  const fileField=$derived(spec?.fields.find(f=>f.kind==='file'));
  const form=$derived(spec?.fields.filter(f=>f.kind!=='area' && f.kind!=='file' && visible(f)) ?? []);
  const picked=$derived<File[]>(fileField ? values[fileField.id] ?? [] : []);
  let urls=$state.raw<string[]>([]);
  let dragging=$state(false);
  let busy=$state(false);
  let progress=$state<number|null>(null);
  let cancel=()=>{};
  const size=(n:number)=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(2)+' MB';
  const lang=$derived(t('id','en'));

  function visible(f:Field){return !f.when || f.when[1].includes(values[f.when[0]])}
  function defaults(s:Spec){
    return Object.fromEntries(s.fields.map(f=>[f.id,f.value ?? (f.kind==='file'?[]:f.kind==='check'?false:f.kind==='number'||f.kind==='range'?0:f.options?.[0]?.[0] ?? '')]));
  }
  onMount(async()=>{
    try {
      const loaded=(await loaders[`./specs/${module}.ts`]()).default[slug];
      values=defaults(loaded);
      const kept=jobs.attach(slug);
      if(kept){ values={...values,...kept.values}; job=kept; restored=!loaded.manual; cancel=()=>jobs.cancel(kept) }
      spec=loaded;
      const area=loaded.fields.find(f=>f.kind==='area'), file=loaded.fields.find(f=>f.kind==='file');
      if(kept) { /* the earlier run already holds its input */ }
      else if(files[0] && file) values[file.id]=file.multiple ? files : files.slice(0,1);
      else if(files[0] && area) values[area.id]=await files[0].text();
      if(loaded.every) clock=setInterval(()=>seed++,loaded.every);
    } catch {loadFailed=true}
  });
  // File and button-driven runs live in the job store, so they survive leaving the page.
  let job=$state.raw<Job>();
  let leaving=false, restored=false;
  onDestroy(()=>{ leaving=true; clearInterval(clock); if(job) jobs.detach(job) });
  $effect(()=>{
    if(!job) return;
    const status=job.status;
    busy=status==='running' || status==='paused';
    progress=busy ? job.progress : null;
    if(status==='done'){ out=job.out!; failed='' }
    else if(status==='failed'){ out={}; failed=job.error! }
  });
  $effect(()=>{
    if(!spec) return;
    const s=spec, current=++run, manual=!!s.manual;
    seed;
    if(manual && seed===0) return;
    // Manual tools read the settings once, when the button is pressed, and ignore later edits and language changes.
    if(!manual) lang;
    const v=manual ? untrack(()=>$state.snapshot(values)) : $state.snapshot(values), ctrl=new AbortController();
    // Newer input wins: results of an older run are dropped. File tools wait for slider drags to settle.
    const delay=manual ? 0 : s.fields.some(f=>f.kind==='file') ? 150 : 0;
    // Returning to a running or finished job: show it instead of starting over.
    if(restored){ restored=false; return }
    cancel=()=>ctrl.abort();
    const timer=setTimeout(()=>{
      if(current!==run) return;
      const background=manual || s.fields.some(f=>f.kind==='file' && v[f.id]?.length);
      if(background){
        const started=jobs.start(slug,v,ctx=>s.run(v,t,ctx),{cancelled:t('Dibatalkan.','Cancelled.'),invalid:t('Input tidak valid.','Invalid input.')});
        job=started; cancel=()=>jobs.cancel(started);
        return;
      }
      if(job){ jobs.drop(job); job=undefined }
      busy=delay>0 || manual; progress=manual ? 0 : null;
      Promise.resolve().then(()=>s.run(v,t,{progress:x=>{ if(current===run) progress=x },signal:ctrl.signal})).then(r=>{
        if(current!==run) return;
        out=typeof r==='string'?{text:r}:r;
        failed='';
        busy=false; progress=null;
      },e=>{
        if(current!==run) return;
        out={};
        failed=ctrl.signal.aborted ? t('Dibatalkan.','Cancelled.') : e instanceof Error && e.message ? e.message : t('Input tidak valid.','Invalid input.');
        busy=false; progress=null;
      });
    },delay);
    return ()=>{ clearTimeout(timer); if(!leaving) ctrl.abort() };
  });
  $effect(()=>{
    const list=(out.output ?? []).map(f=>URL.createObjectURL(f.blob));
    urls=list;
    return ()=>list.forEach(u=>URL.revokeObjectURL(u));
  });
  // Previews of the chosen input files (image, video, audio, PDF); only the first 12 get one.
  let inUrls=$state.raw<string[]>([]);
  $effect(()=>{
    const list=picked.slice(0,12).map(f=>URL.createObjectURL(f));
    inUrls=list;
    return ()=>list.forEach(u=>URL.revokeObjectURL(u));
  });
  const fileKind=(f:File)=>/\.pdf$/i.test(f.name)?'pdf':/^(image|video|audio)\//.test(f.type)?f.type.split('/')[0]:/\.(mp4|webm|mov|mkv|m4v)$/i.test(f.name)?'video':/\.(mp3|wav|ogg|m4a|flac|aac)$/i.test(f.name)?'audio':/\.(png|jpe?g|webp|gif|bmp|svg|avif)$/i.test(f.name)?'image':'';
  const label=(l:[string,string]|string)=>typeof l==='string'?l:t(l[0],l[1]);
  const plain=$derived(out.text ?? (out.rows ? out.rows.map(([k,v])=>label(k)+': '+v).join('\n') :
    out.table ? [out.table.head,...out.table.rows].map(r=>r.join('\t')).join('\n') : out.svg ?? out.css ?? out.html ?? ''));
  const fileName=$derived(slug+'.'+(out.file ?? (out.svg?'svg':out.css?'css':out.html?'html':out.table?'tsv':'txt')));
  function sample(){ if(spec?.sample) values={...defaults(spec),...spec.sample} }
  function clear(){ if(spec) values=defaults(spec) }
  function take(list:FileList|File[]|null|undefined){
    if(!fileField || !list?.length) return;
    values[fileField.id]=fileField.multiple || fileField.directory ? Array.from(list) : [list[0]];
  }
  async function opened(){
    const chosen=picker?.files;
    if(fileField) take(chosen);
    else if(chosen?.[0] && areas[0]) values[areas[0].id]=await chosen[0].text();
    if(picker) picker.value='';
  }
  async function download(){
    const list=out.output ?? [];
    if(list.length===1) save(list[0].blob,list[0].name);
    else if(list.length) save(await zip(list.map(f=>({name:f.name,data:f.blob})),false,true),slug+'.zip','application/zip');
    else save(plain,fileName,out.svg?'image/svg+xml':'text/plain');
  }
  const kindOf=(b:Blob)=>b.type.split('/')[0];
</script>

{#snippet controls()}
<div class="spec-form">
    {#each form as f (f.id)}
      {#if f.kind==='check'}
        <label class="check"><input type="checkbox" bind:checked={values[f.id]}/>{label(f.label)}</label>
      {:else if f.kind==='seg'}
        <Seg legend={label(f.label)} options={f.options!.map(([v,l])=>[v,label(l)])} bind:value={values[f.id]}/>
      {:else if f.kind==='select'}
        <label>{label(f.label)}<select bind:value={values[f.id]}>{#each f.options! as [v,l]}<option value={v}>{label(l)}</option>{/each}</select></label>
      {:else if f.kind==='number'}
        <label>{label(f.label)}<input type="number" inputmode="decimal" min={f.min} max={f.max} step={f.step ?? 'any'} placeholder={f.placeholder} bind:value={values[f.id]}/></label>
      {:else if f.kind==='range'}
        <label>{label(f.label)} · {values[f.id]}<input type="range" min={f.min} max={f.max} step={f.step ?? 1} bind:value={values[f.id]}/></label>
      {:else if f.kind==='password'}
        <label>{label(f.label)}<input type="password" autocomplete="new-password" spellcheck="false" bind:value={values[f.id]}/></label>
      {:else if f.kind==='color'}
        <label>{label(f.label)}<input type="color" bind:value={values[f.id]}/></label>
      {:else}
        <label>{label(f.label)}<input type={f.kind==='date'?'date':f.kind==='datetime'?'datetime-local':f.kind==='time'?'time':'text'} placeholder={f.placeholder} bind:value={values[f.id]}/></label>
      {/if}
    {/each}
  </div>
{/snippet}

<svelte:window onpaste={e=>{ const list=e.clipboardData?.files; if(fileField && list?.length){ e.preventDefault(); take(list) } }}/>
<input hidden type="file" class="spec-picker" bind:this={picker} accept={fileField?.accept} multiple={fileField?.multiple || fileField?.directory} {...(fileField?.directory ? {webkitdirectory:true} : {})} onchange={opened}/>
<div class="tool-actions">
  {#if spec?.button}<button class="primary" disabled={busy && !!spec.manual} onclick={()=>seed++}><RefreshCw />{label(spec.button)}</button>{/if}
  {#if spec?.manual && busy}<button class="secondary" onclick={()=>cancel()}><Square />{t('Batal','Cancel')}</button>{/if}
  {#if areas.length || fileField}<button class="secondary" onclick={()=>picker?.click()}><FolderOpen />{fileField && picked.length ? t('Ganti file','Change file') : t('Buka file','Open file')}</button>{/if}
  {#if spec?.sample}<button class="secondary" onclick={sample}><Sparkles />{t('Contoh','Sample')}</button>{/if}
  <button class="secondary" onclick={clear}><Eraser />{t('Bersihkan','Clear')}</button>
  {#if !out.output?.length && !fileField}<Copy value={plain} {t}/>{/if}
  <button class={out.output?.length ? 'primary' : 'secondary'} disabled={!plain && !out.output?.length} onclick={download}><Download />{out.output && out.output.length>1 ? t('Unduh ZIP','Download ZIP') : t('Unduh','Download')}</button>
</div>

<div class="stage spec" class:dragging role="region" aria-label={t('Area kerja','Workspace')}
  ondragover={e=>{if(fileField){e.preventDefault();dragging=true}}} ondragleave={()=>dragging=false}
  ondrop={e=>{if(fileField){e.preventDefault();e.stopPropagation();dragging=false;take(e.dataTransfer?.files)}}}>
  {#if loadFailed}<p role="alert">{t('Alat gagal dimuat. Muat ulang halaman.','The tool failed to load. Reload the page.')}</p>{/if}
  {#if spec}
    {#if fileField}
      {#if !picked.length}
        <button class="drop" onclick={()=>picker?.click()}><FolderOpen />{label(fileField.label)}<small>{t('atau seret file ke sini','or drag files here')}</small></button>
      {:else}
        <ul class="spec-files">{#each picked as f}<li><FileIcon /><span>{f.name}</span><small>{size(f.size)}</small></li>{/each}</ul>
        {#if inUrls.length}
          <div class="spec-inputs" class:single={picked.length===1}>
            {#each picked.slice(0,12) as f,i (inUrls[i] ?? i)}
              {@const kind=fileKind(f)}
              {#if inUrls[i] && kind}
                <figure>
                  {#if kind==='image'}<div class="spec-preview"><img src={inUrls[i]} alt={f.name}/></div>
                  {:else if kind==='video'}<video controls preload="metadata" src={inUrls[i]}><track kind="captions"/></video>
                  {:else if kind==='audio'}<audio controls src={inUrls[i]}></audio>
                  {:else}<iframe class="spec-frame" title={f.name} src={inUrls[i]}></iframe>{/if}
                  <figcaption><span>{t('Asli','Original')} · {f.name}</span><small>{size(f.size)}</small></figcaption>
                </figure>
              {/if}
            {/each}
          </div>
        {/if}
      {/if}
    {/if}
    {#if areas.length || (form.length && !fileField)}
      <div class="spec-in" class:wide={areas.length>0}>
        {#each areas as f (f.id)}
          <label class="area">{label(f.label)}<textarea id={id+f.id} spellcheck="false" placeholder={f.placeholder} bind:value={values[f.id]}></textarea></label>
        {/each}
        {#if form.length && !fileField}{@render controls()}{/if}
      </div>
    {/if}
    {#if progress!==null}<div class="spec-progress" role="progressbar" aria-label={t('Memproses','Processing')} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(progress*100)}><span style:width="{progress*100}%"></span><b>{Math.round(progress*100)}%</b></div>{/if}
    <div class="spec-out" aria-live="polite">
      {#if failed}<p role="alert">{failed}</p>
      {:else}
        {#if out.output?.length}
          <div class="spec-outputs" class:single={out.output.length===1}>
            {#each out.output as f,i (urls[i] ?? i)}
              <figure>
                {#if urls[i] && kindOf(f.blob)==='image'}<div class="spec-preview"><img src={urls[i]} alt={f.name}/></div>
                {:else if urls[i] && kindOf(f.blob)==='audio'}<audio controls src={urls[i]}></audio>
                {:else if urls[i] && kindOf(f.blob)==='video'}<video controls src={urls[i]}><track kind="captions"/></video>
                {:else if urls[i] && f.blob.type==='application/pdf'}<iframe class="spec-frame" title={f.name} src={urls[i]}></iframe>{/if}
                <figcaption><span>{out.output.length===1 && picked.length ? t('Hasil','Result')+' · ' : ''}{f.name}</span><small>{size(f.blob.size)}</small>
                  {#if out.output.length>1}<button class="link" onclick={()=>save(f.blob,f.name)}>{t('Unduh','Download')}</button>{/if}</figcaption>
              </figure>
            {/each}
          </div>
        {/if}
        {#if out.output?.length}<SendTo items={out.output} from={slug} {t}/>{/if}
        {#if out.css}<div class="spec-preview" style={out.stage}><div class="spec-css" style={out.css}>{out.label ?? t('Pratinjau','Preview')}</div></div>{/if}
        {#if out.svg}<div class="spec-preview"><img src={'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(out.svg)} alt={t('Pratinjau','Preview')}/></div>{/if}
        {#if out.html!==undefined}<iframe class="spec-frame" title={t('Pratinjau','Preview')} sandbox="" srcdoc={out.html}></iframe>{/if}
        {#if out.rows}
          <dl class="spec-rows">
            {#each out.rows as [k,v]}<div><dt>{label(k)}</dt><dd>{v}</dd><Copy value={String(v)} label={label(k)} {t}/></div>{/each}
          </dl>
        {/if}
        {#if out.table}
          <div class="spec-table"><table><thead><tr>{#each out.table.head as h}<th>{h}</th>{/each}</tr></thead>
            <tbody>{#each out.table.rows as r}<tr>{#each r as c}<td>{c}</td>{/each}</tr>{/each}</tbody></table></div>
        {/if}
        {#if out.text!==undefined}<pre class="spec-text">{out.text}</pre>{/if}
        {#if out.note}<p class="spec-note">{label(out.note)}</p>{/if}
      {/if}
    </div>
  {/if}
</div>

<aside class="inspector" aria-label={fileField ? t('Pengaturan','Settings') : t('Tentang alat','About this tool')}>
  {#if fileField && form.length}<section><h2>{t('Pengaturan','Settings')}</h2>{@render controls()}</section>{/if}
  <section><h2>{t('Tentang','About')}</h2><p>{t(...detail)}</p>
    {#if spec?.sample}<p>{t('Tekan Contoh untuk mengisi data contoh.','Press Sample to fill in example data.')}</p>{/if}
  </section>
</aside>
<p class="statusline" aria-live="polite">{busy ? t('Memproses…','Processing…')+(progress!==null ? ' '+Math.round(progress*100)+'%' : '') : failed ? t('Periksa input','Check the input') : out.output?.length ? out.output.length+' '+(out.output.length===1 ? 'file' : t('file','files'))+' · '+size(out.output.reduce((a,f)=>a+f.blob.size,0)) : plain ? plain.length+' '+t('karakter hasil','output characters') : t('Isi input untuk mulai','Fill in the input to start')}</p>

<style>
  .spec {display:flex;flex-direction:column;gap:14px}
  .spec-in {display:grid;gap:12px}
  .spec-in.wide {grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr))}
  .area {display:flex;flex-direction:column;font-weight:600}
  .area textarea {height:28vh;min-height:140px}
  .spec-form {display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,200px),1fr));gap:10px 14px;align-items:end}
  .spec-out {display:flex;flex-direction:column;gap:12px;min-width:0}
  .spec-text {margin:0;padding:16px;border:1px solid var(--line);border-radius:14px;background:var(--soft);white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.6 monospace;max-height:60vh;overflow:auto;min-height:3em}
  .spec-rows {display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,220px),1fr));gap:10px;margin:0}
  .spec-rows div {display:grid;grid-template-columns:1fr auto;align-items:center;gap:2px 8px;padding:12px 14px;border:1px solid var(--line);border-radius:14px;background:var(--soft);min-width:0}
  .spec-rows dt {grid-column:1;color:var(--muted);font-size:13px}
  .spec-rows dd {grid-column:1;margin:0;font-size:20px;font-weight:700;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
  .spec-rows :global(button) {grid-column:2;grid-row:1/3;min-height:36px;padding:0 10px}
  .spec-table {overflow:auto;max-height:60vh;border:1px solid var(--line);border-radius:14px}
  .spec-table table {border-collapse:collapse;width:100%;font-size:14px}
  .spec-table th,.spec-table td {padding:6px 10px;border-bottom:1px solid var(--line);text-align:left;white-space:nowrap}
  .spec-table th {position:sticky;top:0;background:var(--soft)}
  .spec-preview {display:grid;place-items:center;min-height:220px;padding:20px;border:1px solid var(--line);border-radius:14px;background:repeating-conic-gradient(var(--soft) 0 25%,var(--bg) 0 50%) 0 0/20px 20px}
  .spec-preview img {max-width:100%;max-height:50vh}
  .spec-css {display:grid;place-items:center;width:220px;height:140px;font-weight:700}
  .spec-frame {width:100%;height:50vh;border:1px solid var(--line);border-radius:14px;background:#fff}
  .spec-progress {position:relative;height:28px;border-radius:14px;background:var(--line);overflow:hidden}
  .spec-progress span {position:absolute;inset:0 auto 0 0;background:var(--blue);transition:width .2s linear}
  .spec-progress b {position:relative;display:block;text-align:center;line-height:28px;font-size:13px;color:var(--text)}
  .spec-note {color:var(--muted);font-size:14px;margin:0}
  .spec.dragging {outline:2px dashed var(--blue);outline-offset:-6px}
  .drop {display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;font-weight:600;cursor:pointer;color:var(--text)}
  .drop small {color:var(--muted);font-weight:400}
  .spec-files {list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:8px}
  .spec-files li {display:flex;align-items:center;gap:8px;padding:8px 12px;border:1px solid var(--line);border-radius:12px;background:var(--soft);min-width:0;max-width:100%}
  .spec-files li :global(svg) {width:16px;height:16px;flex:none}
  .spec-files span,:is(.spec-outputs,.spec-inputs) figcaption span {overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
  .spec-files small,:is(.spec-outputs,.spec-inputs) small {color:var(--muted);flex:none}
  :is(.spec-outputs,.spec-inputs) {display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,200px),1fr));gap:12px}
  :is(.spec-outputs,.spec-inputs).single {grid-template-columns:1fr}
  :is(.spec-outputs,.spec-inputs) figure {margin:0;display:flex;flex-direction:column;gap:6px;min-width:0}
  :is(.spec-outputs,.spec-inputs):not(.single) .spec-preview {min-height:140px;padding:10px}
  :is(.spec-outputs,.spec-inputs) figcaption {display:flex;align-items:center;gap:8px;font-size:14px;min-width:0}
  .spec-outputs figcaption button {margin-left:auto;flex:none}
  :is(.spec-outputs,.spec-inputs) audio,:is(.spec-outputs,.spec-inputs) video {width:100%;max-height:50vh;border-radius:12px}
</style>

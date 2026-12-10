<script lang="ts">
  import { beforeNavigate } from '$app/navigation';
  import Workspace from './Workspace.svelte';
  import { templates, type Template } from './design-templates';
  import { drawLayers } from './annotate';
  // Design Studio: pick a canvas size and a starting layout, then edit it in the photo editor.
  let {t}: {t:(id:string,en:string)=>string}=$props();
  const i=$derived<0|1>(t('0','1')==='1'?1:0);
  const sizes:[string,string,number,number][]=[['Postingan persegi','Square post',1080,1080],['Story / Reels','Story / Reels',1080,1920],
    ['Poster A4','A4 poster',1240,1754],['Presentasi 16:9','Presentation 16:9',1920,1080],['Thumbnail YouTube','YouTube thumbnail',1280,720]];
  let width=$state(1080), height=$state(1080), color=$state('#ffffff');
  let design=$state.raw<{files:File[];preset:Record<string,unknown>}|null>(null);
  let thumbs=$state.raw<string[]>([]);
  let failed=$state(false);
  let projectPicker=$state<HTMLInputElement>();
  function openProject(){
    const file=projectPicker?.files?.[0];
    if(file) design={files:[file],preset:{panel:'select',format:'png',name:file.name.replace(/\.lacikit$/i,''),fullFrame:true,onClose:()=>design=null}};
  }
  const clamp=(n:number)=>Math.min(4000,Math.max(64,Math.round(n)||1080));

  function canvasOf(w:number,h:number,background:string){
    const c=document.createElement('canvas'); c.width=w; c.height=h;
    const g=c.getContext('2d')!; g.fillStyle=background; g.fillRect(0,0,w,h);
    return c;
  }
  const backgroundOf=(template:Template)=>template.id==='blank' ? color : template.background;
  // Previews are drawn with the same renderer as the export.
  $effect(()=>{
    const w=clamp(width), h=clamp(height), language=i, chosen=color;
    let cancelled=false;
    document.fonts.load('600 40px "DM Sans Variable"').catch(()=>{}).then(()=>{
      if(cancelled) return;
      thumbs=templates.map(template=>{
        const k=240/Math.max(w,h), c=canvasOf(Math.round(w*k),Math.round(h*k),template.id==='blank' ? chosen : template.background), g=c.getContext('2d')!;
        g.scale(k,k); drawLayers(g,template.build(w,h,language));
        return c.toDataURL();
      });
    });
    return ()=>{cancelled=true};
  });
  async function create(template:Template){
    failed=false;
    const w=clamp(width), h=clamp(height);
    await document.fonts.load('600 40px "DM Sans Variable"').catch(()=>{});
    const blob=await new Promise<Blob|null>(done=>canvasOf(w,h,backgroundOf(template)).toBlob(done,'image/png'));
    if(!blob){failed=true;return}
    design={files:[new File([blob],'desain.png',{type:'image/png'})],
      preset:{panel:'select',format:'png',name:'desain',fullFrame:true,canvas:backgroundOf(template),layers:template.build(w,h,i),onClose:()=>design=null}};
  }
  // Nothing is saved to the device (files stay in memory only), so warn before the design is lost.
  const warning=()=>t('Desain belum diunduh akan hilang. Tinggalkan halaman?','Your design will be lost unless downloaded. Leave the page?');
  beforeNavigate(navigation=>{ if(design && !navigation.willUnload && !confirm(warning())) navigation.cancel() });
</script>

<svelte:window onbeforeunload={e=>{ if(design) e.preventDefault() }}/>

{#if design}
  {#key design}<Workspace slug="image-crop" files={design.files} preset={design.preset} {t}/>{/key}
{:else}
  <div class="tool-actions">
    <button class="secondary" onclick={()=>projectPicker?.click()}>{t('Buka proyek','Open project')}</button>
    <input hidden type="file" accept=".lacikit" bind:this={projectPicker} onchange={openProject}/>
  </div>
  <div class="stage studio">
    <section>
      <h2>{t('1. Ukuran kanvas','1. Canvas size')}</h2>
      <div class="sizes">
        {#each sizes as [id,en,w,h]}
          <button aria-pressed={width===w && height===h} onclick={()=>{width=w;height=h}}><strong>{t(id,en)}</strong><small>{w}×{h}</small></button>
        {/each}
      </div>
      <div class="custom">
        <label>{t('Lebar (px)','Width (px)')}<input type="number" min="64" max="4000" bind:value={width}/></label>
        <label>{t('Tinggi (px)','Height (px)')}<input type="number" min="64" max="4000" bind:value={height}/></label>
        <label>{t('Latar kanvas kosong','Blank canvas color')}<input type="color" bind:value={color}/></label>
      </div>
    </section>
    <section>
      <h2>{t('2. Mulai dari','2. Start from')}</h2>
      {#if failed}<p role="alert">{t('Kanvas gagal dibuat. Coba ukuran lebih kecil.','Could not create the canvas. Try a smaller size.')}</p>{/if}
      <div class="cards">
        {#each templates as template,n (template.id)}
          <button class="card" onclick={()=>create(template)}>
            <span>{#if thumbs[n]}<img src={thumbs[n]} alt=""/>{/if}</span><b>{template.name[i]}</b>
          </button>
        {/each}
      </div>
    </section>
  </div>
{/if}

<style>
  .studio {display:flex;flex-direction:column;gap:8px}
  .studio h2 {font-size:19px;margin:12px 0}
  .sizes {display:flex;flex-wrap:wrap;gap:8px}
  .sizes button {flex-direction:column;align-items:flex-start;gap:2px;padding:8px 14px;border:1px solid var(--line);border-radius:12px}
  .sizes button[aria-pressed=true] {background:var(--ink);color:var(--bg)}
  .sizes small {color:inherit;opacity:.75}
  .custom {display:flex;flex-wrap:wrap;gap:12px;margin-top:12px}
  .custom label {display:flex;flex-direction:column;gap:6px;font-weight:600;font-size:14px}
  .custom input[type=number] {width:130px}
  .cards {display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,180px),1fr));gap:14px}
  .card {flex-direction:column;gap:8px;padding:12px;border:1px solid var(--line);border-radius:16px;background:var(--soft);justify-content:flex-start}
  .card span {display:grid;place-items:center;width:100%;height:200px}
  .card img {max-width:100%;max-height:200px;box-shadow:0 4px 14px #0002;border-radius:4px}
</style>

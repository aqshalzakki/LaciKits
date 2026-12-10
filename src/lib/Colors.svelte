<script lang="ts">
  import Output from './Output.svelte';
  import Copy from './Copy.svelte';
  import Seg from './Seg.svelte';
  import { Shuffle, Pipette, ArrowLeftRight, Plus, X, Download } from '@lucide/svelte';
  let {slug,t}: {slug:string;t:(id:string,en:string)=>string}=$props();
  let first=$state('#174bd6');
  let second=$state('#ffffff');
  let alpha=$state(100);
  let tab=$state('convert');
  let angle=$state(90);
  let harmony=$state('complementary');
  let shape=$state('linear');
  let stops=$state([{color:'#174bd6',at:0},{color:'#ffffff',at:100}]);
  let exportWidth=$state(1920);
  let exportHeight=$state(1080);
  let exportFailed=$state(false);
  let seed=$state(0);
  const rgb=(hex:string)=>[1,3,5].map(n=>parseInt(hex.slice(n,n+2),16));
  const hex=(values:number[])=>'#'+values.map(v=>Math.round(Math.min(255,Math.max(0,v))).toString(16).padStart(2,'0')).join('');
  const mix=(color:string,target:number,f:number)=>hex(rgb(color).map(v=>v+(target-v)*f));
  const randomColor=()=>hex([0,0,0].map(()=>Math.random()*255));
  function luminance(color:string) {
    const channels=rgb(color).map(v=>v/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);
    return channels[0]*0.2126+channels[1]*0.7152+channels[2]*0.0722;
  }
  function contrast(a:string,b:string) {
    const light=[luminance(a),luminance(b)];
    return (Math.max(...light)+0.05)/(Math.min(...light)+0.05);
  }
  // Returns [hue°, saturation, lightness, hsv saturation, value] with fractions in 0..1.
  function hsl(color:string) {
    const [r,g,b]=rgb(color).map(v=>v/255);
    const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min,l=(max+min)/2;
    const h=!d?0:max===r?((g-b)/d+6)%6:max===g?(b-r)/d+2:(r-g)/d+4;
    return [Math.round(h*60)%360,d?d/(1-Math.abs(2*l-1)):0,l,max?d/max:0,max];
  }
  function fromHsl(h:number,s:number,l:number) {
    const a=s*Math.min(l,1-l);
    const k=(n:number)=>(n+h/30)%12;
    return hex([0,8,4].map(n=>255*(l-a*Math.max(-1,Math.min(k(n)-3,9-k(n),1)))));
  }
  const ratio=$derived(contrast(first,second));
  const harmonies:Record<string,[string,string,number[]]>={
    complementary:['Komplementer','Complementary',[0,180]],analogous:['Analog','Analogous',[-30,0,30]],
    triadic:['Triadik','Triadic',[0,120,240]],split:['Terpisah','Split',[0,150,210]],tetradic:['Tetradik','Tetradic',[0,90,180,270]],
    mono:['Mono','Mono',[]],
  };
  const harmonyOf=(id:string)=>{
    if(id==='mono') return [-0.6,-0.3,0,0.3,0.6].map(f=>mix(first,f<0?0:255,Math.abs(f)));
    const [h,s,l]=hsl(first);
    return harmonies[id][2].map(turn=>turn?fromHsl((h+turn+360)%360,s,l):first);
  };
  const palette=$derived(harmonyOf(harmony));
  const ramps=$derived([255,0].map(end=>[1,2,3,4,5].map(n=>mix(first,end,n/6))));
  // 50…950 scale: light steps mix toward white, dark steps toward black, 500 is the color itself.
  const scale=$derived([[50,.92],[100,.84],[200,.68],[300,.5],[400,.25],[500,0],[600,-.18],[700,-.36],[800,-.52],[900,-.66],[950,-.78]]
    .map(([step,f])=>[step,f>=0?mix(first,255,f):mix(first,0,-f)] as [number,string]));
  // Palette generator: a random hue walk with steady saturation; seed only forces a recompute.
  const generated=$derived.by(()=>{
    seed;
    const base=Math.random()*360, s=.45+Math.random()*.35;
    return [0,1,2,3,4].map(i=>fromHsl((base+i*(25+Math.random()*30))%360,s,.3+i*.12));
  });
  let canPick=$state(false);
  $effect(()=>{canPick='EyeDropper' in window});
  const sortedStops=$derived(stops.map(s=>({color:s.color,at:Math.min(100,Math.max(0,Number(s.at)||0))})).sort((a,b)=>a.at-b.at));
  const stopList=$derived(sortedStops.map(s=>s.color+' '+s.at+'%').join(', '));
  const gradient=$derived(shape==='radial'?'radial-gradient(circle, '+stopList+')':
    shape==='conic'?'conic-gradient(from '+angle+'deg, '+stopList+')':'linear-gradient('+angle+'deg, '+stopList+')');
  const presets:[string,number,string[]][]=[['Dusk',135,['#1e1b4b','#7c3aed','#f472b6']],['Ocean',160,['#0b3d91','#1aa3c8','#9be7e0']],
    ['Ember',45,['#7a1405','#e2531b','#ffc24b']],['Mint',120,['#0f5132','#3cc48c','#d7f9e9']],['Slate',180,['#0f172a','#475569','#cbd5e1']],
    ['Aurora',90,['#06204a','#17a88c','#b9f26a','#f9e45b']]];
  const [h,s,l,sv,v]=$derived(hsl(first));
  const pct=(n:number)=>Math.round(n*100)+'%';
  const alphaHex=$derived(Math.round(alpha/100*255).toString(16).padStart(2,'0'));
  // Walk toward black and white in 1% steps and return the first color that meets the target.
  function closest(target:number) {
    for(let i=1;i<=100;i++) for(const end of [0,255]){
      const color=mix(first,end,i/100);
      if(contrast(color,second)>=target) return color;
    }
    return '';
  }
  function parse(value:string){
    const text=value.trim();
    const parts=text.replace(/^rgba?\((.*)\)$/i,'$1').split(',').map(n=>n.trim());
    if(/^#?[a-f0-9]{6}$/i.test(text)) return '#'+text.replace('#','').toLowerCase();
    if(/^#?[a-f0-9]{3}$/i.test(text)) return '#'+[...text.replace('#','')].map(c=>c+c).join('').toLowerCase();
    if(parts.length===3 && parts.every(n=>/^\d+$/.test(n)&&Number(n)<=255)) return hex(parts.map(Number));
    return '';
  }
  function edit(event:Event,set:(c:string)=>void){
    const field=event.currentTarget as HTMLInputElement;
    const color=parse(field.value);
    if(color) set(color); else field.setCustomValidity(t('Gunakan #RRGGBB atau R,G,B','Use #RRGGBB or R,G,B'));
    field.reportValidity();
  }
  async function pick(){
    try {first=(await new (window as any).EyeDropper().open()).sRGBHex} catch {}
  }
  function randomize(){
    const n=2+Math.floor(Math.random()*2);
    stops=Array.from({length:n},(_,i)=>({color:randomColor(),at:Math.round(i*100/(n-1))}));
    angle=Math.floor(Math.random()*360);
  }
  function exportPng(){
    exportFailed=false;
    const w=Math.round(exportWidth),hh=Math.round(exportHeight);
    if(!(w>=1 && hh>=1 && w*hh<=64000000)){exportFailed=true;return}
    const canvas=document.createElement('canvas');
    canvas.width=w;
    canvas.height=hh;
    const ctx=canvas.getContext('2d')!;
    const rad=angle*Math.PI/180;
    let fill:CanvasGradient;
    if(shape==='radial') fill=ctx.createRadialGradient(w/2,hh/2,0,w/2,hh/2,Math.hypot(w,hh)/2);
    else if(shape==='conic') fill=ctx.createConicGradient(rad-Math.PI/2,w/2,hh/2);
    else {
      // CSS gradient line: through the center, long enough to reach the corners.
      const half=(Math.abs(w*Math.sin(rad))+Math.abs(hh*Math.cos(rad)))/2;
      const dx=Math.sin(rad)*half,dy=-Math.cos(rad)*half;
      fill=ctx.createLinearGradient(w/2-dx,hh/2-dy,w/2+dx,hh/2+dy);
    }
    for(const stop of sortedStops) fill.addColorStop(Math.min(1,Math.max(0,stop.at/100)),stop.color);
    ctx.fillStyle=fill;
    ctx.fillRect(0,0,w,hh);
    canvas.toBlob(blob=>{
      canvas.width=0;
      if(!blob){exportFailed=true;return}
      const link=document.createElement('a');
      link.href=URL.createObjectURL(blob);
      link.download='lacikit-gradient.png';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    },'image/png');
  }
</script>

{#snippet well(label:string,value:string,set:(c:string)=>void)}
  <div class="well">
    <label>{label}<input type="color" {value} oninput={e=>set(e.currentTarget.value)}/></label>
    <input type="text" aria-label={label+' · HEX'} {value} oninput={e=>e.currentTarget.setCustomValidity('')} onchange={e=>edit(e,set)}/>
  </div>
{/snippet}
{#snippet swatch(color:string,use=false)}
  <div><div class="sample" style:background={color} style:min-height="56px"></div>
    <div class="row"><Output value={color} label={color} {t}/>{#if use}<button class="secondary" aria-label={t('Pakai','Use')+' '+color} onclick={()=>first=color}>{t('Pakai','Use')}</button>{/if}</div></div>
{/snippet}

<div class="tool-actions">
  {#if slug==='color-picker'}
    {#if canPick}<button class="secondary" onclick={pick}><Pipette />{t('Ambil dari layar','Pick from screen')}</button>{/if}
    <button class="secondary" onclick={()=>first=randomColor()}><Shuffle />{t('Acak','Random')}</button>
    <Copy value={first} text="HEX" {t}/>
  {:else if slug==='contrast-checker'}
    <button class="secondary" onclick={()=>[first,second]=[second,first]}><ArrowLeftRight />{t('Tukar','Swap')}</button>
  {:else if slug==='gradient-generator'}
    <button class="secondary" onclick={randomize}><Shuffle />{t('Acak','Randomize')}</button>
    <Copy value={'background: '+gradient+';'} text={t('Salin CSS','Copy CSS')} {t}/>
    <button class="primary" onclick={exportPng}><Download />PNG</button>
  {:else}
    <button class="secondary" onclick={()=>first=randomColor()}><Shuffle />{t('Acak','Random')}</button>
    <Copy value={palette.join(', ')} text={t('Salin palet','Copy palette')} {t}/>
  {/if}
</div>

<div class="stage">
  {#if slug==='palette-generator'}
    <div class="swatches">{#each palette as color}{@render swatch(color,color!==first)}{/each}</div>
    <Output value={':root {\n'+palette.map((c,i)=>'  --color-'+(i+1)+': '+c+';').join('\n')+'\n}'} {t}/>
  {:else if slug==='contrast-checker'}
    <div class="sample" style:background={second} style:color={first}>LaciKit Aa</div>
    <h2>{ratio.toFixed(2)} : 1</h2>
    <p>WCAG AA · {t('Teks normal','Normal text')} ≥ 4.5 {ratio>=4.5?'✓':'×'} · {t('Teks besar','Large text')} ≥ 3 {ratio>=3?'✓':'×'}</p>
    <p>WCAG AAA · {t('Teks normal','Normal text')} ≥ 7 {ratio>=7?'✓':'×'} · {t('Teks besar','Large text')} ≥ 4.5 {ratio>=4.5?'✓':'×'}</p>
    <p>{t('Komponen UI dan grafik','UI components and graphics')} ≥ 3 {ratio>=3?'✓':'×'}</p>
    {#each [[4.5,'AA'],[7,'AAA']] as [target,name]}
      {@const color=ratio<(target as number)?closest(target as number):''}
      {#if color}<p>{t('Warna teks terdekat yang lolos','Closest passing text color')} {name}</p>
        <div class="row actions"><span class="sample" style:background={second} style:color={color} style:min-height="48px" style:padding="0 16px">Aa</span>
          <Output value={color} {t}/><button class="secondary" onclick={()=>first=color}>{t('Pakai','Use')}</button></div>
      {/if}
    {/each}
  {:else if slug==='gradient-generator'}
    <div class="sample big" style:background={gradient}></div>
    <Output value={'background: '+gradient+';'} {t}/>
    {#if exportFailed}<p role="alert">{t('Ukuran gambar tidak valid.','Invalid image size.')}</p>{/if}
  {:else}
    <div class="tabs" role="tablist" aria-label={t('Alat warna','Color tools')}>
      {#each [['convert',t('Konversi','Convert')],['harmonies',t('Harmoni','Harmonies')],['scale',t('Skala','Scale')],['generator',t('Generator palet','Palette generator')]] as [id,name]}
        <button role="tab" aria-selected={tab===id} onclick={()=>tab=id}>{name}</button>
      {/each}
    </div>
    <div class="sample" style:background={first+(alpha<100?alphaHex:'')}></div>
    {#if tab==='convert'}
      <Output value={first+' · rgb('+rgb(first).join(', ')+')'} {t}/>
      <Output value={'hsl('+h+', '+pct(s)+', '+pct(l)+')'} {t}/>
      <Output value={'hsv('+h+', '+pct(sv)+', '+pct(v)+')'} {t}/>
      <Output value={'--color: '+first+';'} {t}/>
      {#if alpha<100}
        <Output value={first+alphaHex} {t}/>
        <Output value={'rgba('+rgb(first).join(', ')+', '+alpha/100+')'} {t}/>
      {/if}
      {#each ramps as list,index}
        <p>{index ? t('Shade (lebih gelap)','Shades') : t('Tint (lebih terang)','Tints')}</p>
        <div class="swatches">{#each list as color}{@render swatch(color)}{/each}</div>
      {/each}
    {:else if tab==='harmonies'}
      {#each Object.entries(harmonies) as [id,[name,en]]}
        <p>{t(name,en)}</p><div class="swatches">{#each harmonyOf(id) as color}{@render swatch(color,color!==first)}{/each}</div>
      {/each}
    {:else if tab==='scale'}
      <div class="swatches">{#each scale as [step,color]}<div><p>{step}</p>{@render swatch(color)}</div>{/each}</div>
      <Output value={scale.map(([step,c])=>'--color-'+step+': '+c+';').join('\n')} {t}/>
    {:else}
      <button class="secondary" onclick={()=>seed++}><Shuffle />{t('Buat palet lain','Generate another')}</button>
      <div class="swatches">{#each generated as color}{@render swatch(color,true)}{/each}</div>
    {/if}
  {/if}
</div>

<aside class="inspector" aria-label={t('Pengaturan','Settings')}>
  {#if slug==='gradient-generator'}
    <section><h2>{t('Jenis','Type')}</h2>
      <Seg legend={t('Jenis gradien','Gradient type')} options={[['linear','Linear'],['radial','Radial'],['conic',t('Kerucut','Conic')]]} bind:value={shape}/>
      {#if shape!=='radial'}<label>{t('Sudut','Angle')} {angle}°<input type="range" min="0" max="360" bind:value={angle}/></label>{/if}
    </section>
    <section><h2>{t('Titik warna','Stops')}</h2>
      {#each stops as stop,index}
        <div class="stop">
          {@render well(t('Warna','Color')+' '+(index+1),stop.color,c=>stop.color=c)}
          <label>{t('Posisi','Position')} %<input type="number" min="0" max="100" bind:value={stop.at}/></label>
          {#if stops.length>2}<button aria-label={t('Hapus','Remove')+' '+(index+1)} onclick={()=>stops=stops.filter((_,j)=>j!==index)}><X /></button>{/if}
        </div>
      {/each}
      <button class="secondary" disabled={stops.length>=8} onclick={()=>{
        const [a,b]=sortedStops.slice(-2);
        stops=[...stops,{color:a.color,at:Math.round((a.at+b.at)/2)}];
      }}><Plus />{t('Tambah titik warna','Add color stop')}</button>
    </section>
    <section><h2>Preset</h2>
      <div class="row">{#each presets as [name,deg,colors]}
        <button class="preset" style:background={'linear-gradient('+deg+'deg, '+colors.join(', ')+')'} onclick={()=>{angle=deg;stops=colors.map((color,i)=>({color,at:Math.round(i*100/(colors.length-1))}))}}>{name}</button>
      {/each}</div>
    </section>
    <section><h2>{t('Ekspor gambar','Export image')}</h2>
      <div class="row">
        <label>{t('Lebar','Width')} px<input type="number" min="1" bind:value={exportWidth}/></label>
        <label>{t('Tinggi','Height')} px<input type="number" min="1" bind:value={exportHeight}/></label>
      </div>
    </section>
  {:else if slug==='contrast-checker'}
    <section>
      {@render well(t('Warna teks','Text color'),first,c=>first=c)}
      {@render well(t('Warna latar','Background color'),second,c=>second=c)}
    </section>
  {:else}
    <section>
      {@render well(t('Warna','Color'),first,c=>first=c)}
      {#if slug==='color-picker'}
        <label>{t('Rona','Hue')} {h}°<input type="range" min="0" max="359" value={h} oninput={e=>first=fromHsl(e.currentTarget.valueAsNumber,s,l)}/></label>
        <label>{t('Saturasi','Saturation')} {pct(s)}<input type="range" min="0" max="100" value={Math.round(s*100)} oninput={e=>first=fromHsl(h,e.currentTarget.valueAsNumber/100,l)}/></label>
        <label>{t('Kecerahan','Lightness')} {pct(l)}<input type="range" min="0" max="100" value={Math.round(l*100)} oninput={e=>first=fromHsl(h,s,e.currentTarget.valueAsNumber/100)}/></label>
        <label>Alpha {alpha}%<input type="range" min="0" max="100" bind:value={alpha}/></label>
      {:else}
        <Seg legend={t('Harmoni','Harmony')} options={Object.entries(harmonies).map(([id,[name,en]])=>[id,t(name,en)] as const)} bind:value={harmony}/>
      {/if}
    </section>
  {/if}
</aside>

<p class="statusline" aria-live="polite">
  {#if slug==='contrast-checker'}{ratio.toFixed(2)} : 1 · {ratio>=7?'AAA':ratio>=4.5?'AA':t('Belum lolos AA','Fails AA')}
  {:else if slug==='gradient-generator'}{gradient}
  {:else}{first} · hsl({h}, {pct(s)}, {pct(l)}){/if}
</p>

<style>
  .well {display:flex;align-items:end;gap:8px;margin-bottom:10px}
  .well label {flex:1;min-width:0}
  .well input[type=text] {width:110px;margin-bottom:14px}
  .well input[type=color] {width:100%}
  .stop {display:grid;grid-template-columns:minmax(0,1fr) 80px auto;gap:8px;align-items:end;border-bottom:1px solid var(--line);margin-bottom:10px}
  .stop .well {grid-column:1/-1;margin:0}
  .stop button {margin-bottom:14px}
  .preset {color:#fff;text-shadow:0 1px 2px #0008;font-weight:650;padding:0 12px;flex:1 1 30%}
  .big {min-height:min(50vh,420px)}
  .swatches p {margin:0 0 4px;font-weight:650}
</style>

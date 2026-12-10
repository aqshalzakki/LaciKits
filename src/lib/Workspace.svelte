<script module lang="ts">
  // Kept while the app is open, so a layer copied from one picture can be pasted onto another.
  let layerClipboard: import('./annotate').Layer | undefined;
</script>
<script lang="ts">
  import { jobs, type Job } from './jobs.svelte';
  import type { RunCtx } from './specs/types';
  import { save } from './save';
  import { parseProject, projectText, fromDataUrl, toDataUrl } from './project';
  import SendTo from './SendTo.svelte';
  import { onDestroy, onMount, tick, untrack } from 'svelte';
  import Cropper from './Cropper.svelte';
  import PdfPages from './PdfPages.svelte';
  import Annotator from './Annotator.svelte';
  import LayerCanvas from './LayerCanvas.svelte';
  import Seg from './Seg.svelte';
  import { bounds, drawLayers, transformLayers, type Kind, type Layer } from './annotate';
  import { fitCrop } from './crop-ratio';
  import { parsePages, pageList } from './pages';
  import { FolderOpen, Download, ArrowUp, ArrowDown, GripVertical, X, RotateCcw, Save, RotateCw, FlipHorizontal2, FlipVertical2,
    MousePointer2, Crop, SlidersHorizontal, Sparkles, Type, Square, Circle, MoveUpRight, Minus, Brush, Eraser, Frame, Layers,
    ImagePlus, Undo2, Redo2, ZoomIn, ZoomOut, Maximize, Eye, EyeOff, Trash2, Plus, FilePlus2, Lock, LockOpen } from '@lucide/svelte';
  import { adjust, keystone, coverScale, neutral } from './image-adjust';
  let {slug, files, preset={}, t}: {slug:string; files:File[]; preset?:Record<string,unknown>; t:(id:string,en:string)=>string} = $props();
  // Starting settings for tools that reuse this component (catalog presets); read once, since the page remounts per tool.
  const init=untrack(()=>preset) as Record<string,any>;
  let startLayers:import('./annotate').Layer[]=init.layers ?? [];
  const image = $derived(slug.startsWith('image-'));
  const pdf = $derived(slug.startsWith('pdf-') || slug==='images-to-pdf');
  const multiple = $derived(slug==='images-to-pdf' || slug==='pdf-merge' || slug==='image-convert');
  const crop = $derived(slug==='image-crop');
  let spec=$state('1');
  let splitMode=$state<string>(init.splitMode ?? 'pick');
  let everyN=$state(2);
  const removing=$derived(slug==='pdf-split' && splitMode==='remove');
  const splitting=$derived(slug==='pdf-split' && ['ranges','each','every'].includes(splitMode));
  let suffix=$state('');
  let order=$state<{id:number;page:number;rotation:number}[]>([]);
  const organizing=$derived(slug==='pdf-rotate');
  let failedNames=$state<string[]>([]);
  let downloadName=$state('');
  // Image Converter: Open file replaces the list, Add images appends to it.
  let appending=false;
  let ranges=$state.raw(new Map<File,string>());
  let maxSide=$state<number>(init.maxSide ?? 0);
  let pageSize=$state('fit');
  let orientation=$state('auto');
  let fill=$state(false);
  let margin=$state(0);
  let imageQuality=$state(100);
  let watermark=$state('');
  let markOpacity=$state(25);
  let markSize=$state(12);
  let limit=$state(0);
  let width=$state(1);
  let height=$state(1);
  let x=$state(0);
  let y=$state(0);
  let locked=$state(true);
  let percent=$state(false);
  let ratio=1;
  let imageWidth=$state(1);
  let imageHeight=$state(1);
  let cropAspect=$state(0);
  // Photo editor: transforms are baked into a working image that the cropper and export use.
  let quarter=$state(0);
  let flipX=$state(false);
  let flipY=$state(false);
  let straighten=$state(0);
  let tone=$state({...neutral});
  let perspectiveV=$state(0);
  let perspectiveH=$state(0);
  // Edited pixels stay in memory as a bitmap; only a small preview gets encoded for display.
  let working: ImageBitmap | undefined;
  let layers=$state.raw<Layer[]>([]);
  let baseWidth=1, baseHeight=1;
  // Size of the edited image as shown, known before the next bake finishes.
  const shown=()=>quarter%2 ? [baseHeight,baseWidth] : [baseWidth,baseHeight];
  let panel=$state<string>(init.panel ?? 'crop');
  const kinds=['text','rect','ellipse','arrow','line','brush','erase'];
  const tool=$derived((kinds.includes(panel) ? panel : 'select') as Kind|'select');
  let color=$state('#e11d48');
  let stroke=$state(6);
  let fillShape=$state(false);
  let editing=$state<number>();
  let selected=$state<number>();
  const active=$derived(layers.find(layer=>layer.id===selected));
  let borderWidth=$state(0);
  let borderColor=$state('#ffffff');
  let radius=$state(0);
  let bakeTimer: ReturnType<typeof setTimeout>;
  let bakeVersion=0;
  // True from an edit until its bake ends; export waits so it never uses the previous picture.
  let baking=false;
  // Crop to put back once an undo/redo bake settles the image size.
  let restoreRect: {x:number;y:number;width:number;height:number} | undefined;
  let zoom=$state(0);
  let cw=$state(0);
  let ch=$state(0);
  let wrap=$state<HTMLDivElement>();
  let space=false;
  let pan: {id:number;x:number;y:number;left:number;top:number} | undefined;
  let layerPicker: HTMLInputElement;
  let imageFailed=$state(false);
  const displayWidth=$derived(Math.max(1,Math.round(zoom ? imageWidth*zoom :
    // The height left after the padding and the fixed hint above the picture (taller on narrow screens).
    Math.min(cw-32,(ch-(cw<640?114:76))*imageWidth/imageHeight,imageWidth*2))));
  const tones: [keyof typeof neutral,string,string,number,number][] = [['brightness','Kecerahan','Brightness',0,200],
    ['contrast','Kontras','Contrast',0,200],['saturation','Saturasi','Saturation',0,200],['warmth','Kehangatan','Warmth',-100,100],['sepia','Sepia','Sepia',0,100]];
  const filters:[string,string,Partial<typeof neutral>][]=[['Asli','Original',{}],['Mono','Mono',{saturation:0}],['Noir','Noir',{saturation:0,contrast:145,brightness:95}],
    ['Sepia','Sepia',{sepia:80}],['Cerah','Vivid',{saturation:150,contrast:112}],['Hangat','Warm',{warmth:35,saturation:110}],
    ['Sejuk','Cool',{warmth:-35}],['Pudar','Fade',{contrast:80,brightness:110,saturation:80}],['Vintage','Vintage',{sepia:35,contrast:90,warmth:15,saturation:85}],
    ['Dramatis','Drama',{contrast:135,saturation:120,brightness:92}]];
  const aspects=$derived<[number,string][]>([[0,t('Bebas','Free')],[imageWidth/imageHeight,t('Asli','Original')],[1,'1:1'],[4/3,'4:3'],[3/2,'3:2'],
    [16/9,'16:9'],[4/5,'4:5'],[9/16,'9:16'],[2/3,'2×3 / 4×6'],[3/4,'3×4']]);
  const rail:[string,string,string,typeof Crop][]=[['select','Pilih & geser','Select & move',MousePointer2],['crop','Potong, putar & perspektif','Crop, rotate & perspective',Crop],
    ['adjust','Penyesuaian','Adjust',SlidersHorizontal],['filters','Filter','Filters',Sparkles],['text','Teks','Text',Type],['rect','Persegi','Rectangle',Square],
    ['ellipse','Elips','Ellipse',Circle],['arrow','Panah','Arrow',MoveUpRight],['line','Garis','Line',Minus],['brush','Kuas','Brush',Brush],
    ['erase','Penghapus','Eraser',Eraser],['frame','Bingkai & border','Frame & border',Frame],['layers','Lapisan','Layers',Layers]];
  const names:Record<Kind,[string,string]>={text:['Teks','Text'],rect:['Persegi','Rectangle'],ellipse:['Elips','Ellipse'],
    arrow:['Panah','Arrow'],line:['Garis','Line'],brush:['Kuas','Brush'],erase:['Hapusan','Eraser stroke'],image:['Gambar','Image']};
  let background=$state('#ffffff');
  let issue = $state(false);
  let busy = $state(false);
  let picker: HTMLInputElement;
  let items = $state.raw<File[]>([]);
  let pageCounts = $state.raw(new Map<File,number>());
  let inspector: Worker | undefined;
  let inspectFailed = $state(false);
  let draggingIndex = $state(-1);
  let dropIndex = $state(-1);
  let avif = $state(false);
  const ranged = $derived(pdf && !multiple);
  const pageCount = $derived(pageCounts.get(items[0]));
  // Pages the selection field refers to: the organized list for rotate, the source pages otherwise.
  const listCount=$derived(organizing ? order.length : pageCount);
  // Zero-based pages to keep (split, merge) or rotate (rotate) for each file; null marks an invalid list.
  const selections = $derived(items.map(file=>{
    const count=pageCounts.get(file) ?? 0;
    const all=Array.from({length:count},(_,i)=>i);
    if(slug==='pdf-merge') return ranges.get(file)?.trim() ? parsePages(ranges.get(file)!,count) : all;
    if(splitting) return all;
    const picked=parsePages(spec,count);
    if(!picked || !removing) return picked;
    const kept=all.filter(i=>!picked.includes(i));
    return kept.length ? kept : null;
  }));
  // Split modes that produce several PDFs: one zero-based page group per output file.
  const groups = $derived.by(()=>{
    const count=pageCount ?? 0;
    if(!splitting || !count) return null;
    if(splitMode==='each') return Array.from({length:count},(_,i)=>[i]);
    if(splitMode==='every'){
      if(!Number.isInteger(everyN) || everyN<1) return null;
      return Array.from({length:Math.ceil(count/everyN)},(_,i)=>Array.from({length:Math.min(everyN,count-i*everyN)},(_,j)=>i*everyN+j));
    }
    const parts=spec.split(',').filter(part=>part.trim()).map(part=>parsePages(part,count));
    return parts.length && parts.every(Boolean) ? parts as number[][] : null;
  });
  const rangeValid = $derived(slug==='images-to-pdf' || (organizing ? order.length>0 && (!spec.trim() || !!parsePages(spec,order.length)) :
    splitting ? !!groups : selections.every(Boolean)));
  const inspected = $derived(slug==='images-to-pdf' || items.every(file=>(pageCounts.get(file) ?? 0)>0));
  const selectedPages = $derived(slug==='images-to-pdf' ? items.length : organizing ? order.length :
    groups ? groups.reduce((total,group)=>total+group.length,0) :
    selections.reduce((total,pages)=>total+(pages?.length ?? 0),0));
  let source = $state('');
  let result = $state('');
  // Last finished output, kept on screen while the next one is computed so the stage does not jump.
  let last = $state('');
  let quality = $state<number>(init.quality ?? 80);
  let format = $state<string>(init.format ?? 'jpeg');
  let outSize = $state('');
  const outType = $derived(format!=='same' ? 'image/'+format :
    ['image/jpeg','image/png','image/webp'].includes(items[0]?.type) ? items[0].type : 'image/png');
  const formats=$derived<[string,string][]>([['jpeg','JPEG'],['webp','WebP'],['png','PNG'],...(avif?[['avif','AVIF'] as [string,string]]:[]),['same',t('Sama','Same')]]);
  const presets:[string,number,number][] = $derived([['4K',3840,2160],['1080p',1920,1080],['720p',1280,720],[t('Persegi','Square'),1080,1080],
    [t('Potret 4:5','Portrait 4:5'),1080,1350],['Story 9:16',1080,1920],['OG image',1200,630],['Avatar',512,512]]);
  let compare = $state(50);
  let size = $state(0);
  let pages = $state(0);
  let timer: ReturnType<typeof setTimeout>;
  let version = 0;

  // One history for the photo editor: crop, geometry, adjustments, frame and layers.
  type Snap={layers:Layer[];quarter:number;flipX:boolean;flipY:boolean;straighten:number;tone:typeof neutral;pv:number;ph:number;
    rect:{x:number;y:number;width:number;height:number};aspect:number;frame:[number,string,number];canvas?:string};
  let past=$state.raw<Snap[]>([]);
  let future=$state.raw<Snap[]>([]);
  let committed: Snap | undefined;
  // The editor as the picture was opened, for "reset all".
  let original: Snap | undefined;
  // A geometry edit changes the crop only once its bake finishes, so the new snapshot is taken then.
  let stale=false;
  const snap=():Snap=>({layers,quarter,flipX,flipY,straighten,tone:{...tone},pv:perspectiveV,ph:perspectiveH,
    rect:{x,y,width,height},aspect:cropAspect,frame:[borderWidth,borderColor,radius],canvas:canvasColor || undefined});
  function record(){
    if(!crop || !committed) return;
    past=[...past.slice(-49),committed];
    future=[];
    if(baking) stale=true; else committed=snap();
  }
  function restore(s:Snap){
    const geometry=s.quarter!==quarter || s.flipX!==flipX || s.flipY!==flipY || s.straighten!==straighten || s.pv!==perspectiveV ||
      s.ph!==perspectiveH || Object.keys(neutral).some(k=>s.tone[k as keyof typeof neutral]!==tone[k as keyof typeof neutral]);
    const repaint=!!s.canvas && s.canvas!==canvasColor;
    if(repaint) swapCanvas(s.canvas!);
    ({layers,quarter,flipX,flipY,straighten}=s);
    tone={...s.tone};
    perspectiveV=s.pv;
    perspectiveH=s.ph;
    cropAspect=s.aspect;
    [borderWidth,borderColor,radius]=s.frame;
    ({x,y,width,height}=s.rect);
    committed=s;
    stale=false;
    selected=undefined;
    if(geometry || repaint){restoreRect={...s.rect};scheduleBake()} else compress();
  }
  function undo(){
    if(!past.length || !committed || baking) return;
    future=[committed,...future];
    const s=past.at(-1)!;
    past=past.slice(0,-1);
    restore(s);
  }
  // A step in the history like any other, so Undo brings the edits back.
  function resetAll(){
    if(!original || !committed || baking) return;
    past=[...past.slice(-49),committed];
    future=[];
    restore(original);
  }
  function redo(){
    if(!future.length || !committed || baking) return;
    past=[...past,committed];
    const s=future[0];
    future=future.slice(1);
    restore(s);
  }

  function forget() {
    reset();
    URL.revokeObjectURL(last);
    last = '';
  }
  function reset() {
    version++;
    clearTimeout(timer);
    // A changed setting makes a run stale; leaving the page does not.
    if(job && !leaving){ jobs.drop(job); job=undefined }
    limit=0;
    if (result!==last) URL.revokeObjectURL(result);
    result = '';
    failedNames = [];
    downloadName = '';
    issue = busy = false;
  }
  function closeLayers(){
    for(const layer of new Set([...layers,...past.flatMap(s=>s.layers),...future.flatMap(s=>s.layers)])) layer.image?.close();
  }
  onDestroy(() => { leaving=true; if(job) jobs.detach(job); forget(); bakeVersion++; working?.close(); clearTimeout(bakeTimer); inspector?.terminate(); URL.revokeObjectURL(source); closeLayers() });
  onMount(() => {
    if (files.length) load(files);
    else if(!crop){
      const kept=jobs.attach(slug);
      if(kept){ restoreSettings(kept.values as ReturnType<typeof settings>); job=kept }
    }
    const probe=document.createElement('canvas');
    probe.width=probe.height=1;
    probe.toBlob(blob=>{avif=blob?.type==='image/avif';probe.width=0},'image/avif');
  });

  function close() {
    forget();
    bakeVersion++;
    clearTimeout(bakeTimer);
    baking=false;
    working?.close();
    working=undefined;
    closeLayers();
    layers=[];
    past=future=[];
    stale=false;
    committed=undefined;
    URL.revokeObjectURL(source);
    source='';
    items=[];
    inspectPages();
    init.onClose?.();
  }
  let projectFailed=$state(false);
  const isProject=(file:File|undefined)=>!!file && /\.lacikit$/i.test(file.name);
  async function saveProject() {
    if(!committed || !items[0]) return;
    const state=snap();
    const saved=await Promise.all(state.layers.map(async ({image,...layer})=>{
      if(!image) return layer;
      const canvas=document.createElement('canvas');
      canvas.width=image.width; canvas.height=image.height;
      canvas.getContext('2d')!.drawImage(image,0,0);
      return {...layer,image:canvas.toDataURL('image/png')};
    }));
    const name=(init.name ?? items[0].name.replace(/\.[^.]+$/,'')) || 'proyek';
    save(projectText(items[0].name,await toDataUrl(items[0]),{...state,layers:saved}),name+'.lacikit','application/json');
  }
  async function openProject(file:File) {
    projectFailed=false;
    try {
      const project=parseProject(await file.text());
      const restored:Layer[]=await Promise.all(project.snap.layers.map(async ({image,...layer})=>
        ({...layer,...(image && {image:await createImageBitmap(fromDataUrl(image,'layer.png'))})}) as Layer));
      await load([fromDataUrl(project.picture,project.name)]);
      if(!committed) throw Error('picture');
      const state:Snap={...project.snap,layers:restored};
      canvasColor=state.canvas ?? '';
      restore(state);
      original=state;
      past=future=[];
    } catch { projectFailed=true }
  }
  async function load(newFiles:File[]) {
    if (!newFiles.length) return;
    if (crop && isProject(newFiles[0])) return openProject(newFiles[0]);
    forget();
    const id = version;
    if (pdf) {
      items = multiple ? [...items,...newFiles] : newFiles;
      if (ranged) spec='1';
      order=[];
      inspectPages();
      return;
    }
    URL.revokeObjectURL(source);
    items = (slug==='image-convert' ? appending : multiple) ? [...items,...newFiles] : newFiles;
    appending = false;
    source = '';
    if (items.length>1) return;
    try {
      const bitmap=await createImageBitmap(items[0]);
      if(id!==version){bitmap.close();return}
      imageWidth=width=baseWidth=bitmap.width;
      imageHeight=height=baseHeight=bitmap.height;
      ratio=width/height;
      x=y=0;
      cropAspect=0;
      // Like the template layers, the canvas colour belongs to the first picture only.
      canvasColor=startCanvas ?? '';
      startCanvas=undefined;
      bakeVersion++;
      clearTimeout(bakeTimer);
      baking=false;
      working?.close();
      working=undefined;
      closeLayers();
      // The Design Studio starts with template layers; a file opened later starts clean.
      layers=startLayers;
      startLayers=[];
      past=future=[];
      stale=false;
      selected=undefined;
      panel=init.panel ?? 'crop';
      zoom=0;
      quarter=straighten=perspectiveV=perspectiveH=0;
      flipX=flipY=false;
      tone={...neutral};
      borderWidth=radius=0;
      if(crop && !init.fullFrame){
        width=Math.max(1,Math.round(width*.8));
        height=Math.max(1,Math.round(height*.8));
        x=Math.floor((imageWidth-width)/2);
        y=Math.floor((imageHeight-height)/2);
        committed=snap();
      }
      if(crop && init.fullFrame) committed=snap();
      original=committed;
      bitmap.close();
    } catch {if(id===version) issue=true; return}
    source = URL.createObjectURL(items[0]);
    compress();
  }
  function inspectPages() {
    inspector?.terminate();
    inspector=undefined;
    inspectFailed=false;
    if (slug==='images-to-pdf' || !pdf) return;
    const counts=new Map([...pageCounts].filter(([file])=>items.includes(file)));
    pageCounts=counts;
    const pending=[...new Set(items.filter(file=>!counts.has(file)))];
    if (!pending.length) return;
    try {
      const active=new Worker(new URL('./process.worker.ts',import.meta.url),{type:'module'});
      inspector=active;
      active.onerror=()=>{
        if(inspector!==active) return;
        active.terminate();
        inspector=undefined;
        inspectFailed=true;
      };
      active.onmessage=({data})=>{
        if(inspector!==active) return;
        active.terminate();
        inspector=undefined;
        for (const [index,file] of pending.entries()) counts.set(file,data.counts[index]);
        pageCounts=new Map(counts);
      };
      active.postMessage({inspect:true,items:pending});
    } catch {
      inspectFailed=true;
    }
  }
  function finish(blob:Blob) {
    URL.revokeObjectURL(last);
    last = result = URL.createObjectURL(blob);
    size = blob.size;
    busy = false;
  }
  function setCrop(rect:{x:number;y:number;width:number;height:number}) {
    if(result || busy) reset();
    ({x,y,width,height}=rect);
  }
  function aspectPreset(aspect:number) {
    cropAspect=aspect;
    if(aspect){
      const {width:w,height:h}=fitCrop(aspect,imageWidth,imageHeight);
      setCrop({x:Math.floor((imageWidth-w)/2),y:Math.floor((imageHeight-h)/2),width:w,height:h});
    }
    compress();
    record();
  }
  function centerCrop() {
    width=Math.max(1,Math.round(imageWidth*.8));
    height=Math.max(1,Math.round(imageHeight*.8));
    x=Math.floor((imageWidth-width)/2);
    y=Math.floor((imageHeight-height)/2);
    cropAspect=0;
  }
  function scheduleBake() {
    reset();
    busy=true;
    clearTimeout(bakeTimer);
    baking=true;
    bakeTimer=setTimeout(bake,150);
  }
  // With one mirror applied, a screen rotation runs the other way in image space.
  const turn=(d:number)=>{
    layers=transformLayers(layers,d>0?'cw':'ccw',...shown() as [number,number]);
    quarter=(quarter+(flipX!==flipY?-d:d)+4)%4;
    scheduleBake();
    record();
  };
  function flip(axis:'flipX'|'flipY'){
    layers=transformLayers(layers,axis,...shown() as [number,number]);
    if(axis==='flipX') flipX=!flipX; else flipY=!flipY;
    scheduleBake();
    record();
  }
  function resetEdits() {
    // The shown image is mirror ∘ rotation, so undo the mirrors first, then turn back.
    let [w,h]=shown();
    if(flipX) layers=transformLayers(layers,'flipX',w,h);
    if(flipY) layers=transformLayers(layers,'flipY',w,h);
    for(let i=0;i<quarter;i++){layers=transformLayers(layers,'ccw',w,h);[w,h]=[h,w]}
    quarter=straighten=perspectiveV=perspectiveH=0;
    flipX=flipY=false;
    tone={...neutral};
    scheduleBake();
    record();
  }
  async function bake() {
    const id=++bakeVersion;
    const toned=Object.entries(neutral).some(([key,value])=>tone[key as keyof typeof neutral]!==value);
    const edited=quarter || flipX || flipY || straighten || toned || perspectiveV || perspectiveH;
    const canvas=document.createElement('canvas');
    try {
      let blob: Blob = items[0], w: number, h: number;
      const bitmap=await createImageBitmap(items[0]);
      const swap=quarter%2===1;
      w=swap?bitmap.height:bitmap.width;
      h=swap?bitmap.width:bitmap.height;
      if(edited){
        if(w*h>64000000){bitmap.close();throw Error('Too large')}
        canvas.width=w;
        canvas.height=h;
        const ctx=canvas.getContext('2d',{willReadFrequently:true})!;
        const rad=straighten*Math.PI/180;
        const k=coverScale(w,h,rad);
        ctx.translate(w/2,h/2);
        ctx.scale(flipX?-1:1,flipY?-1:1);
        ctx.rotate(quarter*Math.PI/2+rad);
        ctx.scale(k,k);
        ctx.drawImage(bitmap,-bitmap.width/2,-bitmap.height/2);
        if(toned || perspectiveV || perspectiveH){
          let pixels=ctx.getImageData(0,0,w,h);
          if(toned) adjust(pixels.data,tone);
          if(perspectiveV || perspectiveH) pixels=keystone(pixels,perspectiveV/100,perspectiveH/100);
          ctx.putImageData(pixels,0,0);
        }
      }
      bitmap.close();
      let next: ImageBitmap | undefined;
      if(edited){
        next=await createImageBitmap(canvas);
        const scale=Math.min(1,1600/Math.max(w,h));
        const preview=document.createElement('canvas');
        preview.width=Math.max(1,Math.round(w*scale));
        preview.height=Math.max(1,Math.round(h*scale));
        preview.getContext('2d')!.drawImage(canvas,0,0,preview.width,preview.height);
        const png=await new Promise<Blob|null>(resolve=>preview.toBlob(resolve,'image/png'));
        preview.width=0;
        if(!png){next.close();throw Error('Encoding failed')}
        blob=png;
      }
      if(id!==bakeVersion){next?.close();return}
      baking=false;
      working?.close();
      working=next;
      URL.revokeObjectURL(source);
      source=URL.createObjectURL(blob);
      if(w!==imageWidth || h!==imageHeight){imageWidth=w;imageHeight=h;if(!restoreRect) centerCrop()}
      if(restoreRect){({x,y,width,height}=restoreRect);restoreRect=undefined}
      if(stale){stale=false;committed=snap()}
      compress();
    } catch {
      if(id===bakeVersion){baking=false;issue=true;busy=false;if(stale){stale=false;committed=snap()}}
    } finally {canvas.width=0}
  }
  // Design Studio canvases are one flat colour, so changing it means swapping the picture under the layers.
  // Empty for photos, which must never be painted over.
  let canvasColor=$state('');
  let startCanvas:string|undefined=init.canvas;
  function swapCanvas(value:string) {
    canvasColor=value;
    const canvas=document.createElement('canvas');
    canvas.width=baseWidth; canvas.height=baseHeight;
    const ctx=canvas.getContext('2d')!;
    ctx.fillStyle=value; ctx.fillRect(0,0,canvas.width,canvas.height);
    items=[fromDataUrl(canvas.toDataURL('image/png'),items[0].name)];
    canvas.width=0;
  }
  function paintCanvas(value:string) {
    swapCanvas(value);
    scheduleBake();
    record();
  }
  function numericCrop() {
    cropAspect=0;
    x=Math.min(imageWidth-1,Math.max(0,Math.round(x||0)));
    y=Math.min(imageHeight-1,Math.max(0,Math.round(y||0)));
    width=Math.min(imageWidth-x,Math.max(1,Math.round(width||1)));
    height=Math.min(imageHeight-y,Math.max(1,Math.round(height||1)));
    compress();
    record();
  }
  function compress() {
    reset();
    const id = version;
    busy = true;
    if (baking && crop) return;
    timer = setTimeout(async () => {
      try {
        const bitmap = await createImageBitmap(crop && working ? working : items[0]);
        if (id !== version) { bitmap.close(); return }
        const canvas = document.createElement('canvas');
        if (![width,height,x,y].every(Number.isInteger) || width<1 || height<1 || width*height>64000000 ||
          (crop && (x<0 || y<0 || x+width>bitmap.width || y+height>bitmap.height))) {
          bitmap.close();
          throw Error('Invalid dimensions');
        }
        let w=width, h=height;
        if(maxSide && !crop && slug!=='image-resize'){
          const k=Math.min(1,maxSide/Math.max(imageWidth,imageHeight));
          w=Math.max(1,Math.round(imageWidth*k));
          h=Math.max(1,Math.round(imageHeight*k));
        }
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d')!;
        const type = outType;
        if(type==='image/jpeg'){
          ctx.fillStyle=background;
          ctx.fillRect(0,0,w,h);
        }
        if(crop) ctx.drawImage(bitmap,x,y,width,height,0,0,width,height);
        else ctx.drawImage(bitmap,0,0,w,h);
        bitmap.close();
        if(crop && layers.length){
          // Annotations get their own canvas so eraser strokes never cut into the photo.
          const overlay=document.createElement('canvas');
          overlay.width=imageWidth;
          overlay.height=imageHeight;
          drawLayers(overlay.getContext('2d')!,layers);
          ctx.drawImage(overlay,x,y,width,height,0,0,width,height);
          overlay.width=0;
        }
        let out=canvas;
        if(crop && (borderWidth>0 || radius>0)){
          const b=Math.max(0,Math.round(borderWidth||0));
          out=document.createElement('canvas');
          out.width=w+2*b;
          out.height=h+2*b;
          const frame=out.getContext('2d')!;
          if(type==='image/jpeg'){frame.fillStyle=background;frame.fillRect(0,0,out.width,out.height)}
          const r=Math.min(Math.max(0,radius||0),Math.min(out.width,out.height)/2);
          frame.beginPath();
          frame.roundRect(0,0,out.width,out.height,r);
          frame.clip();
          if(b){frame.fillStyle=borderColor;frame.fillRect(0,0,out.width,out.height)}
          frame.beginPath();
          frame.roundRect(b,b,w,h,Math.max(0,r-b));
          frame.clip();
          frame.drawImage(canvas,b,b);
          canvas.width=0;
        }
        out.toBlob(blob => {
          if (id !== version) return;
          if (blob?.type === type) { outSize=out.width+' × '+out.height; finish(blob) }
          else { issue=true; busy=false }
        },type,quality / 100);
      } catch {
        if (id === version) { issue=true; busy=false }
      }
    },120);
  }
  const typeFor = (file:File) => format!=='same' ? 'image/'+format :
    ['image/jpeg','image/png','image/webp'].includes(file.type) ? file.type : 'image/png';
  // Batch conversion and PDF runs live in the job store, so they carry on when the user leaves the page.
  let job=$state.raw<Job>();
  let leaving=false;
  type Info={name?:string;failed?:string[];pages?:number;count?:string;limit?:number};
  // Everything needed to show the page again as it was left; memory only, like the rest of the job.
  const settings=()=>({items,pageCounts,ranges,spec,splitMode,everyN,order:$state.snapshot(order),suffix,background,maxSide,quality,
    pageSize,orientation,fill,margin,imageQuality,watermark,markSize,markOpacity,info:{} as Info});
  function restoreSettings(v:ReturnType<typeof settings>){
    ({items,pageCounts,ranges,spec,splitMode,everyN,order,suffix,background,maxSide,quality,
      pageSize,orientation,fill,margin,imageQuality,watermark,markSize,markOpacity}=v);
  }
  function startJob(run:(info:Info,ctx:RunCtx)=>Promise<Blob>){
    const values=settings();
    job=jobs.start(slug,values,async ctx=>{
      const info=values.info, blob=await run(info,ctx);
      return {output:[{name:info.name ?? '',blob}]};
    },{cancelled:t('Dibatalkan.','Cancelled.'),invalid:t('File gagal diproses.','Could not process file.')});
  }
  $effect(()=>{
    if(!job) return;
    const status=job.status;
    untrack(()=>{
      if(status==='running' || status==='paused'){ busy=true; return }
      const info:Info=job!.values.info;
      if(status==='done'){
        downloadName=info.name ?? ''; failedNames=info.failed ?? []; pages=info.pages ?? 0; outSize=info.count ?? outSize;
        finish(job!.out!.output![0].blob);
      } else { busy=false; if(job!.error!==t('Dibatalkan.','Cancelled.')){ issue=true; limit=info.limit ?? 0 } }
    });
  });
  const stop=(signal:AbortSignal)=>{ if(signal.aborted) throw Error('cancelled') };
  function convertAll() {
    reset();
    busy = true; issue = false;
    const files=items, max=maxSide, fillColor=background, level=quality/100, tail=suffix, kind=new Map(files.map(file=>[file,typeFor(file)])), unit=t('gambar','images');
    startJob(async (info,ctx)=>{
      const done: {name:string;data:Blob}[] = [];
      const failed: string[] = [];
      for (const [index,file] of files.entries()) {
        stop(ctx.signal);
        ctx.progress(index/files.length);
        const canvas = document.createElement('canvas');
        try {
          const bitmap = await createImageBitmap(file);
          const k = max ? Math.min(1,max/Math.max(bitmap.width,bitmap.height)) : 1;
          canvas.width = Math.max(1,Math.round(bitmap.width*k));
          canvas.height = Math.max(1,Math.round(bitmap.height*k));
          const ctx2 = canvas.getContext('2d')!;
          const type = kind.get(file)!;
          if (type==='image/jpeg') { ctx2.fillStyle=fillColor; ctx2.fillRect(0,0,canvas.width,canvas.height) }
          ctx2.drawImage(bitmap,0,0,canvas.width,canvas.height);
          bitmap.close();
          const blob = await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,type,level));
          if (blob?.type !== type) throw Error('Encoding failed');
          done.push({name:file.name.replace(/\.[^.]+$/,'')+tail+'.'+type.split('/')[1].replace('jpeg','jpg'),data:blob});
        } catch {
          failed.push(file.name);
        } finally { canvas.width = 0 }
      }
      stop(ctx.signal);
      if (!done.length) throw Error(t('File gagal diproses.','Could not process file.'));
      Object.assign(info,{failed,name:'lacikit-images.zip',count:done.length+' '+unit});
      return (await import('./zip')).zip(done);
    });
  }
  function merge() {
    reset();
    busy = true; issue = false;
    const tool=slug, files=items, jpeg=imageQuality<100, level=imageQuality/100, parts=groups, base=items[0]?.name.replace(/\.pdf$/i,'') || 'lacikit', page=t('hal','p');
    const message={slug,selections:$state.snapshot(selections),groups:$state.snapshot(parts),order:organizing?$state.snapshot(order):undefined,
      watermark:organizing && watermark.trim() ? {text:watermark.trim(),opacity:markOpacity,size:markSize} : undefined,
      layout:{pageSize,orientation,fill,margin:Math.max(0,margin||0)*72/25.4}};
    startJob(async (info,ctx)=>{
      const inputs: Blob[] = [];
      if (tool === 'images-to-pdf') {
        // WebKit can decode images on the page even when its worker cannot.
        for (const [index,file] of files.entries()) {
          stop(ctx.signal);
          ctx.progress(index/files.length*0.8);
          const bitmap = await createImageBitmap(file);
          const canvas = document.createElement('canvas');
          try {
            canvas.width = bitmap.width;
            canvas.height = bitmap.height;
            canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
          } finally {
            bitmap.close();
          }
          // Below 100%, pages carry JPEG at that quality (on white) to keep the PDF small.
          if (jpeg) {
            const paint = canvas.getContext('2d')!;
            paint.globalCompositeOperation = 'destination-over';
            paint.fillStyle = '#ffffff';
            paint.fillRect(0, 0, canvas.width, canvas.height);
          }
          const png = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, jpeg ? 'image/jpeg' : 'image/png', level));
          canvas.width = 0;
          if (!png) throw Error('Image conversion failed');
          inputs.push(png);
        }
      }
      stop(ctx.signal);
      const worker = new Worker(new URL('./process.worker.ts',import.meta.url), {type:'module'});
      try {
        const data = await new Promise<any>((resolve,reject)=>{
          ctx.signal.addEventListener('abort',()=>reject(Error('cancelled')),{once:true});
          worker.onerror = () => reject(Error(''));
          worker.onmessage = ({data}) => resolve(data);
          worker.postMessage({...message,items: inputs.length ? inputs : files});
        });
        if (data.error) { info.limit=data.limit || 0; throw Error('') }
        info.pages = data.pages;
        if (!data.blobs || data.blobs.length===1) return data.blob ?? data.blobs[0];
        const label = (group:number[]) => group.length>1 ? (group[0]+1)+'-'+(group.at(-1)!+1) : String(group[0]+1);
        info.name = base+'-split.zip';
        return (await import('./zip')).zip(data.blobs.map((blob:Blob,i:number)=>({name:base+'-'+page+label(parts![i])+'.pdf',data:blob})));
      } finally { worker.terminate() }
    });
  }
  function move(index:number,delta:number) {
    if (!delta || index<0 || index+delta<0 || index+delta>=items.length) return;
    reset();
    const order = [...items];
    const [file] = order.splice(index,1);
    order.splice(index+delta,0,file);
    items = order;
  }
  function reorder(event:DragEvent,index:number) {
    if(draggingIndex<0) return;
    event.preventDefault();
    event.stopPropagation();
    move(draggingIndex,index-draggingIndex);
    draggingIndex=dropIndex=-1;
  }
  // Photo editor layers: every finished change goes through here so it lands in the history.
  function commitLayers(list:Layer[]) {
    layers=list;
    compress();
    record();
  }
  function editLayer(change:Partial<Layer>,final:boolean) {
    if(!active) return;
    layers=layers.map(l=>l.id===active.id?{...l,...change}:l);
    if(final) commitLayers(layers); else compress();
  }
  const nextId=()=>Math.max(0,...layers.map(l=>l.id))+1;
  // A new text box in the middle of the picture; with edit=true it opens ready for typing.
  function addText(value=t('Ketik teks','Type your text'), edit=true) {
    const id=nextId(), size=Math.max(12,Math.round(imageWidth/16));
    const layer:Layer={id,kind:'text',x1:0,y1:0,x2:0,y2:0,color,size,text:value};
    const b=bounds(layer);
    layer.x1=layer.x2=Math.round((imageWidth-b.w)/2); layer.y1=layer.y2=Math.round((imageHeight-b.h)/2);
    commitLayers([...layers,layer]);
    selected=id;
    editing=edit?id:undefined;
    panel='select';
  }
  async function addImage(file:File|undefined) {
    imageFailed=false;
    if(!file) return;
    try {
      const picture=await createImageBitmap(file);
      const w=Math.round(imageWidth*.3), h=Math.max(1,Math.round(w*picture.height/picture.width));
      const lx=Math.round((imageWidth-w)/2), ly=Math.round((imageHeight-h)/2);
      const id=nextId();
      commitLayers([...layers,{id,kind:'image',x1:lx,y1:ly,x2:lx+w,y2:ly+h,color,size:stroke,image:picture}]);
      selected=id;
      panel='select';
    } catch {imageFailed=true}
  }
  function shiftLayer(id:number,delta:number) {
    const i=layers.findIndex(l=>l.id===id), j=i+delta;
    if(i<0 || j<0 || j>=layers.length) return;
    const list=[...layers];
    [list[i],list[j]]=[list[j],list[i]];
    commitLayers(list);
  }
  function keys(event:KeyboardEvent) {
    const typing=event.target instanceof HTMLElement && event.target.closest('input,textarea,select,[contenteditable]');
    if(event.key===' ' && !typing) space=event.type==='keydown';
    if(event.type!=='keydown' || !crop || !source || typing) return;
    if((event.ctrlKey || event.metaKey) && event.key.toLowerCase()==='d' && active){ event.preventDefault(); duplicate(active); return }
    if((event.ctrlKey || event.metaKey) && event.key.toLowerCase()==='s'){ event.preventDefault(); saveProject(); return }
    if((event.ctrlKey || event.metaKey) && ['z','y'].includes(event.key.toLowerCase())){
      event.preventDefault();
      if(event.key.toLowerCase()==='y' || event.shiftKey) redo(); else undo();
    }
  }
  // Copy, cut and paste of layers (and of pictures or text from other apps) through the real clipboard.
  const MARK='application/x-lacikit-layer';
  const inField=(event:Event)=>event.target instanceof HTMLElement && !!event.target.closest('input:not([type=range],[type=checkbox],[type=radio],[type=color]),textarea,[contenteditable]');
  async function copyLayer(event:ClipboardEvent, cut=false) {
    if(!crop || !source || !active || inField(event) || window.getSelection()?.toString()) return;
    event.preventDefault();
    event.clipboardData?.setData(MARK,'1');
    event.clipboardData?.setData('text/plain',active.text ?? '');
    const layer={...active};
    if(cut){ selected=undefined; commitLayers(layers.filter(l=>l.id!==layer.id)) }
    // Own copy of the picture: the editor closes its bitmaps when it is left.
    layerClipboard={...layer, image:layer.image && await createImageBitmap(layer.image)};
  }
  async function duplicate(from:Layer) {
    const step=Math.max(4,Math.round(imageWidth*.03)), id=nextId();
    const copy={...from, id, x1:from.x1+step, y1:from.y1+step, x2:from.x2+step, y2:from.y2+step, points:from.points?.map(v=>v+step), image:from.image && await createImageBitmap(from.image), hidden:false};
    commitLayers([...layers,copy]); selected=id; panel='select';
    return copy;
  }
  async function paste(event:ClipboardEvent) {
    if(inField(event)) return;
    const data=event.clipboardData, files=Array.from(data?.files ?? []).filter(f=>f.type.startsWith('image/') || (pdf && f.type==='application/pdf'));
    if(!source || !crop){
      // Without an editor open, a pasted file is opened like a picked one.
      if(files.length && !items.length){ event.preventDefault(); appending=false; load(files) }
      return;
    }
    const text=data?.getData('text/plain');
    if(data?.types.includes(MARK) && layerClipboard){ event.preventDefault(); const copy=await duplicate(layerClipboard); layerClipboard={...copy, image:copy.image && await createImageBitmap(copy.image)} }
    else if(files[0]){ event.preventDefault(); addImage(files[0]) }
    else if(text?.trim()){ event.preventDefault(); addText(text,false) }
  }
  // Hold Space and drag to pan a zoomed image; the capture phase keeps the crop box and canvas from seeing the drag.
  function panStart(event:PointerEvent) {
    if(!space || !wrap) return;
    event.stopPropagation();
    event.preventDefault();
    pan={id:event.pointerId,x:event.clientX,y:event.clientY,left:wrap.scrollLeft,top:wrap.scrollTop};
    wrap.setPointerCapture(event.pointerId);
  }
  function panMove(event:PointerEvent) {
    if(!pan || !wrap || event.pointerId!==pan.id) return;
    wrap.scrollLeft=pan.left-(event.clientX-pan.x);
    wrap.scrollTop=pan.top-(event.clientY-pan.y);
  }
  const bytes = (n:number) => n<1024 ? n+' B' : (n/1024).toFixed(1) + ' KB';
  const pick = () => {appending=false;picker.click()};
  const zoomTo = (z:number) => zoom=Math.min(8,Math.max(.05,z));
  const fitScale=$derived(imageWidth ? displayWidth/imageWidth : 1);
  const scaled=(v:number,full:number)=>percent ? Math.round(v/full*1000)/10 : v;
</script>
<svelte:window onkeydown={keys} onkeyup={keys} oncopy={e=>copyLayer(e)} oncut={e=>copyLayer(e,true)} onpaste={paste} />
{#snippet outputSettings(changed:()=>void)}
  <section><h2>{t('Pengaturan','Settings')}</h2>
    <Seg legend="Format" options={formats} bind:value={format} change={changed}/>
    {#if items.length>1 ? !['png'].includes(format) : outType!=='image/png'}<label>{t('Kualitas','Quality')} {quality}%<input type="range" min="1" max="100" bind:value={quality} oninput={changed} /></label>{/if}
    {#if slug!=='image-resize' && !crop}
      <Seg legend={t('Sisi terpanjang','Max dimension')} options={[[0,t('Asli','Original')],[4096,'4096'],[2560,'2560'],[1920,'1920'],[1280,'1280'],[800,'800']]} bind:value={maxSide} change={changed}/>
    {/if}
    {#if format==='jpeg' || (format==='same' && outType==='image/jpeg')}<label>{t('Latar','Background')}<input type="color" bind:value={background} oninput={changed}/></label>{/if}
    <p>{t('Metadata EXIF, termasuk lokasi GPS, ikut terhapus.','EXIF metadata, including GPS location, is removed.')}</p>
  </section>
{/snippet}
{#snippet resultSection()}
  {#if items.length===1 && !init.fullFrame}
    <!-- Always rendered with the same rows, so the panel does not shift while a result is computed. -->
    <section><h2>{t('Hasil','Result')}</h2>
      <dl class="facts plain stat">
        <dt>{t('Asli','Original')}</dt><dd>{bytes(items[0].size)}</dd>
        <dt>{t('Hasil','Output')}</dt><dd>{last ? bytes(size) : '…'}</dd>
        <dt>{t('Hemat','Savings')}</dt><dd>{last ? Math.round(100-size/items[0].size*100)+'%' : '…'}</dd>
      </dl>
      <p>{imageWidth} × {imageHeight} → {last ? outSize : '…'} px</p>
    </section>
  {/if}
{/snippet}

<input hidden type="file" multiple={multiple} accept={image ? '.jpg,.jpeg,.webp,.png,.avif,.bmp,.gif'+(crop ? ',.lacikit' : '') : slug==='images-to-pdf' ? '.jpg,.jpeg,.webp,.png' : '.pdf'} bind:this={picker}
  onchange={() => {load(Array.from(picker.files ?? [])); picker.value=''}} />
<input hidden type="file" accept=".jpg,.jpeg,.png,.webp" bind:this={layerPicker} onchange={()=>{addImage(layerPicker.files?.[0]);layerPicker.value=''}}/>

<div class="tool-actions">
  {#if !items.length}
    <button class="primary" onclick={pick}><FolderOpen />{t('Buka file','Open file')}</button>
  {:else}
    {#if crop && source}
      <div class="history">
        <button class="secondary" aria-label={t('Urungkan','Undo')} disabled={!past.length} onclick={undo}><Undo2 /></button>
        <button class="secondary" aria-label={t('Ulangi','Redo')} disabled={!future.length} onclick={redo}><Redo2 /></button>
        <button class="secondary" aria-label={t('Atur ulang semua','Reset all')} title={t('Atur ulang semua','Reset all')} disabled={!past.length} onclick={resetAll}><RotateCcw /></button>
      </div>
    {/if}
    {#if multiple}<button class="secondary" onclick={() => {appending=true;picker.click()}}><FilePlus2 />{slug==='pdf-merge' ? t('Tambah PDF','Add PDFs') : t('Tambah gambar','Add images')}</button>{/if}
    <button class="secondary" onclick={pick}><FolderOpen />{t('Buka file','Open file')}</button>
    <button class="secondary" onclick={close}><X />{t('Tutup','Close')}</button>
    {#if pdf}
      <button class="primary" disabled={items.length<(slug==='pdf-merge'?2:1) || busy || !inspected || !rangeValid} onclick={merge}>{t('Proses PDF','Process PDF')}</button>
    {:else if items.length>1}
      <button class="primary" disabled={busy} onclick={convertAll}>{t('Konversi','Convert')} {items.length} {t('gambar','images')}</button>
    {/if}
    <!-- One element in both states, dimmed only if the wait is noticeable: swapping or blinking it on every edit reads as a jump. -->
    <a class="primary" class:off={!result} role={result ? undefined : 'button'} aria-disabled={!result} href={result || undefined} download={result ? downloadName || (pdf ? slug+'.pdf' : (init.name ?? slug)+'.' + outType.split('/')[1]) : undefined}><Download />{t('Unduh','Download')}</a>
    <!-- Stays in place while a new result is made: removing it would reflow the bar and move the editor. -->
    {#if pdf ? slug!=='pdf-split' || !downloadName.endsWith('.zip') : items.length===1}<SendTo items={[{name: pdf ? slug+'.pdf' : slug+'.' + outType.split('/')[1], url: result}]} disabled={!result || downloadName.endsWith('.zip')} from={slug} {t}/>{/if}
  {/if}
</div>

<div class="stage" class:editing={crop && source}>
  {#if !items.length}
    <button class="drop" onclick={pick}><FolderOpen />{slug==='pdf-merge' ? t('Pilih minimal dua PDF','Choose at least two PDFs') : pdf && !multiple ? t('Pilih PDF','Choose PDF') : t('Pilih gambar JPEG, PNG atau WebP','Choose JPEG, PNG or WebP')}</button>
  {:else if pdf}
    <ol aria-label={t('File dalam urutan proses','Files in processing order')}>
      {#each items as file,index}
        {@const count=pageCounts.get(file)}
        <li class="row file" class:drop-target={dropIndex===index && draggingIndex!==index}
          ondragover={e=>{if(draggingIndex>=0){e.preventDefault();dropIndex=index}}} ondrop={e=>reorder(e,index)}>
          {#if multiple}
            <span class="file-grip" draggable="true" aria-hidden="true"
              ondragstart={e=>{draggingIndex=index;e.dataTransfer?.setData('text/plain',String(index))}}
              ondragend={()=>{draggingIndex=dropIndex=-1}}><GripVertical /></span>
          {/if}
          <span>{file.name} · {bytes(file.size)}
            {#if slug!=='images-to-pdf'}
              <small>{count===undefined ? (inspectFailed?t('Gagal membaca','Could not read'):t('Memeriksa PDF…','Checking PDF…')) : count ? count+' '+t('halaman','pages') : t('PDF kosong, rusak, atau terkunci','Empty, damaged, or locked PDF')}</small>
            {/if}
          </span>
          {#if slug==='pdf-merge' && count}
            <input type="text" aria-label={t('Halaman dari','Pages from')+' '+file.name} placeholder={t('Semua','All')+' · 1-'+count} value={ranges.get(file) ?? ''}
              oninput={e=>{reset();ranges=new Map(ranges).set(file,e.currentTarget.value)}}/>
          {/if}
          {#if multiple}
            <button aria-label={t('Naik','Up')+' · '+file.name} disabled={!index} onclick={() => move(index,-1)}><ArrowUp /></button>
            <button aria-label={t('Turun','Down')+' · '+file.name} disabled={index===items.length-1} onclick={() => move(index,1)}><ArrowDown /></button>
          {/if}
          <button aria-label={t('Hapus','Remove')+' · '+file.name} onclick={() => {reset(); items=items.filter((_,j) => j!==index);inspectPages()}}><X /></button>
        </li>
      {/each}
    </ol>
    {#if pageCount && (organizing || (slug==='pdf-split' && (splitMode==='pick' || splitMode==='remove')))}
      <PdfPages file={items[0]} count={pageCount} organize={organizing} bind:spec bind:order changed={reset} {t}/>
    {/if}
    {#if inspected && rangeValid}<p>{t('Perkiraan hasil','Expected output')} · {#if groups}{groups.length} {t('file PDF','PDF files')}{(groups.length>1?' (ZIP)':'')+' · '}{/if}{selectedPages} {t('halaman','pages')}</p>{/if}
    {#if inspected && !rangeValid}<p role="alert">{t('Tulis halaman seperti 1-3, 5 dalam rentang','Write pages like 1-3, 5 within')} 1–{slug==='pdf-merge' ? t('jumlah halaman tiap file','each file\'s page count') : listCount}{removing ? t(', dan sisakan minimal satu halaman',', keeping at least one page') : ''}.</p>{/if}
    {#if inspectFailed}<button class="secondary" onclick={inspectPages}>{t('Coba baca lagi','Retry inspection')}</button>{/if}
    <p>{#if result}{pages} {t('halaman','pages')} · {bytes(size)}{:else}&nbsp;{/if}</p>
  {:else if items.length>1}
    <ol aria-label={t('Gambar yang akan dikonversi','Images to convert')}>
      {#each items as file,index}
        <li class="row file"><span>{file.name} · {bytes(file.size)}</span>
          <button aria-label={t('Hapus','Remove')+' · '+file.name} onclick={() => {const rest=items.filter((_,j)=>j!==index);items=[];load(rest)}}><X /></button></li>
      {/each}
    </ol>
    <p>{#if result}{t('Hasil','Result')} · {outSize} · ZIP {bytes(size)}{:else}&nbsp;{/if}</p>
    {#if failedNames.length}<p role="alert">{t('Gagal diproses','Could not process')}: {failedNames.join(', ')}</p>{/if}
  {:else if source}
    {#if crop}
      <div class="editor">
        <div class="rail" role="toolbar" aria-label={t('Alat editor','Editor tools')} aria-orientation="vertical">
          {#each rail as [id,name,en,Icon]}
            <button aria-label={t(name,en)} title={t(name,en)} aria-pressed={panel===id} onclick={()=>{panel=id; if(id==='text') addText()}}><Icon /></button>
          {/each}
          <button aria-label={t('Tambah lapisan gambar','Add image layer')} title={t('Tambah lapisan gambar','Add image layer')} onclick={()=>layerPicker.click()}><ImagePlus /></button>
          <button aria-label={t('Simpan proyek','Save project')} title={t('Simpan proyek (.lacikit) untuk dilanjutkan nanti','Save project (.lacikit) to continue later')} onclick={saveProject}><Save /></button>
        </div>
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="canvas-wrap" class:zoomed={!!zoom} bind:this={wrap} bind:clientWidth={cw} bind:clientHeight={ch}
          onpointerdowncapture={panStart} onpointermove={panMove} onpointerup={()=>pan=undefined} onpointercancel={()=>pan=undefined}>
          <div class="canvas-inner">
            {#if panel==='crop'}
              <Cropper {source} {imageWidth} {imageHeight} width={displayWidth} rect={{x,y,width,height}} aspect={cropAspect}
                change={setCrop} commit={()=>{compress();record()}} {t}>
                <LayerCanvas {layers} {imageWidth} {imageHeight}/>
              </Cropper>
            {:else}
              <Annotator {source} {imageWidth} {imageHeight} width={displayWidth} bind:layers {tool} {color} size={stroke} fill={fillShape} text={t('Ketik teks','Type your text')}
                bind:selected bind:editing commit={commitLayers} done={()=>panel='select'} {t}/>
            {/if}
          </div>
        </div>
        <div class="zoombar" role="toolbar" aria-label="Zoom">
          <button aria-label={t('Perkecil','Zoom out')} onclick={()=>zoomTo((zoom||fitScale)/1.25)}><ZoomOut /></button>
          {#each [.25,.5,1,2] as z}<button aria-pressed={zoom===z} onclick={()=>zoom=z}>{z*100}%</button>{/each}
          <button aria-label={t('Perbesar','Zoom in')} onclick={()=>zoomTo((zoom||fitScale)*1.25)}><ZoomIn /></button>
          <button aria-label={t('Muat layar','Fit to screen')} aria-pressed={!zoom} onclick={()=>zoom=0}><Maximize /></button>
          <span>{Math.round((zoom||fitScale)*100)}% · {t('tahan Spasi untuk menggeser','hold Space to pan')}</span>
        </div>
      </div>
    {:else}
      <div class="preview">
        <img src={source} width={imageWidth} height={imageHeight} alt={t('Asli','Original')} />
        {#if last && slug!=='image-resize'}<img src={last} alt={t('Hasil','Result')} style:clip-path={'inset(0 0 0 '+compare+'%)'} />
          <i style:left={compare+'%'}></i>
          <input type="range" aria-label={t('Bandingkan','Compare')} bind:value={compare} />
        {/if}
      </div>
      <p>{items[0].name} · {bytes(items[0].size)}</p>
      {#if last && slug==='image-resize'}
        <p>{t('Pratinjau hasil','Output preview')} · {outSize} px</p>
        <div class="preview"><img src={last} alt={t('Hasil','Output')} /></div>
      {/if}
    {/if}
  {/if}
  {#if issue}<p role="alert">{limit ? t('Rentang halaman yang tersedia','Available pages')+' 1–'+limit : t('File gagal diproses. Periksa format dan ukuran.','Could not process file. Check format and dimensions.')}</p>{/if}
  {#if projectFailed}<p role="alert">{t('Proyek tidak bisa dibuka. Pilih file .lacikit yang utuh.','Could not open the project. Choose an intact .lacikit file.')}</p>{/if}
  {#if imageFailed}<p role="alert">{t('Gambar tambahan gagal dibuka.','Could not open the added image.')}</p>{/if}
</div>

{#if items.length}
<aside class="inspector" aria-label={t('Pengaturan','Settings')}>
  {#if pdf}
    {#if slug==='pdf-split'}
      <section><h2>Mode</h2>
        <Seg legend={t('Cara memisah','Split mode')} options={[['pick',t('Ambil halaman','Keep pages')],['remove',t('Hapus halaman','Remove pages')],
          ['ranges',t('Rentang jadi file terpisah','Ranges to separate files')],['each',t('Tiap halaman jadi file','Each page to a file')],['every',t('Tiap N halaman','Every N pages')]]} bind:value={splitMode} change={reset}/>
        {#if splitMode==='every'}<label>N<input type="number" min="1" bind:value={everyN} oninput={reset}/></label>{/if}
      </section>
    {/if}
    {#if ranged && (slug!=='pdf-split' || !['each','every'].includes(splitMode))}
      <section><h2>{t('Halaman','Pages')}</h2>
        <label>{organizing ? t('Pilih halaman','Select pages') : t('Halaman','Pages')}<input type="text" placeholder="1-3, 5" disabled={!listCount} bind:value={spec} oninput={reset}/></label>
        <div class="row">
          <button class="secondary" disabled={!listCount} onclick={()=>{spec='1-'+listCount;reset()}}>{t('Semua halaman','All pages')}</button>
          <button class="secondary" disabled={!listCount} onclick={()=>{spec=pageList(listCount!,2);reset()}}>{t('Ganjil','Odd')}</button>
          <button class="secondary" disabled={(listCount ?? 0)<2} onclick={()=>{spec=pageList(listCount!,2,2);reset()}}>{t('Genap','Even')}</button>
        </div>
      </section>
    {/if}
    {#if slug==='images-to-pdf'}
      <section><h2>{t('Pengaturan halaman','Page setup')}</h2>
        <Seg legend={t('Ukuran halaman','Page size')} options={[['a4','A4'],['letter','Letter'],['legal','Legal'],['a5','A5'],['fit',t('Ikuti gambar','Fit image')]]} bind:value={pageSize} change={reset}/>
        {#if pageSize!=='fit'}
          <Seg legend={t('Orientasi','Orientation')} options={[['auto',t('Otomatis','Auto')],['portrait',t('Tegak','Portrait')],['landscape',t('Mendatar','Landscape')]]} bind:value={orientation} change={reset}/>
          <Seg legend={t('Penempatan','Placement')} options={[[false,t('Muat utuh','Fit inside')],[true,t('Penuhi halaman','Fill page')]]} bind:value={fill} change={reset}/>
        {/if}
        <label>{t('Margin','Margin')} mm<input type="number" min="0" max="50" bind:value={margin} oninput={reset}/></label>
        <label>{t('Kualitas gambar','Image quality')} {imageQuality===100 ? t('lossless (PNG)','lossless (PNG)') : imageQuality+'% (JPEG)'}<input type="range" min="30" max="100" bind:value={imageQuality} oninput={reset}/></label>
      </section>
    {/if}
    {#if organizing}
      <section><h2>Watermark</h2>
        <label>{t('Teks watermark','Watermark text')}<input type="text" placeholder={t('RAHASIA','CONFIDENTIAL')} bind:value={watermark} oninput={reset}/></label>
        {#if watermark.trim()}
          <label>{t('Ukuran','Size')} {markSize}%<input type="range" min="4" max="30" bind:value={markSize} oninput={reset}/></label>
          <label>{t('Opasitas','Opacity')} {markOpacity}%<input type="range" min="5" max="100" bind:value={markOpacity} oninput={reset}/></label>
          <p>{t('Huruf Latin saja (font standar PDF).','Latin letters only (standard PDF font).')}</p>
        {/if}
      </section>
    {/if}
    {#if slug==='pdf-merge'}<section><p>{t('Urutkan file dengan seret atau tombol panah. Kosongkan kolom halaman untuk memakai semua halaman.','Reorder files by dragging or with the arrows. Leave pages empty to use every page.')}</p></section>{/if}
  {:else if items.length>1}
    {@render outputSettings(reset)}
    <section><h2>{t('Nama file','File names')}</h2>
      <label>{t('Akhiran nama file','File name suffix')}<input type="text" placeholder="-web" bind:value={suffix} oninput={reset}/></label>
    </section>
  {:else if source}
    {#if crop}
      {#if canvasColor && panel==='select'}
        <section><h2>{t('Kanvas','Canvas')}</h2>
          <label>{t('Warna latar','Background color')}<input type="color" value={canvasColor} onchange={e=>paintCanvas(e.currentTarget.value)}/></label>
        </section>
      {/if}
      {#if panel==='crop'}
        <section><h2>{t('Rasio','Aspect ratio')}</h2>
          <div class="grid">{#each aspects as [value,name]}<button class="secondary" aria-pressed={Math.abs(cropAspect-value)<1e-9} onclick={()=>aspectPreset(value)}>{name}</button>{/each}</div>
        </section>
        <section><h2>{t('Putar & balik','Rotate & flip')}</h2>
          <div class="grid">
            <button class="secondary" onclick={()=>turn(-1)}><RotateCcw />{t('Putar kiri','Rotate left')}</button>
            <button class="secondary" onclick={()=>turn(1)}><RotateCw />{t('Putar kanan','Rotate right')}</button>
            <button class="secondary" aria-pressed={flipX} onclick={()=>flip('flipX')}><FlipHorizontal2 />{t('Balik horizontal','Flip horizontal')}</button>
            <button class="secondary" aria-pressed={flipY} onclick={()=>flip('flipY')}><FlipVertical2 />{t('Balik vertikal','Flip vertical')}</button>
          </div>
          <label>{t('Luruskan','Straighten')} {straighten}°<input type="range" min="-45" max="45" bind:value={straighten} oninput={scheduleBake} onchange={record}/></label>
        </section>
        <section><h2>{t('Perspektif','Perspective')}</h2>
          <label>{t('Vertikal','Vertical')} {perspectiveV}<input type="range" min="-50" max="50" bind:value={perspectiveV} oninput={scheduleBake} onchange={record}/></label>
          <label>{t('Horizontal','Horizontal')} {perspectiveH}<input type="range" min="-50" max="50" bind:value={perspectiveH} oninput={scheduleBake} onchange={record}/></label>
        </section>
        <section><h2>{t('Ukuran potong','Crop size')}</h2>
          <div class="pair">
            <label>X<input type="number" min="0" value={x} onchange={e=>{x=e.currentTarget.valueAsNumber;numericCrop()}}/></label>
            <label>Y<input type="number" min="0" value={y} onchange={e=>{y=e.currentTarget.valueAsNumber;numericCrop()}}/></label>
            <label>{t('Lebar','Width')}<input type="number" min="1" value={width} onchange={e=>{width=e.currentTarget.valueAsNumber;numericCrop()}}/></label>
            <label>{t('Tinggi','Height')}<input type="number" min="1" value={height} onchange={e=>{height=e.currentTarget.valueAsNumber;numericCrop()}}/></label>
          </div>
          <button class="secondary" onclick={resetEdits}>{t('Atur ulang edit','Reset edits')}</button>
        </section>
      {:else if panel==='adjust'}
        <section><h2>{t('Penyesuaian','Adjust')}</h2>
          {#each tones as [key,id,en,min,max]}
            <label>{t(id,en)} {tone[key]}{key==='warmth'?'':'%'}<input type="range" {min} {max} bind:value={tone[key]} oninput={scheduleBake} onchange={record}/></label>
          {/each}
          <button class="secondary" onclick={()=>{tone={...neutral};scheduleBake();record()}}>{t('Atur ulang penyesuaian','Reset adjustments')}</button>
        </section>
      {:else if panel==='filters'}
        <section><h2>Filter</h2>
          <div class="grid">{#each filters as [id,en,values]}
            {@const next={...neutral,...values}}
            <button class="secondary" aria-pressed={Object.keys(neutral).every(k=>tone[k as keyof typeof neutral]===next[k as keyof typeof neutral])}
              onclick={()=>{tone=next;scheduleBake();record()}}>{t(id,en)}</button>
          {/each}</div>
          <p>{t('Filter mengisi nilai Penyesuaian; atur lebih lanjut di sana.','Filters set the Adjust values; fine-tune them there.')}</p>
        </section>
      {:else if panel==='frame'}
        <section><h2>{t('Bingkai & border','Frame & border')}</h2>
          <label>{t('Tebal border','Border width')} {borderWidth}px<input type="range" min="0" max="200" bind:value={borderWidth} oninput={compress} onchange={record}/></label>
          <label>{t('Warna border','Border color')}<input type="color" bind:value={borderColor} oninput={compress} onchange={record}/></label>
          <label>{t('Sudut membulat','Corner radius')} {radius}px<input type="range" min="0" max="400" bind:value={radius} oninput={compress} onchange={record}/></label>
        </section>
      {:else if panel==='layers'}
        <section><h2>{t('Lapisan','Layers')}</h2>
          {#if layers.length}
            <ol class="layers" aria-label={t('Lapisan, paling atas lebih dulu','Layers, top first')}>
              {#each [...layers].reverse() as layer (layer.id)}
                {@const index=layers.indexOf(layer)}
                {@const name=t(...names[layer.kind])+(layer.text?' · '+layer.text.slice(0,24):'')}
                <li class="row file">
                  <button class="layer-name" aria-label={t('Pilih lapisan','Select layer')+' · '+name} aria-pressed={selected===layer.id} disabled={layer.kind==='erase'} onclick={()=>{selected=layer.id;panel='select'}}>{name}</button>
                  <button aria-label={t('Naikkan','Bring forward')+' · '+name} disabled={index===layers.length-1} onclick={()=>shiftLayer(layer.id,1)}><ArrowUp /></button>
                  <button aria-label={t('Turunkan','Send backward')+' · '+name} disabled={!index} onclick={()=>shiftLayer(layer.id,-1)}><ArrowDown /></button>
                  <button aria-label={(layer.hidden?t('Tampilkan','Show'):t('Sembunyikan','Hide'))+' · '+name} aria-pressed={!!layer.hidden} onclick={()=>commitLayers(layers.map(l=>l.id===layer.id?{...l,hidden:!l.hidden}:l))}>{#if layer.hidden}<EyeOff />{:else}<Eye />{/if}</button>
                  <button aria-label={t('Hapus lapisan','Delete layer')+' · '+name} onclick={()=>{if(selected===layer.id) selected=undefined;commitLayers(layers.filter(l=>l.id!==layer.id))}}><Trash2 /></button>
                </li>
              {/each}
            </ol>
          {:else}<p>{t('Belum ada lapisan. Pilih alat teks, bentuk, atau kuas.','No layers yet. Pick the text, shape or brush tool.')}</p>{/if}
        </section>
      {:else if panel==='select'}
        <section class="layer-section"><h2>{t('Lapisan terpilih','Selected layer')}</h2>
          {#if active}
            {#if active.kind!=='image'}<label>{t('Warna','Color')}<input type="color" value={active.color} oninput={e=>editLayer({color:e.currentTarget.value},false)} onchange={e=>editLayer({color:e.currentTarget.value},true)}/></label>{/if}
            {#if active.kind==='text'}
              <label>{t('Isi teks','Text')}<input id="layer-text" type="text" value={active.text} oninput={e=>editLayer({text:e.currentTarget.value},false)} onchange={e=>editLayer({text:e.currentTarget.value},true)}/></label>
              <label>{t('Ukuran huruf','Font size')} {active.size}px<input type="range" min="8" max="400" value={active.size} oninput={e=>editLayer({size:e.currentTarget.valueAsNumber},false)} onchange={e=>editLayer({size:e.currentTarget.valueAsNumber},true)}/></label>
            {:else if active.kind==='image'}
              {@const pct=Math.round((active.x2-active.x1)/imageWidth*100)}
              <label>{t('Lebar gambar','Image width')} {pct}%<input type="range" min="2" max="100" value={pct}
                oninput={e=>{const w=Math.max(1,Math.round(imageWidth*e.currentTarget.valueAsNumber/100));editLayer({x2:active.x1+w,y2:active.y1+Math.max(1,Math.round(w*active.image!.height/active.image!.width))},false)}}
                onchange={()=>commitLayers(layers)}/></label>
            {:else}
              <label>{t('Ketebalan lapisan','Layer size')} {active.size}px<input type="range" min="1" max="120" value={active.size} oninput={e=>editLayer({size:e.currentTarget.valueAsNumber},false)} onchange={e=>editLayer({size:e.currentTarget.valueAsNumber},true)}/></label>
            {/if}
            {@const deg=Math.round((active.angle ?? 0)*180/Math.PI)}
            <label>{t('Rotasi','Rotation')} {deg}°<input type="range" min="-180" max="180" value={deg}
              oninput={e=>editLayer({angle:e.currentTarget.valueAsNumber*Math.PI/180 || undefined},false)} onchange={()=>commitLayers(layers)}/></label>
            <button class="secondary" onclick={()=>{const id=active.id;selected=undefined;commitLayers(layers.filter(l=>l.id!==id))}}><Trash2 />{t('Hapus lapisan','Delete layer')}</button>
          {:else}<p>{t('Klik lapisan di gambar untuk memilihnya.','Click a layer on the image to select it.')}</p>{/if}
        </section>
      {:else}
        <section><h2>{t(...names[tool as Kind])}</h2>
          <label>{t('Warna','Color')}<input type="color" bind:value={color}/></label>
          {#if tool==='text'}
            <label>{t('Ukuran','Size')} {stroke}<input type="range" min="1" max="120" bind:value={stroke}/></label>
            <button class="secondary" onclick={()=>addText()}><Plus />{t('Tambah teks','Add text')}</button>
          {:else}
            <label>{t('Ketebalan','Size')} {stroke}px<input type="range" min="1" max="120" bind:value={stroke}/></label>
            {#if tool==='rect' || tool==='ellipse'}<label class="check"><input type="checkbox" bind:checked={fillShape}/>{t('Isi bentuk','Fill shape')}</label>{/if}
          {/if}
        </section>
      {/if}
    {:else if slug==='image-resize'}
      <section><h2>{t('Ukuran','Size')}</h2>
        <Seg legend={t('Satuan','Units')} options={[[false,t('Piksel','Pixels')],[true,t('Persen','Percent')]]} bind:value={percent}/>
        <div class="pair">
          <label>{t('Lebar','Width')}{percent?' %':''}<input type="number" min="1" value={scaled(width,imageWidth)} oninput={e=>{
            const v=e.currentTarget.valueAsNumber;width=Math.max(1,Math.round(percent?imageWidth*v/100:v));
            if(locked) height=Math.max(1,Math.round(width/ratio));compress()}}/></label>
          <label>{t('Tinggi','Height')}{percent?' %':''}<input type="number" min="1" value={scaled(height,imageHeight)} oninput={e=>{
            const v=e.currentTarget.valueAsNumber;height=Math.max(1,Math.round(percent?imageHeight*v/100:v));
            if(locked) width=Math.max(1,Math.round(height*ratio));compress()}}/></label>
        </div>
        <label class="check"><input type="checkbox" bind:checked={locked}/>{#if locked}<Lock />{:else}<LockOpen />{/if}{t('Kunci rasio','Lock ratio')}</label>
        <div class="grid">
          {#each [25,50,75,100] as p}<button class="secondary" onclick={()=>{width=Math.max(1,Math.round(imageWidth*p/100));height=Math.max(1,Math.round(imageHeight*p/100));compress()}}>{p===100?t('Asli','Original'):p+'%'}</button>{/each}
        </div>
      </section>
      <section><h2>Preset</h2>
        <div class="grid">{#each presets as [name,w,h]}<button class="secondary preset" onclick={()=>{width=w;height=h;compress()}}><strong>{name}</strong><small>{w}×{h}</small></button>{/each}</div>
      </section>
    {/if}
    {@render resultSection()}
    {@render outputSettings(compress)}
    {#if crop && last}<section><h2>{t('Pratinjau hasil','Output preview')}</h2><img class="thumb" src={last} alt={t('Pratinjau hasil','Output preview')}/></section>{/if}
    {#if last && size>items[0].size && !init.fullFrame}<section><p class="warn" role="note">{t('Hasil lebih besar dari file asli. Turunkan kualitas, pilih format lain, atau pakai file asli.','Larger than original. Lower the quality, choose another format, or keep the original.')}</p></section>{/if}
  {/if}
</aside>
{/if}

<p class="statusline" aria-live="polite">
  {#if busy}<span role="status">{t('Memproses…','Processing…')}</span><button class="link" onclick={reset}>{t('Batal','Cancel')}</button>
  {:else if !items.length}{t('Pilih file untuk mulai','Choose a file to start')}
  {:else if pdf}{items.length} {t('file','files')}{#if pageCount} · {selectedPages} {t('halaman','pages')}{/if}{#if result} · {t('siap diunduh','ready to download')} {bytes(size)}{/if}
  {:else if items.length>1}{items.length} {t('gambar','images')}{#if result} · ZIP {bytes(size)}{/if}
  {:else if result && init.fullFrame}{imageWidth} × {imageHeight} px · {bytes(size)}
  {:else if result}{bytes(items[0].size)} → {bytes(size)} ({size>items[0].size?'+':''}{Math.round(size/items[0].size*100-100)}%)
  {:else}{items[0].name}{/if}
</p>

<style>
  .editing {padding:0;display:flex;flex-direction:column;min-height:0}
  .editor {display:grid;grid-template-columns:auto minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto;flex:1;min-height:0;min-width:0}
  .rail {grid-row:1/3;display:flex;flex-direction:column;gap:2px;padding:8px 6px;border-right:1px solid var(--line);overflow:auto;background:var(--soft)}
  .rail button[aria-pressed=true],.zoombar [aria-pressed=true] {background:var(--ink);color:var(--bg)}
  /* Fit-to-screen never scrolls: a scrollbar popping up (a handle or text past the edge) would resize the picture. */
  .canvas-wrap.zoomed {overflow:auto;scrollbar-gutter:stable}
  .canvas-wrap {overflow:hidden;display:flex;min-height:0;min-width:0;padding:12px;background:repeating-conic-gradient(var(--soft) 0 25%,var(--bg) 0 50%) 0 0/20px 20px}
  .canvas-inner {margin:auto;display:flex;flex-direction:column}
  .zoombar {display:flex;align-items:center;gap:2px;padding:4px 8px;border-top:1px solid var(--line);flex-wrap:wrap}
  .zoombar button {font-size:13px;font-weight:600;padding:0 8px;min-width:40px}
  .zoombar span {margin-left:auto;font-size:13px;color:var(--muted)}
  .grid {display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:6px;margin-bottom:10px}
  .grid button {font-size:14px;padding:0 8px}
  .grid [aria-pressed=true] {background:var(--ink);color:var(--bg)}
  .preset {flex-direction:column;gap:0;line-height:1.2;padding:6px}
  .preset small {font-size:12px}
  .pair {display:grid;grid-template-columns:1fr 1fr;gap:0 10px}
  .stat {grid-template-columns:repeat(3,minmax(0,1fr));grid-auto-flow:column;grid-template-rows:auto auto}
  .stat dd {font-size:20px;font-weight:750;color:var(--ink);white-space:nowrap}
  /* Tight group: three icons take the room two buttons did, so the bar does not wrap. */
  .history {display:flex;gap:2px}
  .history button {padding-inline:9px;min-width:0}
  .warn {background:#fff4d6;color:#6b4400;border:1px solid #f0d28a;border-radius:10px;padding:10px 12px}
  /* Room for the largest set of layer settings, so selecting and deselecting does not move what follows. */
  @media (min-width:1024px){ .layer-section {min-height:27rem} }
  .tool-actions a.off {opacity:.5;cursor:default;transition:opacity .15s 1.5s}
  .thumb {display:block;max-width:100%;max-height:160px;margin-top:10px;border-radius:8px;border:1px solid var(--line)}
  .layers {list-style:none;padding:0;margin:0}
  .layer-name {flex:1;justify-content:flex-start;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .layer-name[aria-pressed=true] {outline:2px solid var(--blue)}
  @media(max-width:1023px) {
    .editing {height:72dvh}
    .editor {grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr) auto}
    .rail {grid-row:auto;flex-direction:row;border-right:0;border-bottom:1px solid var(--line)}
  }
</style>

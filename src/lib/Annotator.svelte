<script lang="ts">
  import LayerCanvas from './LayerCanvas.svelte';
  import { snap, type Gap, type Guide, snapEdge } from './snap';
  import { bounds, font, hit, moved, resized, type Handle, type Kind, type Layer } from './annotate';
  // The drawing surface. Tool options, layer list and history live in the photo editor (Workspace).
  // Like a design canvas: click selects, drag moves, handles resize and rotate, and drawing tools hand back to selection.
  let {source,imageWidth,imageHeight,width,layers=$bindable(),tool,color,size,fill,text,selected=$bindable(),editing=$bindable(),commit,done,t}:
    {source:string;imageWidth:number;imageHeight:number;width:number;layers:Layer[];tool:Kind|'select';color:string;size:number;fill:boolean;
     text:string;selected:number|undefined;editing:number|undefined;commit:(list:Layer[])=>void;done?:()=>void;t:(id:string,en:string)=>string}=$props();
  let draft=$state<Layer>();
  let guides=$state.raw<Guide[]>([]), gaps=$state.raw<Gap[]>([]);
  let stage: HTMLDivElement;
  // Ids are unique across the editor, which also adds layers (images, text from the panel).
  const nextId=()=>Math.max(0,...layers.map(l=>l.id))+1;
  let drag: {id:number;x:number;y:number;layer?:Layer;mode?:'move'|'rotate'|Handle} | undefined;
  const active=$derived(layers.find(layer=>layer.id===selected && !layer.hidden && layer.kind!=='erase'));
  const box=$derived(active && bounds(active));
  // Text and pictures keep their proportions; shapes can stretch freely.
  const fixed=$derived(active?.kind==='text' || active?.kind==='image');
  const handles=$derived<Handle[]>(fixed ? ['nw','ne','se','sw'] : ['nw','n','ne','e','se','s','sw','w']);
  const drawing=$derived(tool!=='select');

  function point(event:PointerEvent){
    const b=stage.getBoundingClientRect();
    return [Math.round((event.clientX-b.left)*imageWidth/b.width),Math.round((event.clientY-b.top)*imageHeight/b.height)];
  }
  function update(layer:Layer){commit(layers.map(l=>l.id===layer.id?layer:l))}
  // Text is an element first: a box appears with placeholder words selected, and typing replaces them in place.
  function addText(x:number,y:number){
    const size=Math.max(12,Math.round(imageWidth/16));
    const layer:Layer={id:nextId(),kind:'text',x1:x,y1:y,x2:x,y2:y,color,size,text};
    layers=[...layers,layer];
    selected=editing=layer.id;
    done?.();
  }
  const edited=$derived(layers.find(l=>l.id===editing && l.kind==='text'));
  const scale=$derived(width/imageWidth);
  function type(value:string){ layers=layers.map(l=>l.id===editing?{...l,text:value}:l) }
  function finish(){
    const layer=edited;
    editing=undefined;
    if(!layer) return;
    const empty=!layer.text?.trim();
    if(empty) selected=undefined;
    commit(empty ? layers.filter(l=>l.id!==layer.id) : layers);
  }
  function focusAll(node:HTMLTextAreaElement){ requestAnimationFrame(()=>{ node.focus({preventScroll:true}); node.select() }) }
  function grab(event:PointerEvent,mode:'rotate'|Handle){
    if(event.button!==0 || drag || !active) return;
    event.preventDefault();
    event.stopPropagation();
    stage.focus({preventScroll:true});
    const [x,y]=point(event);
    drag={id:event.pointerId,x,y,layer:active,mode};
    stage.setPointerCapture(event.pointerId);
  }
  function down(event:PointerEvent){
    if(event.button!==0 || drag) return;
    event.preventDefault();
    if(editing!==undefined) finish();
    stage.focus({preventScroll:true});
    const [x,y]=point(event);
    if(tool==='text'){addText(x,y);return}
    if(tool==='select'){
      const b=stage.getBoundingClientRect();
      const found=hit(layers,x,y,8*imageWidth/b.width);
      selected=found?.id;
      if(!found) return;
      drag={id:event.pointerId,x,y,layer:found,mode:'move'};
    } else {
      drag={id:event.pointerId,x,y};
      draft={id:nextId(),kind:tool,x1:x,y1:y,x2:x,y2:y,color,size,fill,points:tool==='brush'||tool==='erase'?[x,y]:undefined};
    }
    stage.setPointerCapture(event.pointerId);
  }
  function move(event:PointerEvent){
    if(!drag || event.pointerId!==drag.id) return;
    const [x,y]=point(event);
    const start=drag.layer;
    if(start){
      let next:Layer;
      if(drag.mode==='move'){
        next=moved(start,x-drag.x,y-drag.y);
        // Sticky alignment; hold Alt to place freely.
        if(!event.altKey){
          const others=layers.filter(l=>l.id!==start.id && !l.hidden && l.kind!=='erase' && l.kind!=='brush').map(bounds);
          const hit=snap(bounds(next),others,imageWidth,imageHeight,7*imageWidth/stage.getBoundingClientRect().width);
          next=moved(next,hit.dx,hit.dy); guides=hit.guides; gaps=hit.gaps;
        } else { guides=[]; gaps=[] }
      }
      else if(drag.mode==='rotate'){
        const b=bounds(start);
        let angle=Math.atan2(y-(b.y+b.h/2),x-(b.x+b.w/2))+Math.PI/2;
        const step=Math.PI/(event.shiftKey?12:180);
        angle=Math.round(angle/step)*step;
        // Snap to upright within 3 degrees.
        if(Math.abs(Math.atan2(Math.sin(angle),Math.cos(angle)))<Math.PI/60) angle=0;
        next={...start,angle:angle||undefined};
      } else {
        // A free resize of an upright element sticks to the same lines as a move does.
        const keep=fixed!==event.shiftKey;
        let to={x,y,guides:[] as typeof guides};
        if(!keep && !start.angle && start.kind!=='text' && !event.altKey){
          const others=layers.filter(l=>l.id!==start.id && !l.hidden && l.kind!=='erase' && l.kind!=='brush').map(bounds);
          to=snapEdge(x,y,drag.mode!,others,imageWidth,imageHeight,7*imageWidth/stage.getBoundingClientRect().width);
        }
        guides=to.guides; gaps=[];
        next=resized(start,drag.mode!,to.x,to.y,keep);
      }
      layers=layers.map(l=>l.id===start.id?next:l);
      return;
    }
    if(!draft) return;
    draft=draft.points?{...draft,points:[...draft.points,x,y]}:{...draft,x2:x,y2:y};
  }
  function up(event:PointerEvent){
    if(drag?.id!==event.pointerId) return;
    const start=drag.layer;
    drag=undefined;
    guides=[]; gaps=[];
    if(start){
      const now=layers.find(l=>l.id===start.id);
      if(now && now!==start) commit(layers);
      return;
    }
    const shape=draft;
    draft=undefined;
    if(!shape) return;
    const big=shape.points?shape.points.length>2:Math.hypot(shape.x2-shape.x1,shape.y2-shape.y1)>3;
    if(!big) return;
    commit([...layers,shape]);
    if(shape.kind==='erase' || shape.kind==='brush') return;
    selected=shape.id;
    done?.();
  }
  function keys(event:KeyboardEvent){
    if(!active) return;
    if(event.key==='Delete' || event.key==='Backspace'){event.preventDefault();remove(active.id);return}
    if(event.key==='Escape'){selected=undefined;return}
    if(event.key==='Enter' && active.kind==='text'){event.preventDefault();editing=active.id;return}
    const step=(event.shiftKey?10:1)*Math.max(1,Math.round(imageWidth/400));
    const d={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]}[event.key];
    if(!d) return;
    event.preventDefault();
    update(moved(active,d[0],d[1]));
  }
  function remove(id:number){
    if(selected===id) selected=undefined;
    commit(layers.filter(l=>l.id!==id));
  }
  const pct=(v:number,of:number)=>v/of*100+'%';
</script>
<p class="instructions">{tool==='select'
  ? t('Klik lapisan untuk memilih. Seret untuk memindahkan, tarik titik sudut untuk mengubah ukuran, dan tarik bulatan atas untuk memutar. Klik dua kali teks untuk mengubahnya.','Click a layer to select it. Drag to move, pull a corner to resize, and pull the top dot to rotate. Double-click text to edit it.')
  : tool==='text' ? t('Klik pada gambar untuk menaruh kotak teks, lalu langsung ketik.','Click the image to drop a text box, then type.')
  : t('Seret pada gambar untuk menggambar.','Drag on the image to draw.')}</p>
<!-- A drawing surface with its own pointer and key handling is an application region; Svelte's role list does not count it as interactive. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div class="annotate-stage" bind:this={stage} tabindex="0" role="application" aria-label={t('Kanvas anotasi','Annotation canvas')}
  style:width={width+'px'} style:aspect-ratio={imageWidth+'/'+imageHeight}
  style:cursor={tool==='select'?'default':'crosshair'}
  onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} onkeydown={keys}
  ondblclick={()=>{if(active?.kind==='text') editing=active.id}} ondragstart={e=>e.preventDefault()}>
  <img src={source} alt={t('Gambar yang dianotasi','Image being annotated')} draggable="false"/>
  <LayerCanvas layers={editing===undefined ? layers : layers.filter(l=>l.id!==editing)} {draft} {imageWidth} {imageHeight}/>
  {#if edited}
    {@const b=bounds(edited)}
    <textarea class="text-edit" aria-label={t('Isi teks di gambar','Text on the image')} wrap="off" spellcheck="false" use:focusAll
      value={edited.text} rows={(edited.text ?? '').split('\n').length} oninput={e=>type(e.currentTarget.value)} onblur={finish}
      onkeydown={e=>{ e.stopPropagation(); if(e.key==='Escape' || (e.key==='Enter' && (e.ctrlKey || e.metaKey))){ e.preventDefault(); e.currentTarget.blur() } }}
      onpointerdown={e=>e.stopPropagation()} ondblclick={e=>e.stopPropagation()}
      style:left={pct(edited.x1,imageWidth)} style:top={pct(edited.y1,imageHeight)} style:width={(b.w+edited.size*.5)*scale+'px'} style:height={(edited.text ?? '').split('\n').length*edited.size*1.2*scale+'px'}
      style:font={font(edited.size*scale)} style:line-height="1.2" style:color={edited.color}
      style:transform-origin={b.w*scale/2+'px '+b.h*scale/2+'px'} style:transform={edited.angle ? `rotate(${edited.angle}rad)` : undefined}></textarea>
  {/if}
  {#each guides as g (g.axis+g.at)}<i class="guide {g.axis}" style={g.axis==='x' ? 'left:'+pct(g.at,imageWidth) : 'top:'+pct(g.at,imageHeight)}></i>{/each}
  {#each gaps as g, n (n)}
    <i class="gap {g.axis}" style={g.axis==='x' ? `left:${pct(g.from,imageWidth)};width:${pct(g.to-g.from,imageWidth)};top:${pct(g.cross,imageHeight)}` : `top:${pct(g.from,imageHeight)};height:${pct(g.to-g.from,imageHeight)};left:${pct(g.cross,imageWidth)}`}><b>{Math.round(g.to-g.from)}</b></i>
  {/each}
  {#if active && box && !drawing && editing===undefined}
    <div class="selection" style:left={pct(box.x,imageWidth)} style:top={pct(box.y,imageHeight)} style:width={pct(box.w,imageWidth)} style:height={pct(box.h,imageHeight)}
      style:transform={active.angle ? `rotate(${active.angle}rad)` : undefined}>
      {#each handles as h (h)}<span class="handle {h}" onpointerdown={e=>grab(e,h)} aria-hidden="true"></span>{/each}
      <span class="handle rotate" onpointerdown={e=>grab(e,'rotate')} aria-hidden="true"></span>
    </div>
  {/if}
</div>

<style>
  .annotate-stage {position:relative;margin-inline:auto;user-select:none;touch-action:none;flex-shrink:0}
  .annotate-stage img {position:absolute;inset:0;width:100%;height:100%;pointer-events:none;-webkit-user-drag:none}
  .annotate-stage:focus-visible {outline:3px solid var(--blue);outline-offset:2px}
  /* Fixed height for every tool, so a longer or shorter hint never moves the picture. */
  .guide,.gap {position:absolute;pointer-events:none;z-index:3}
  .guide.x {top:0;bottom:0;width:0;border-left:1px solid #d6249f}
  .guide.y {left:0;right:0;height:0;border-top:1px solid #d6249f}
  .gap {display:grid;place-items:center}
  .gap.x {height:0;border-top:1px dashed #d6249f}
  .gap.y {width:0;border-left:1px dashed #d6249f}
  .gap b {font:700 11px/1 system-ui,sans-serif;background:#d6249f;color:#fff;border-radius:8px;padding:3px 6px}
  .text-edit {position:absolute;margin:0;padding:0;border:0;outline:2px dashed #174bd6;outline-offset:3px;background:transparent;resize:none;overflow:hidden;white-space:pre;min-height:0;z-index:2;cursor:text}
  .instructions {font-size:.9rem;line-height:1.4;height:2.8em;overflow:auto;display:grid;align-content:center;margin:0 0 8px;text-align:center}
  @media (max-width:640px){ .instructions {height:5.6em} }
  .selection {position:absolute;box-sizing:border-box;outline:2px solid #174bd6;outline-offset:3px;pointer-events:none}
  .handle {position:absolute;width:12px;height:12px;transform:translate(-50%,-50%);background:#fff;border:2px solid #174bd6;border-radius:50%;box-sizing:border-box;pointer-events:auto;touch-action:none}
  /* A larger invisible target for touch. */
  .handle::after {content:'';position:absolute;inset:-10px}
  .nw,.w,.sw {left:-3px} .n,.s,.rotate {left:50%} .ne,.e,.se {left:calc(100% + 3px)}
  .nw,.n,.ne {top:-3px} .w,.e {top:50%} .sw,.s,.se {top:calc(100% + 3px)}
  .nw,.se {cursor:nwse-resize} .ne,.sw {cursor:nesw-resize} .n,.s {cursor:ns-resize} .w,.e {cursor:ew-resize}
  .rotate {top:-30px;cursor:grab;background:#174bd6}
  .rotate::before {content:'';position:absolute;left:3px;top:8px;width:2px;height:19px;background:#174bd6}
</style>

<script lang="ts">
  import { fitCrop } from './crop-ratio';
  type Rect = {x:number; y:number; width:number; height:number};
  import type { Snippet } from 'svelte';
  let {source, imageWidth, imageHeight, width, rect, aspect, change, commit, t, children}: {
    source:string;
    imageWidth:number;
    imageHeight:number;
    // Displayed width in CSS pixels (zoom); falls back to fitting a 480px-tall box.
    width?:number;
    rect:Rect;
    aspect:number;
    change:(rect:Rect)=>void;
    commit:()=>void;
    t:(id:string,en:string)=>string;
    children?:Snippet;
  }=$props();

  let stage: HTMLDivElement;
  const corners = ['nw','ne','sw','se'];
  let drag: {id:number; x:number; y:number; direction:string; rect:Rect; scaleX:number; scaleY:number; startX:number; startY:number} | undefined;
  const clamp = (value:number,min:number,max:number) => Math.min(max,Math.max(min,value));

  function begin(event:PointerEvent,direction:string) {
    if(drag || event.button!==0) return;
    event.preventDefault();
    event.stopPropagation();
    const bounds=stage.getBoundingClientRect();
    const scaleX=imageWidth/bounds.width;
    const scaleY=imageHeight/bounds.height;
    drag={
      id:event.pointerId, x:event.clientX, y:event.clientY, direction, rect:{...rect},
      scaleX, scaleY,
      startX:clamp(Math.round((event.clientX-bounds.left)*scaleX),0,imageWidth-1),
      startY:clamp(Math.round((event.clientY-bounds.top)*scaleY),0,imageHeight-1)
    };
    stage.setPointerCapture(event.pointerId);
  }
  function move(event:PointerEvent) {
    if(!drag || event.pointerId!==drag.id) return;
    const {rect:initial,direction}=drag;
    const dx=Math.round((event.clientX-drag.x)*drag.scaleX);
    const dy=Math.round((event.clientY-drag.y)*drag.scaleY);
    if(direction==='draw'){
      if(dx===0 && dy===0) return;
      const {startX,startY}=drag;
      const maxWidth=Math.max(1,dx<0?startX:imageWidth-startX);
      const maxHeight=Math.max(1,dy<0?startY:imageHeight-startY);
      const {width,height}=aspect
        ? fitCrop(aspect,maxWidth,maxHeight,Math.max(Math.abs(dx),Math.abs(dy)*aspect))
        : {width:clamp(Math.abs(dx),1,maxWidth),height:clamp(Math.abs(dy),1,maxHeight)};
      change({x:dx<0?Math.max(0,startX-width):startX,y:dy<0?Math.max(0,startY-height):startY,width,height});
      return;
    }
    if(direction==='move'){
      change({...initial,x:clamp(initial.x+dx,0,imageWidth-initial.width),y:clamp(initial.y+dy,0,imageHeight-initial.height)});
      return;
    }
    const west=direction.endsWith('w');
    const north=direction.startsWith('n');
    const anchorX=west?initial.x+initial.width:initial.x;
    const anchorY=north?initial.y+initial.height:initial.y;
    const maxWidth=west?anchorX:imageWidth-anchorX;
    const maxHeight=north?anchorY:imageHeight-anchorY;
    let width=clamp(initial.width+(west?-dx:dx),1,maxWidth);
    let height=clamp(initial.height+(north?-dy:dy),1,maxHeight);
    if(aspect){
      const requested=Math.abs(dx)>Math.abs(dy*aspect)?width:height*aspect;
      ({width,height}=fitCrop(aspect,maxWidth,maxHeight,requested));
    }
    change({x:west?anchorX-width:anchorX,y:north?anchorY-height:anchorY,width,height});
  }
  function end(event:PointerEvent) {
    if(drag?.id!==event.pointerId) return;
    drag=undefined;
    commit();
  }
  function keys(event:KeyboardEvent) {
    if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    const step=event.shiftKey?10:1;
    change({...rect,
      x:clamp(rect.x+(event.key==='ArrowLeft'?-step:event.key==='ArrowRight'?step:0),0,imageWidth-rect.width),
      y:clamp(rect.y+(event.key==='ArrowUp'?-step:event.key==='ArrowDown'?step:0),0,imageHeight-rect.height)});
    commit();
  }
</script>

<p class="instructions">{t('Seret kotak untuk memindahkan, tarik sudut untuk mengubah ukuran, atau seret di luar kotak untuk memilih area baru.','Drag the box to move it, pull a corner to resize, or drag outside the box to select a new area.')}</p>
<div class="crop-stage" bind:this={stage}
  style:width={width ? width+'px' : 'min(100%, '+(480*imageWidth/imageHeight)+'px)'}
  style:aspect-ratio={imageWidth+'/'+imageHeight}
  onpointerdown={e=>begin(e,'draw')} ondragstart={e=>e.preventDefault()}
  onpointermove={move} onpointerup={end} onpointercancel={end} onlostpointercapture={end}
  role="group" aria-label={t('Pratinjau potong gambar','Crop preview')}>
  <img src={source} alt={t('Gambar asli','Original image')} draggable="false" />
  {@render children?.()}
  <div class="selection" style:left={rect.x/imageWidth*100+'%'} style:top={rect.y/imageHeight*100+'%'}
    style:width={rect.width/imageWidth*100+'%'} style:height={rect.height/imageHeight*100+'%'}>
    <button class="move" aria-label={t('Geser area potong dengan tombol panah','Move crop area with arrow keys')}
      onpointerdown={e=>begin(e,'move')} onkeydown={keys}></button>
    {#each corners as corner}
      <span class={'handle '+corner} aria-hidden="true" onpointerdown={e=>begin(e,corner)}></span>
    {/each}
  </div>
</div>

<style>
  /* Fixed height for every tool, so a longer or shorter hint never moves the picture. */
  .instructions {font-size:.9rem;line-height:1.4;height:2.8em;overflow:auto;display:grid;align-content:center;margin:0 0 8px;text-align:center}
  @media (max-width:640px){ .instructions {height:5.6em} }
  .crop-stage {position:relative;margin-inline:auto;overflow:hidden;border-radius:12px;user-select:none;touch-action:none;cursor:crosshair;overflow-anchor:none;flex-shrink:0}
  img {position:absolute;inset:0;width:100%;height:100%;pointer-events:none;-webkit-user-drag:none}
  .selection {position:absolute;box-shadow:0 0 0 200vmax #090e20a8;outline:1px solid white;outline-offset:-1px}
  .move {position:absolute;inset:0;width:100%;height:100%;min-height:0;min-width:0;border-radius:0;cursor:move;touch-action:none}
  .move:hover,.move:active {background:transparent!important;transform:none!important}
  .move:focus-visible {outline-offset:-4px}
  .handle {position:absolute;width:28px;height:28px;z-index:1;touch-action:none}
  .handle::before {position:absolute;inset:8px;content:'';background:white;border:1px solid #172037;border-radius:2px}
  .nw {top:-8px;left:-8px;cursor:nwse-resize}
  .ne {top:-8px;right:-8px;cursor:nesw-resize}
  .sw {bottom:-8px;left:-8px;cursor:nesw-resize}
  .se {bottom:-8px;right:-8px;cursor:nwse-resize}
</style>

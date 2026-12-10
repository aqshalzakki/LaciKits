<script lang="ts">
  import { drawLayers, drawLayer, type Layer } from './annotate';
  let {layers,draft,imageWidth,imageHeight}:
    {layers:Layer[];draft?:Layer;imageWidth:number;imageHeight:number}=$props();
  let canvas: HTMLCanvasElement;
  $effect(()=>{
    // Reallocating a full-size canvas on every pointer move is slow on large photos, so only resize on change.
    if(canvas.width!==imageWidth) canvas.width=imageWidth;
    if(canvas.height!==imageHeight) canvas.height=imageHeight;
    const ctx=canvas.getContext('2d')!;
    ctx.clearRect(0,0,imageWidth,imageHeight);
    drawLayers(ctx,layers);
    if(draft) drawLayer(ctx,draft);
  });
</script>
<canvas bind:this={canvas} aria-hidden="true"></canvas>

<style>
  canvas {position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
</style>

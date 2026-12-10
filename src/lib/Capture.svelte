<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import Seg from './Seg.svelte';
  import Copy from './Copy.svelte';
  import { save } from './save';
  import { Camera, Square, Circle, Trash2, FolderOpen, Play, Download } from '@lucide/svelte';
  // Camera and microphone tools: QR scanner, webcam photo and video, screen and voice recorder.
  // Streams and recordings stay in memory in this tab; nothing is uploaded or stored.
  let {slug,t}: {slug:string;t:(id:string,en:string)=>string}=$props();

  // The page remounts the tool when the slug changes, so reading it once is correct.
  const kind=untrack(()=>slug);
  const isQr=kind==='qr-scanner', isPhoto=kind==='webcam-photo', isVoice=kind==='voice-recorder', isScreen=kind==='screen-recorder', isCam=kind==='webcam-recorder';
  const hasVideo=!isVoice;
  const recorder=isCam||isScreen||isVoice;

  let video=$state<HTMLVideoElement>();
  let picker=$state<HTMLInputElement>();
  let stream=$state<MediaStream|null>(null);
  let err=$state('');
  let busy=$state(false);
  let devices=$state<MediaDeviceInfo[]>([]);
  let deviceId=$state('');
  let res=$state('1280');
  let mirror=$state(true);
  let audioOn=$state(true);
  let delay=$state('0');
  let countdown=$state(0);
  let level=$state(0);
  let now=$state(Date.now());
  let raf=0, ctx: AudioContext|undefined, rec: MediaRecorder|undefined, chunks: Blob[]=[];
  let recording=$state(false), recStart=0;
  type Out={name:string;blob:Blob;url:string};
  let outputs=$state<Out[]>([]);
  let found=$state<{text:string;at:number;source:string}[]>([]);
  let poly=$state<number[][]|null>(null);
  let dims=$state({w:640,h:480});
  let message=$state('');

  onMount(()=>{
    const id=setInterval(()=>now=Date.now(),250);
    return ()=>{ clearInterval(id); stop(); outputs.forEach(o=>URL.revokeObjectURL(o.url)) };
  });

  function friendly(e: unknown){
    const n=(e as DOMException)?.name;
    if(n==='NotAllowedError'||n==='SecurityError') return isScreen ? t('Berbagi layar dibatalkan atau ditolak.','Screen sharing was cancelled or denied.') : t('Izin ditolak. Izinkan akses di pengaturan situs browser lalu coba lagi.','Permission denied. Allow access in the browser site settings and try again.');
    if(n==='NotFoundError'||n==='OverconstrainedError') return t('Perangkat tidak ditemukan.','No matching device was found.');
    if(n==='NotReadableError'||n==='AbortError') return t('Perangkat sedang dipakai aplikasi lain.','The device is in use by another application.');
    return e instanceof Error && e.message ? e.message : t('Gagal memulai.','Could not start.');
  }
  async function start(){
    stop(); err=''; busy=true;
    try {
      if(!navigator.mediaDevices?.getUserMedia) throw new Error(t('Browser ini tidak mendukung akses perangkat, atau halaman tidak memakai HTTPS.','This browser does not support device access, or the page is not served over HTTPS.'));
      const dev=deviceId ? {exact:deviceId} : undefined;
      if(isScreen) stream=await navigator.mediaDevices.getDisplayMedia({video:true,audio:audioOn});
      else if(isVoice) stream=await navigator.mediaDevices.getUserMedia({audio:{deviceId:dev,echoCancellation:true,noiseSuppression:true}});
      else stream=await navigator.mediaDevices.getUserMedia({video:{deviceId:dev,width:{ideal:+res},facingMode:isQr&&!dev?'environment':undefined},audio:isCam&&audioOn});
      // Labels only appear after permission, so list devices now.
      if(!isScreen) devices=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind===(isVoice?'audioinput':'videoinput'));
      stream.getVideoTracks()[0]?.addEventListener('ended',()=>{ if(recording) stopRec(); stop() });
      if(video && hasVideo){ video.srcObject=stream; await video.play(); dims={w:video.videoWidth||640,h:video.videoHeight||480} }
      loop();
    } catch(e){ err=friendly(e); stop() }
    finally { busy=false }
  }
  function stop(){
    cancelAnimationFrame(raf); if(recording) rec?.stop();
    stream?.getTracks().forEach(tr=>tr.stop()); stream=null; level=0; poly=null;
    void ctx?.close(); ctx=undefined;
    if(video) video.srcObject=null;
  }

  // ---- one frame loop: QR decoding and the microphone level meter
  let jsQR: typeof import('jsqr').default|undefined;
  async function loop(){
    if(isQr) jsQR=(await import('jsqr')).default;
    let analyser: AnalyserNode|undefined, data: Uint8Array<ArrayBuffer>|undefined;
    if(isVoice||(isCam&&audioOn)||(isScreen&&audioOn)){
      const src=stream?.getAudioTracks().length ? stream : null;
      if(src){ ctx=new AudioContext(); analyser=ctx.createAnalyser(); analyser.fftSize=512; ctx.createMediaStreamSource(src).connect(analyser); data=new Uint8Array(analyser.fftSize) }
    }
    const c=document.createElement('canvas'), x=c.getContext('2d',{willReadFrequently:true})!; let last=0;
    const tick=(ts:number)=>{
      if(!stream) return;
      raf=requestAnimationFrame(tick);
      if(analyser&&data){ analyser.getByteTimeDomainData(data); let peak=0; for(const v of data) peak=Math.max(peak,Math.abs(v-128)); level=Math.min(1,peak/90) }
      if(isQr && jsQR && video && video.readyState>=2 && ts-last>110){
        last=ts; const s=Math.min(1,640/video.videoWidth); c.width=Math.round(video.videoWidth*s); c.height=Math.round(video.videoHeight*s);
        x.drawImage(video,0,0,c.width,c.height); const img=x.getImageData(0,0,c.width,c.height), r=jsQR(img.data,c.width,c.height,{inversionAttempts:'dontInvert'});
        if(r?.data){ poly=['topLeftCorner','topRightCorner','bottomRightCorner','bottomLeftCorner'].map(k=>[(r.location as any)[k].x/s,(r.location as any)[k].y/s]); dims={w:video.videoWidth,h:video.videoHeight}; add(r.data,t('Kamera','Camera')) } else poly=null;
      }
    };
    raf=requestAnimationFrame(tick);
  }
  function add(text:string,source:string){
    const last=found[0];
    if(last && last.text===text && Date.now()-last.at<4000){ found[0]={...last,at:Date.now()}; return }
    found=[{text,at:Date.now(),source},...found].slice(0,50);
  }
  const kindOf=(s:string)=>/^https?:\/\//i.test(s)?'URL':/^WIFI:/i.test(s)?'Wi-Fi':/^mailto:/i.test(s)?'Email':/^tel:/i.test(s)?'Tel':/^BEGIN:VCARD/i.test(s)?'vCard':/^geo:/i.test(s)?'Geo':/^otpauth:/i.test(s)?'OTP':t('Teks','Text');

  // ---- QR from image files
  async function decodeFiles(list: FileList|File[]|null|undefined){
    if(!list?.length) return;
    message=''; jsQR??=(await import('jsqr')).default;
    let missed=0;
    for(const f of Array.from(list)){
      try {
        const b=await createImageBitmap(f); let hit: string|undefined;
        for(const side of [1600,900,500]){
          const s=Math.min(1,side/Math.max(b.width,b.height)), c=document.createElement('canvas'); c.width=Math.max(1,Math.round(b.width*s)); c.height=Math.max(1,Math.round(b.height*s));
          const x=c.getContext('2d',{willReadFrequently:true})!; x.fillStyle='#fff'; x.fillRect(0,0,c.width,c.height); x.drawImage(b,0,0,c.width,c.height);
          const r=jsQR(x.getImageData(0,0,c.width,c.height).data,c.width,c.height,{inversionAttempts:'attemptBoth'}); if(r?.data){ hit=r.data; break }
        }
        b.close();
        if(hit) add(hit,f.name); else missed++;
      } catch { missed++ }
    }
    if(missed) message=t(`${missed} gambar tidak berisi kode QR yang terbaca. Coba gambar yang lebih jelas atau lebih besar.`,`${missed} image(s) had no readable QR code. Try a sharper or larger image.`);
  }

  // ---- photo
  const stamp=()=>new Date().toISOString().slice(11,19).replace(/:/g,'');
  function push(name:string,blob:Blob){ outputs=[{name,blob,url:URL.createObjectURL(blob)},...outputs] }
  async function snap(){
    if(!video||!stream) return;
    for(let n=+delay;n>0;n--){ countdown=n; await new Promise(r=>setTimeout(r,1000)); if(!stream){ countdown=0; return } }
    countdown=0;
    if(!video.videoWidth) return; // no frame decoded yet
    const c=document.createElement('canvas'); c.width=video.videoWidth; c.height=video.videoHeight; const x=c.getContext('2d')!;
    if(mirror){ x.translate(c.width,0); x.scale(-1,1) }
    x.drawImage(video,0,0);
    push(`photo-${stamp()}.png`,await new Promise<Blob>(r=>c.toBlob(b=>r(b!),'image/png')));
  }

  // ---- recording
  const mimes=isVoice ? ['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/ogg;codecs=opus'] : ['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm','video/mp4'];
  function startRec(){
    if(!stream) return;
    const mime=mimes.find(m=>MediaRecorder.isTypeSupported(m));
    rec=new MediaRecorder(stream,mime?{mimeType:mime}:undefined); chunks=[];
    rec.ondataavailable=e=>{ if(e.data.size) chunks.push(e.data) };
    rec.onstop=()=>{ recording=false; const type=rec?.mimeType||mime||'video/webm'; if(chunks.length) push(`${slug}-${stamp()}.${type.includes('mp4')?(isVoice?'m4a':'mp4'):type.includes('ogg')?'ogg':'webm'}`,new Blob(chunks,{type})) };
    rec.start(1000); recording=true; recStart=Date.now();
  }
  function stopRec(){ if(rec&&rec.state!=='inactive') rec.stop() }
  const elapsed=$derived.by(()=>{ void now; if(!recording) return '00:00'; const s=Math.floor((Date.now()-recStart)/1000); return `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}` });
  function remove(o:Out){ URL.revokeObjectURL(o.url); outputs=outputs.filter(x=>x!==o) }
  const size=(n:number)=>n<1048576?(n/1024).toFixed(0)+' KB':(n/1048576).toFixed(1)+' MB';
  let dragging=$state(false);
</script>

<input hidden type="file" accept="image/*" multiple bind:this={picker} onchange={()=>{ void decodeFiles(Array.from(picker?.files ?? [])); if(picker) picker.value='' }}/>
<div class="tool-actions">
  {#if !stream}
    <button class="primary" disabled={busy} onclick={start}>{#if isScreen}<Play />{t('Pilih layar','Choose screen')}{:else}<Camera />{busy ? t('Meminta izin…','Asking permission…') : isVoice ? t('Aktifkan mikrofon','Turn on microphone') : t('Aktifkan kamera','Turn on camera')}{/if}</button>
  {:else}
    {#if isPhoto}<button class="primary" disabled={countdown>0} onclick={snap}><Camera />{countdown>0 ? countdown : t('Ambil foto','Take photo')}</button>{/if}
    {#if recorder}
      {#if recording}<button class="primary rec" onclick={stopRec}><Square />{t('Berhenti','Stop')} · {elapsed}</button>
      {:else}<button class="primary" onclick={startRec}><Circle />{t('Rekam','Record')}</button>{/if}
    {/if}
    <button class="secondary" onclick={stop}><Square />{isQr ? t('Matikan kamera','Camera off') : isScreen ? t('Berhenti berbagi','Stop sharing') : t('Matikan','Turn off')}</button>
  {/if}
  {#if isQr}<button class="secondary" onclick={()=>picker?.click()}><FolderOpen />{t('Dari gambar','From image')}</button>{/if}
</div>

<div class="stage capture" class:dragging role="region" aria-label={t('Area kerja','Workspace')}
  ondragover={e=>{ if(isQr){ e.preventDefault(); dragging=true } }} ondragleave={()=>dragging=false}
  ondrop={e=>{ if(isQr){ e.preventDefault(); e.stopPropagation(); dragging=false; void decodeFiles(e.dataTransfer?.files) } }}>
  {#if err}<p role="alert" class="err">{err}</p>{/if}
  {#if hasVideo}
    <div class="vid" class:live={!!stream} style:aspect-ratio="{dims.w} / {dims.h}">
      <video bind:this={video} muted playsinline class:mirror={mirror && (isPhoto||isCam)} aria-label={t('Pratinjau langsung','Live preview')}></video>
      {#if poly}<svg viewBox="0 0 {dims.w} {dims.h}" aria-hidden="true"><polygon points={poly.map(p=>p.join(',')).join(' ')}/></svg>{/if}
      {#if !stream}
        <div class="idle"><Camera /><p>{isQr ? t('Arahkan kamera ke kode QR, atau pilih/seret gambar berisi QR.','Point the camera at a QR code, or choose or drop an image with one.') : isScreen ? t('Pilih layar, jendela, atau tab untuk direkam.','Pick a screen, window or tab to record.') : t('Kamera belum aktif. Video tidak dikirim ke mana pun.','The camera is off. Video is never sent anywhere.')}</p></div>
      {/if}
      {#if countdown>0}<div class="count">{countdown}</div>{/if}
      {#if recording}<span class="badge-rec">● REC {elapsed}</span>{/if}
    </div>
  {:else}
    <div class="voice">
      <div class="meter" role="meter" aria-label={t('Level suara','Sound level')} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(level*100)}><span style:width="{level*100}%"></span></div>
      <p class="clock">{elapsed}</p>
      {#if !stream}<p class="hint">{t('Mikrofon belum aktif.','The microphone is off.')}</p>{/if}
    </div>
  {/if}
  {#if message}<p class="hint">{message}</p>{/if}

  {#if isQr}
    {#if found.length}
      <ul class="results">
        {#each found as r (r.at+r.text)}
          <li><div><span class="tag">{kindOf(r.text)}</span><small>{r.source} · {new Date(r.at).toLocaleTimeString()}</small></div>
            <pre>{r.text}</pre>
            <div class="row"><Copy value={r.text} {t}/>{#if /^https?:\/\//i.test(r.text)}<a class="secondary" href={r.text} target="_blank" rel="noopener noreferrer nofollow">{t('Buka tautan','Open link')}</a>{/if}</div></li>
        {/each}
      </ul>
    {/if}
  {:else if outputs.length}
    <div class="outs">
      {#each outputs as o (o.url)}
        <figure>
          {#if o.blob.type.startsWith('image')}<img src={o.url} alt={o.name}/>{:else if o.blob.type.startsWith('audio')}<audio controls src={o.url}></audio>{:else}<video controls playsinline src={o.url}><track kind="captions"/></video>{/if}
          <figcaption><span>{o.name}</span><small>{size(o.blob.size)}</small>
            <button class="secondary" onclick={()=>save(o.blob,o.name)}><Download />{t('Unduh','Download')}</button>
            <button class="secondary" aria-label={t('Hapus','Delete')} onclick={()=>remove(o)}><Trash2 /></button></figcaption>
        </figure>
      {/each}
    </div>
  {/if}
</div>

<aside class="inspector" aria-label={t('Pengaturan','Settings')}>
  <section><h2>{t('Pengaturan','Settings')}</h2>
    {#if devices.length>1 && !isScreen}
      <label>{isVoice ? t('Mikrofon','Microphone') : t('Kamera','Camera')}<select bind:value={deviceId} onchange={start}>{#each devices as d,i}<option value={d.deviceId}>{d.label || `${i+1}`}</option>{/each}</select></label>
    {/if}
    {#if hasVideo && !isScreen}
      <Seg legend={t('Resolusi','Resolution')} options={[['640','480p'],['1280','720p'],['1920','1080p']]} bind:value={res} change={()=>stream&&start()}/>
    {/if}
    {#if isPhoto}
      <Seg legend={t('Hitung mundur','Self-timer')} options={[['0',t('Mati','Off')],['3','3s'],['10','10s']]} bind:value={delay}/>
    {/if}
    {#if isPhoto||isCam}<label class="check"><input type="checkbox" bind:checked={mirror}/>{t('Cerminkan pratinjau','Mirror preview')}</label>{/if}
    {#if isCam||isScreen}<label class="check"><input type="checkbox" bind:checked={audioOn} disabled={!!stream}/>{isScreen ? t('Rekam suara sistem/tab jika tersedia','Record system/tab audio when available') : t('Rekam suara','Record audio')}</label>{/if}
  </section>
  <section><h2>{t('Privasi','Privacy')}</h2>
    <p>{t('Kamera, mikrofon dan layar hanya diproses di tab ini. Tidak ada yang diunggah; hasil rekaman hilang saat tab ditutup kecuali kamu unduh.','The camera, microphone and screen are processed in this tab only. Nothing is uploaded; recordings are gone when you close the tab unless you download them.')}</p>
  </section>
</aside>
<p class="statusline" aria-live="polite">{recording ? t('Merekam','Recording')+' · '+elapsed : stream ? (isQr ? t('Memindai…','Scanning…') : t('Aktif','Live')) : err ? t('Gagal memulai','Could not start') : t('Belum aktif','Not started')}{isQr&&found.length ? ` · ${found.length} ${t('hasil','results')}` : outputs.length ? ` · ${outputs.length} ${t('file','files')}` : ''}</p>

<style>
  .capture {display:flex;flex-direction:column;gap:14px}
  .capture.dragging {outline:2px dashed var(--blue);outline-offset:-6px}
  .err {color:#dc2626;margin:0}
  .hint {color:var(--muted);margin:0}
  .vid {position:relative;width:100%;max-width:760px;max-height:60vh;align-self:center;background:#0b1020;border-radius:16px;overflow:hidden}
  .vid video {display:block;width:100%;height:100%;object-fit:contain}
  .vid video.mirror {transform:scaleX(-1)}
  .vid:not(.live) video {visibility:hidden}
  .vid svg {position:absolute;inset:0;width:100%;height:100%;stroke:none;stroke-width:0;pointer-events:none}
  .vid polygon {fill:#16a34a44;stroke:#22c55e;stroke-width:6;stroke-linejoin:round}
  .idle {position:absolute;inset:0;display:grid;place-content:center;justify-items:center;gap:10px;padding:20px;text-align:center;color:#cbd5e1}
  .idle :global(svg) {width:40px;height:40px}
  .idle p {margin:0;max-width:34ch}
  .count {position:absolute;inset:0;display:grid;place-items:center;font:800 120px/1 system-ui;color:#fff;text-shadow:0 4px 24px #0008}
  .badge-rec {position:absolute;top:12px;left:12px;padding:4px 10px;border-radius:999px;background:#dc2626;color:#fff;font-weight:700;font-size:13px}
  .rec {background:#dc2626;border-color:#dc2626}
  .voice {display:grid;gap:12px;justify-items:center;padding:28px 12px;border:1px solid var(--line);border-radius:16px;background:var(--soft)}
  .meter {width:min(100%,420px);height:18px;border-radius:9px;background:var(--line);overflow:hidden}
  .meter span {display:block;height:100%;background:linear-gradient(90deg,#16a34a,#eab308 70%,#dc2626);transition:width .08s linear}
  .clock {margin:0;font:700 48px/1 ui-monospace,Consolas,monospace;font-variant-numeric:tabular-nums}
  .results {list-style:none;margin:0;padding:0;display:grid;gap:10px}
  .results li {padding:12px 14px;border:1px solid var(--line);border-radius:14px;background:var(--soft);display:grid;gap:8px;min-width:0}
  .results li > div:first-child {display:flex;align-items:center;gap:10px}
  .results small {color:var(--muted)}
  .tag {padding:2px 8px;border-radius:999px;background:var(--blue);color:#fff;font-size:12px;font-weight:700}
  .results pre {margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.5 ui-monospace,Consolas,monospace;max-height:30vh;overflow:auto}
  .row {display:flex;gap:8px;flex-wrap:wrap}
  .results a {display:inline-flex;align-items:center;padding:0 14px;min-height:40px;border-radius:12px;text-decoration:none}
  .outs {display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr));gap:12px}
  .outs figure {margin:0;display:grid;gap:6px;min-width:0}
  .outs img,.outs video {width:100%;border-radius:12px;background:#0b1020}
  .outs audio {width:100%}
  .outs figcaption {display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:14px}
  .outs figcaption span {overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex:1 1 100px}
  .outs figcaption small {color:var(--muted)}
  .inspector label {display:flex;flex-direction:column;gap:6px;margin-top:12px;font-size:14px;font-weight:600}
  .inspector label.check {flex-direction:row;align-items:center}
  @media (prefers-reduced-motion:reduce){ .meter span {transition:none} }
</style>

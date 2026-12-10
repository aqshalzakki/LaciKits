<script lang="ts">
  import { onMount } from 'svelte';
  import Seg from './Seg.svelte';
  import { RotateCcw, Vibrate, Activity, Gamepad2 } from '@lucide/svelte';
  // Live input diagnostics: keyboard, game controller (Gamepad API) and mouse. Nothing leaves the page.
  let {slug,t}: {slug:string;t:(id:string,en:string)=>string}=$props();

  // ---------------- Keyboard ----------------
  type K=[code:string,label:string,x:number,y:number,w?:number,h?:number];
  function row(y:number,x:number,items:(number|[string,string,number?])[]){
    const out:K[]=[];
    for(const it of items){ if(typeof it==='number'){x+=it;continue} out.push([it[0],it[1],x,y,it[2]??1]); x+=it[2]??1 }
    return out;
  }
  const letters=(s:string)=>[...s].map(c=>['Key'+c,c] as [string,string]);
  const fn=(a:number,b:number)=>Array.from({length:b-a+1},(_,i)=>['F'+(a+i),'F'+(a+i)] as [string,string]);
  const main:K[]=[
    ...row(0,0,[['Escape','Esc'],1,...fn(1,4),.5,...fn(5,8),.5,...fn(9,12)]),
    ...row(1.25,0,[['Backquote','`'],...[...'1234567890'].map(d=>['Digit'+d,d] as [string,string]),['Minus','-'],['Equal','='],['Backspace','Bksp',2]]),
    ...row(2.25,0,[['Tab','Tab',1.5],...letters('QWERTYUIOP'),['BracketLeft','['],['BracketRight',']'],['Backslash','\\',1.5]]),
    ...row(3.25,0,[['CapsLock','Caps',1.75],...letters('ASDFGHJKL'),['Semicolon',';'],['Quote',"'"],['Enter','Enter',2.25]]),
    ...row(4.25,0,[['ShiftLeft','Shift',2.25],...letters('ZXCVBNM'),['Comma',','],['Period','.'],['Slash','/'],['ShiftRight','Shift',2.75]]),
    ...row(5.25,0,[['ControlLeft','Ctrl',1.25],['MetaLeft','Win',1.25],['AltLeft','Alt',1.25],['Space','Space',6.25],['AltRight','Alt',1.25],['MetaRight','Win',1.25],['ContextMenu','Menu',1.25],['ControlRight','Ctrl',1.25]]),
  ];
  const nav:K[]=[
    ...row(0,15.25,[['PrintScreen','PrtSc'],['ScrollLock','ScrLk'],['Pause','Pause']]),
    ...row(1.25,15.25,[['Insert','Ins'],['Home','Home'],['PageUp','PgUp']]),
    ...row(2.25,15.25,[['Delete','Del'],['End','End'],['PageDown','PgDn']]),
    ...row(4.25,16.25,[['ArrowUp','↑']]),
    ...row(5.25,15.25,[['ArrowLeft','←'],['ArrowDown','↓'],['ArrowRight','→']]),
  ];
  const pad:K[]=[
    ...row(1.25,18.5,[['NumLock','Num'],['NumpadDivide','/'],['NumpadMultiply','*'],['NumpadSubtract','-']]),
    ...row(2.25,18.5,[['Numpad7','7'],['Numpad8','8'],['Numpad9','9']]),
    ...row(3.25,18.5,[['Numpad4','4'],['Numpad5','5'],['Numpad6','6']]),
    ...row(4.25,18.5,[['Numpad1','1'],['Numpad2','2'],['Numpad3','3']]),
    ...row(5.25,18.5,[['Numpad0','0',2],['NumpadDecimal','.']]),
    ['NumpadAdd','+',21.5,2.25,1,2],['NumpadEnter','Enter',21.5,4.25,1,2],
  ];
  let layout=$state<'full'|'tkl'|'60'>('full');
  const keys=$derived(layout==='full'?[...main,...nav,...pad]:layout==='tkl'?[...main,...nav]:main.filter(k=>k[3]>0));
  const unitsW=$derived(layout==='full'?22.5:layout==='tkl'?18.25:15);
  const unitsH=$derived(layout==='60'?5.25:6.25);
  const top=$derived(layout==='60'?1.25:0);
  let down=$state<Record<string,boolean>>({});
  let tested=$state<Record<string,boolean>>({});
  let extra=$state<string[]>([]);
  let log=$state<{code:string;key:string;held:number;at:number}[]>([]);
  let last=$state<KeyboardEvent|null>(null);
  let chatter=$state<Record<string,number>>({});
  let rollover=$state(0);
  let focused=$state(false);
  let board=$state<HTMLElement>();
  const pressedAt:Record<string,number>={}, releasedAt:Record<string,number>={};
  const known=$derived(new Set(keys.map(k=>k[0])));
  const testedCount=$derived(keys.filter(k=>tested[k[0]]).length);
  function keydown(e:KeyboardEvent){
    // Tab still moves focus so keyboard users can leave the test area.
    if(e.code!=='Tab') e.preventDefault();
    e.stopPropagation();
    last=e;
    const code=e.code || 'Unidentified:'+e.key;
    if(e.repeat) return;
    const now=performance.now();
    if(releasedAt[code] && now-releasedAt[code]<35) chatter[code]=(chatter[code] ?? 0)+1;
    pressedAt[code]=now; down[code]=true; tested[code]=true;
    if(!known.has(code) && !extra.includes(code)) extra=[...extra,code];
    rollover=Math.max(rollover,Object.values(down).filter(Boolean).length);
  }
  function keyup(e:KeyboardEvent){
    if(e.code!=='Tab') e.preventDefault();
    e.stopPropagation();
    const code=e.code || 'Unidentified:'+e.key, now=performance.now();
    // PrintScreen often only fires keyup.
    if(!pressedAt[code]){ pressedAt[code]=now; tested[code]=true }
    down[code]=false; releasedAt[code]=now;
    log=[{code,key:e.key,held:Math.round(now-pressedAt[code]),at:Date.now()},...log].slice(0,30);
    delete pressedAt[code];
  }
  function blurBoard(){ focused=false; down={}; for(const k in pressedAt) delete pressedAt[k] }
  function resetKeys(){ down={}; tested={}; extra=[]; log=[]; last=null; chatter={}; rollover=0; board?.focus() }
  const chatterTotal=$derived(Object.values(chatter).reduce((a,b)=>a+b,0));

  // ---------------- Gamepad ----------------
  type Pad={index:number;id:string;mapping:string;buttons:{pressed:boolean;value:number}[];axes:number[];timestamp:number;vibration:boolean};
  let pads=$state<Pad[]>([]);
  let active=$state(0);
  let deadzone=$state(0.1);
  let labels=$state<'xbox'|'ps'|'nintendo'>('xbox');
  let hz=$state(0);
  let circ=$state<number[][]>([new Array(72).fill(0),new Array(72).fill(0)]);
  let drift=$state<{busy:boolean;result?:{mean:number;max:number}[]}>({busy:false});
  let rumble=$state({strong:1,weak:1,ms:600});
  let trail=$state<number[][][]>([[],[]]);
  let testedBtn=$state<boolean[]>([]);
  let peak=$state([0,0]);
  let frame=0, stamps:number[]=[], lastStamp=-1, driftSamples:number[][]=[];
  const pad0=$derived(pads.find(p=>p.index===active) ?? pads[0]);
  // Drift potential without pressing anything: whenever a stick has been still near the centre for a
  // second, it is taken to be released, and where it rests shows how far it fails to return.
  let rest=$state<(number|null)[]>([null,null]);
  const still:{x:number;y:number;at:number}[]=[{x:9,y:9,at:0},{x:9,y:9,at:0}];
  function watchRest(s:number,x:number,y:number,now:number){
    const from=still[s], m=Math.hypot(x,y);
    if(Math.hypot(x-from.x,y-from.y)>0.02 || m>=0.3){ still[s]={x,y,at:now}; return }
    if(now-from.at>=1000 && m>(rest[s] ?? -1)) rest[s]=m;
  }
  // 0.03 is normal wear on a good stick; from 0.15 games move on their own.
  const risk=(m:number)=>Math.round(Math.min(1,Math.max(0,(m-0.03)/0.12))*100);
  const level=(m:number)=>m<0.05 ? t('rendah','low') : m<0.1 ? t('sedang','medium') : t('tinggi','high');
  function poll(){
    const list=Array.from(navigator.getGamepads?.() ?? []).filter((g):g is Gamepad=>!!g);
    pads=list.map(g=>({index:g.index,id:g.id,mapping:g.mapping,buttons:g.buttons.map(b=>({pressed:b.pressed,value:b.value})),axes:[...g.axes],timestamp:g.timestamp,vibration:!!g.vibrationActuator}));
    const g=list.find(x=>x.index===active) ?? list[0];
    if(g){
      const now=performance.now();
      if(g.timestamp!==lastStamp){ lastStamp=g.timestamp; stamps.push(now) }
      while(stamps.length && now-stamps[0]>1000) stamps.shift();
      hz=stamps.length;
      g.buttons.forEach((b,i)=>{ if(b.pressed && !testedBtn[i]) testedBtn[i]=true });
      for(let k=0;k<2;k++){ const v=g.buttons[6+k]?.value ?? 0; if(v>peak[k]) peak[k]=v }
      for(let s=0;s<2;s++){
        const x=g.axes[s*2] ?? 0, y=g.axes[s*2+1] ?? 0, m=Math.hypot(x,y);
        if(m>0.3){ const b=Math.floor(((Math.atan2(y,x)+Math.PI)/(2*Math.PI))*72)%72; if(m>circ[s][b]) circ[s][b]=Math.min(1.5,m) }
        if(drift.busy) (driftSamples[s] ??= []).push(m);
        watchRest(s,x,y,now);
        const tr=trail[s]; if(!tr.length || Math.hypot(tr[tr.length-1][0]-x,tr[tr.length-1][1]-y)>0.004){ tr.push([x,y]); if(tr.length>48) tr.shift() } else if(tr.length) tr.shift();
      }
    }
    frame=requestAnimationFrame(poll);
  }
  function measureDrift(){
    driftSamples=[]; drift={busy:true};
    setTimeout(()=>{ drift={busy:false,result:[0,1].map(s=>{ const a=driftSamples[s] ?? [0]; return {mean:a.reduce((x,y)=>x+y,0)/a.length,max:Math.max(...a)} })} },3000);
  }
  function resetPad(){ testedBtn=[]; peak=[0,0]; drift={busy:false}; rest=[null,null]; still.forEach(p=>p.x=9); resetCirc() }
  function resetCirc(){ circ=[new Array(72).fill(0),new Array(72).fill(0)] }
  const circError=(s:number)=>{ const v=circ[s].filter(x=>x>0); return v.length<36 ? null : v.reduce((a,x)=>a+Math.abs(x-1),0)/v.length*100 };
  const circPath=(s:number,r:number,cx:number,cy:number)=>{ const pts=circ[s].map((m,i)=>{ if(!m) return null; const a=(i+.5)/72*2*Math.PI-Math.PI; return `${(cx+Math.cos(a)*m*r).toFixed(1)},${(cy+Math.sin(a)*m*r).toFixed(1)}` }).filter(Boolean); return pts.length>2 ? 'M'+pts.join('L')+'Z' : '' };
  const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms));
  async function rumbleFx(kind:'heavy'|'light'|'burst'|'pulse'){
    const act=(Array.from(navigator.getGamepads?.() ?? []).find(x=>x && x.index===(pad0?.index ?? 0)) as any)?.vibrationActuator;
    if(!act) return;
    const play=(strong:number,weak:number,duration:number)=>act.playEffect?.('dual-rumble',{duration,strongMagnitude:strong,weakMagnitude:weak}).catch(()=>{});
    if(kind==='heavy') await play(1,0,700);
    else if(kind==='light') await play(0,1,700);
    else for(let i=0;i<(kind==='burst'?3:6);i++){ await play(1,1,kind==='burst'?160:70); await sleep(kind==='burst'?260:140) }
  }
  async function vibrate(kind:'both'|'strong'|'weak'){
    const g=Array.from(navigator.getGamepads?.() ?? []).find(x=>x && x.index===(pad0?.index ?? 0));
    const act=(g as any)?.vibrationActuator;
    if(!act) return;
    await act.playEffect?.('dual-rumble',{duration:rumble.ms,strongMagnitude:kind==='weak'?0:rumble.strong,weakMagnitude:kind==='strong'?0:rumble.weak}).catch(()=>{});
  }
  const names={
    xbox:['A','B','X','Y','LB','RB','LT','RT','View','Menu','LS','RS','↑','↓','←','→','Xbox','Share'],
    ps:['✕','○','□','△','L1','R1','L2','R2','Create','Options','L3','R3','↑','↓','←','→','PS','Touchpad'],
    nintendo:['B','A','Y','X','L','R','ZL','ZR','−','+','LS','RS','↑','↓','←','→','Home','Capture'],
  };
  const btn=(i:number)=>pad0?.buttons[i];
  const on=(i:number)=>!!btn(i)?.pressed;
  const val=(i:number)=>btn(i)?.value ?? 0;
  const ax=(i:number)=>pad0?.axes[i] ?? 0;
  const dz=(x:number,y:number)=>Math.hypot(x,y)<deadzone;

  // ---------------- Mouse ----------------
  const mouseNames:[string,string][]=[['Kiri','Left'],['Tengah','Middle'],['Kanan','Right'],['Kembali','Back'],['Maju','Forward']];
  let mdown=$state([false,false,false,false,false]);
  let mcount=$state([0,0,0,0,0]);
  let mchatter=$state([0,0,0,0,0]);
  let dbl=$state(0);
  let wheel=$state({up:0,down:0,left:0,right:0,delta:0});
  let mhz=$state(0), mhzMax=$state(0);
  let pos=$state({x:0,y:0});
  const mUp:number[]=[0,0,0,0,0], moves:number[]=[];
  function mousedown(e:MouseEvent){
    e.preventDefault();
    const b=e.button; if(b>4) return;
    const now=performance.now();
    if(mUp[b] && now-mUp[b]<40) mchatter[b]++;
    mdown[b]=true; mcount[b]++;
  }
  function mouseup(e:MouseEvent){ e.preventDefault(); const b=e.button; if(b>4) return; mdown[b]=false; mUp[b]=performance.now() }
  function wheeled(e:WheelEvent){
    e.preventDefault();
    if(e.deltaY<0) wheel.up++; else if(e.deltaY>0) wheel.down++;
    if(e.deltaX<0) wheel.left++; else if(e.deltaX>0) wheel.right++;
    wheel.delta=Math.round(e.deltaY*100)/100;
  }
  function moved(e:PointerEvent){
    const now=performance.now(), n=(e as any).getCoalescedEvents?.().length || 1;
    for(let i=0;i<n;i++) moves.push(now);
    while(moves.length && now-moves[0]>1000) moves.shift();
    mhz=moves.length; if(mhz>mhzMax) mhzMax=mhz;
    const r=(e.currentTarget as HTMLElement).getBoundingClientRect(); pos={x:Math.round(e.clientX-r.left),y:Math.round(e.clientY-r.top)};
  }
  function resetMouse(){ mdown=[false,false,false,false,false]; mcount=[0,0,0,0,0]; mchatter=[0,0,0,0,0]; dbl=0; wheel={up:0,down:0,left:0,right:0,delta:0}; mhz=0; mhzMax=0 }

  onMount(()=>{
    if(slug==='keyboard-tester') board?.focus();
    if(slug==='gamepad-tester'){
      const update=()=>{ if(!pads.some(p=>p.index===active)) active=pads[0]?.index ?? 0 };
      addEventListener('gamepadconnected',update); addEventListener('gamepaddisconnected',update);
      frame=requestAnimationFrame(poll);
      return ()=>{ cancelAnimationFrame(frame); removeEventListener('gamepadconnected',update); removeEventListener('gamepaddisconnected',update) };
    }
  });
</script>

{#if slug==='keyboard-tester'}
  <div class="tool-actions">
    <button class="secondary" onclick={resetKeys}><RotateCcw />{t('Ulang','Reset')}</button>
  </div>
  <div class="stage devices">
    <div class="kb-wrap" class:idle={!focused}>
      <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
      <div class="kb" bind:this={board} tabindex="0" role="application" aria-label={t('Area tes keyboard. Tekan tombol apa saja.','Keyboard test area. Press any key.')}
        style:--w={unitsW} style:--h={unitsH}
        onkeydown={keydown} onkeyup={keyup} onfocus={()=>focused=true} onblur={blurBoard}>
        {#each keys as [code,label,x,y,w=1,h=1] (code)}
          <span class="key" class:down={down[code]} class:tested={tested[code]} class:bad={chatter[code]} title={code}
            style:left="calc({x} * var(--u))" style:top="calc({y-top} * var(--u))" style:width="calc({w} * var(--u) - 4px)" style:height="calc({h} * var(--u) - 4px)">{label}</span>
        {/each}
      </div>
      {#if !focused}<button class="kb-resume primary" onclick={()=>board?.focus()}>{t('Klik di sini lalu tekan tombol','Click here, then press keys')}</button>{/if}
    </div>
    {#if extra.length}<p class="dev-note">{t('Tombol lain terdeteksi:','Other keys detected:')} {#each extra as e}<code>{e}</code> {/each}</p>{/if}
    <div class="dev-stats">
      <div><b>{testedCount}/{keys.length}</b><span>{t('Tombol teruji','Keys tested')}</span></div>
      <div><b>{rollover}</b><span>{t('Maks. ditekan bersamaan','Max. pressed at once')}</span></div>
      <div class:warn={chatterTotal}><b>{chatterTotal}</b><span>{t('Indikasi chatter','Chatter hits')}</span></div>
      <div><b>{log[0]?.held ?? '—'}{log[0] ? ' ms' : ''}</b><span>{t('Lama tekan terakhir','Last hold time')}</span></div>
    </div>
    {#if log.length}
      <div class="log"><table><thead><tr><th>Code</th><th>Key</th><th>{t('Lama tekan','Held')}</th></tr></thead>
        <tbody>{#each log as l (l.at+l.code)}<tr><td>{l.code}</td><td>{l.key===' '?'Space':l.key}</td><td>{l.held} ms</td></tr>{/each}</tbody></table></div>
    {/if}
  </div>
  <aside class="inspector" aria-label={t('Pengaturan','Settings')}>
    <section><h2>{t('Tata letak','Layout')}</h2>
      <Seg legend={t('Ukuran keyboard','Keyboard size')} options={[['full','Full'],['tkl','TKL'],['60','60%']]} bind:value={layout}/>
    </section>
    <section><h2>{t('Tombol terakhir','Last key')}</h2>
      {#if last}
        <dl class="dev-dl"><dt>key</dt><dd>{last.key===' '?'Space':last.key}</dd><dt>code</dt><dd>{last.code}</dd><dt>keyCode</dt><dd>{last.keyCode}</dd><dt>location</dt><dd>{['Standard','Left','Right','Numpad'][last.location]}</dd><dt>{t('Pengubah','Modifiers')}</dt><dd>{[last.ctrlKey&&'Ctrl',last.shiftKey&&'Shift',last.altKey&&'Alt',last.metaKey&&'Meta'].filter(Boolean).join(' + ') || '—'}</dd></dl>
      {:else}<p>{t('Belum ada tombol ditekan.','No key pressed yet.')}</p>{/if}
    </section>
    <section><h2>{t('Cara membaca','How to read it')}</h2>
      <p class="dev-legend"><span class="key mini down"></span>{t('Sedang ditekan','Pressed now')} <span class="key mini tested"></span>{t('Sudah berfungsi','Works')} <span class="key mini bad"></span>Chatter</p>
      <p>{t('Chatter: tombol terdeteksi dua kali dalam <35 ms (switch aus). Tekan beberapa tombol sekaligus untuk menguji ghosting/rollover. Kombinasi sistem seperti Alt+Tab atau tombol Fn bisa tidak sampai ke browser.','Chatter: a key registering twice within 35 ms (a worn switch). Hold several keys together to test ghosting and rollover. System shortcuts such as Alt+Tab and the Fn key may never reach the browser.')}</p>
    </section>
  </aside>
  <p class="statusline" aria-live="polite">{focused ? t(`${testedCount} dari ${keys.length} tombol teruji`,`${testedCount} of ${keys.length} keys tested`) : t('Klik area keyboard untuk mulai','Click the keyboard area to start')}</p>

{:else if slug==='gamepad-tester'}
  {@const std=!pad0 || pad0.mapping==='standard'}
  {@const n=names[labels]}
  {@const total=pad0 ? Math.min(pad0.buttons.length,18) : 17}
  {@const done=testedBtn.filter(Boolean).length}
  <div class="tool-actions">
    <button class="secondary" onclick={resetPad}><RotateCcw />{t('Ulang','Reset')}</button>
    <button class="secondary" disabled={!pad0 || drift.busy} onclick={measureDrift}><Activity />{drift.busy ? t('Mengukur… jangan sentuh stik','Measuring… hands off the sticks') : t('Ukur drift (3 dtk)','Measure drift (3 s)')}</button>
    <button class="secondary" disabled={!pad0?.vibration} onclick={()=>vibrate('both')}><Vibrate />{t('Tes getar','Test rumble')}</button>
  </div>
  <div class="stage devices gp">
    <section class="gp-card gp-main">
      <header><span class="gp-ico"><Gamepad2 /></span><h2>{t('Tes Gamepad','Gamepad Tester')}</h2><span class="gp-badge" class:ok={!!pad0}>{pad0 ? t('Terhubung','Connected') : t('Belum terhubung','Not connected')}</span></header>
      <div class="gp-slots" role="group" aria-label={t('Slot controller','Controller slots')}>
        {#each [0,1,2,3] as slot}
          <button class="gp-slot" class:on={pad0?.index===slot} class:has={pads.some(p=>p.index===slot)} disabled={!pads.some(p=>p.index===slot)} onclick={()=>active=slot}>P{slot+1}</button>
        {/each}
        <span class="gp-id">{pad0 ? pad0.id+' · '+(pad0.mapping || t('non-standar','non-standard')) : t('Menunggu controller…','Waiting for a controller…')}</span>
      </div>
      {#if !pad0}
        <div class="dev-empty">
          <p><b>{t('Sambungkan controller lewat USB atau Bluetooth, lalu tekan tombol apa saja.','Connect a controller over USB or Bluetooth, then press any button.')}</b></p>
        </div>
      {/if}
      {#if std}
        <svg class="pad" viewBox="-150 0 900 370" role="img" aria-label={t('Tampilan controller','Controller view')}>
          <g class="call"><line x1="-20" y1="22" x2="110" y2="18"/><text class="lbl" x="-140" y="20" style="text-anchor:start">{n[6]} · {t('pelatuk kiri','left trigger')}</text><text class="val" x="-140" y="48" style="text-anchor:start">{Math.round(val(6)*100)}%</text>
            <line x1="490" y1="18" x2="620" y2="22"/><text class="lbl" x="740" y="20" style="text-anchor:end">{n[7]} · {t('pelatuk kanan','right trigger')}</text><text class="val" x="740" y="48" style="text-anchor:end">{Math.round(val(7)*100)}%</text>
            <line x1="40" y1="160" x2="125" y2="160"/><text class="lbl" x="-140" y="140" style="text-anchor:start">{t('Stik kiri','Left stick')}</text><text class="val" x="-140" y="174" style="text-anchor:start">{ax(0).toFixed(2)}, {ax(1).toFixed(2)}</text>
            <line x1="425" y1="245" x2="600" y2="262"/><text class="lbl" x="740" y="248" style="text-anchor:end">{t('Stik kanan','Right stick')}</text><text class="val" x="740" y="282" style="text-anchor:end">{ax(2).toFixed(2)}, {ax(3).toFixed(2)}</text></g>
          <rect class="trig" x="110" y="6" width="90" height="22" rx="6"/><rect class="trig-fill" x="110" y="6" width={90*val(6)} height="22" rx="6"/><text x="155" y="22">{n[6]} {val(6).toFixed(2)}</text>
          <rect class="trig" x="400" y="6" width="90" height="22" rx="6"/><rect class="trig-fill" x="400" y="6" width={90*val(7)} height="22" rx="6"/><text x="445" y="22">{n[7]} {val(7).toFixed(2)}</text>
          <rect class="b" class:on={on(4)} x="105" y="36" width="100" height="22" rx="11"/><text x="155" y="52">{n[4]}</text>
          <rect class="b" class:on={on(5)} x="395" y="36" width="100" height="22" rx="11"/><text x="445" y="52">{n[5]}</text>
          <path class="body" d="M150 66H450C520 66 560 106 575 176L595 296C602 341 565 361 535 336L470 276H130L65 336C35 361-2 341 5 296L25 176C40 106 80 66 150 66Z"/>
          <circle class="well" cx="150" cy="160" r="40"/>
          <circle class="b" class:on={on(10)} class:dz={dz(ax(0),ax(1))} cx={150+ax(0)*30} cy={160+ax(1)*30} r="22"/><text x={150+ax(0)*30} y={164+ax(1)*30}>{n[10]}</text>
          <circle class="well" cx="385" cy="245" r="40"/>
          <circle class="b" class:on={on(11)} class:dz={dz(ax(2),ax(3))} cx={385+ax(2)*30} cy={245+ax(3)*30} r="22"/><text x={385+ax(2)*30} y={249+ax(3)*30}>{n[11]}</text>
          <rect class="b" class:on={on(12)} x="203" y="203" width="26" height="26" rx="4"/><rect class="b" class:on={on(13)} x="203" y="255" width="26" height="26" rx="4"/>
          <rect class="b" class:on={on(14)} x="177" y="229" width="26" height="26" rx="4"/><rect class="b" class:on={on(15)} x="229" y="229" width="26" height="26" rx="4"/>
          <circle class="b" class:on={on(3)} cx="450" cy="122" r="17"/><text x="450" y="127">{n[3]}</text>
          <circle class="b" class:on={on(1)} cx="487" cy="160" r="17"/><text x="487" y="165">{n[1]}</text>
          <circle class="b" class:on={on(0)} cx="450" cy="198" r="17"/><text x="450" y="203">{n[0]}</text>
          <circle class="b" class:on={on(2)} cx="413" cy="160" r="17"/><text x="413" y="165">{n[2]}</text>
          <rect class="b" class:on={on(8)} x="238" y="148" width="34" height="18" rx="9"/><text class="small" x="255" y="182">{n[8]}</text>
          <rect class="b" class:on={on(9)} x="328" y="148" width="34" height="18" rx="9"/><text class="small" x="345" y="182">{n[9]}</text>
          <circle class="b" class:on={on(16)} cx="300" cy="112" r="16"/><text class="small" x="300" y="140">{n[16]}</text>
          {#if !pad0 || pad0.buttons.length>17}<rect class="b" class:on={on(17)} x="275" y="200" width="50" height="28" rx="8"/><text class="small" x="300" y="245">{n[17]}</text>{/if}
        </svg>
      {:else}
        <p class="dev-note">{t('Controller ini tidak memakai pemetaan standar; tombol dan axis ditampilkan mentah di bawah.','This controller does not use the standard mapping; buttons and axes are shown raw below.')}</p>
      {/if}
      <div class="gp-btns"><span>{t('Tombol · tiap tombol dihitung sekali','Buttons · each counts once')}</span><b>{done} / {total}</b></div>
      <div class="gp-strip">{#each Array.from({length:total},(_,i)=>i) as i}<span class:done={testedBtn[i]} class:now={on(i)}><i></i>{std ? n[i] ?? 'B'+i : 'B'+i}</span>{/each}</div>
    </section>

    <div class="gp-side">
    <section class="gp-card gp-sticks">
      <header><span class="gp-ico"><Activity /></span><h2>{t('Stik','Sticks')}</h2>
        <span class="gp-badge" class:ok={!!pad0 && !(drift.result && (drift.result[0].max>deadzone || drift.result[1].max>deadzone))} class:bad={!!drift.result && (drift.result[0].max>deadzone || drift.result[1].max>deadzone)}>{drift.result ? (drift.result[0].max>deadzone || drift.result[1].max>deadzone ? t('Ada drift','Drift found') : t('Kembali ke tengah','Centers normally')) : t('Belum diukur','Not measured')}</span></header>
      <div class="sticks">
        {#each [0,1] as s}
          {@const x=ax(s*2)}
          {@const y=ax(s*2+1)}
          {@const err=circError(s)}
          <figure class="stick">
            <div class="gp-head"><span>{s ? t('Kanan','Right') : t('Kiri','Left')}</span><code>{x.toFixed(2)}, {y.toFixed(2)}</code></div>
            <svg viewBox="0 0 200 200" role="img" aria-label={t(`Stik ${s?'kanan':'kiri'}`,`${s?'Right':'Left'} stick`)}>
              <circle class="ring" cx="100" cy="100" r="88"/>
              {#each [0.25,0.5,0.75] as r}<circle class="grid" cx="100" cy="100" r={88*r}/>{/each}
              <circle class="dzone" cx="100" cy="100" r={88*deadzone}/>
              <line class="axis" x1="12" y1="100" x2="188" y2="100"/><line class="axis" x1="100" y1="12" x2="100" y2="188"/>
              {#if circPath(s,88,100,100)}<path class="circ" d={circPath(s,88,100,100)}/>{/if}
              {#if trail[s].length>1}<polyline class="trail" points={trail[s].map(q=>(100+q[0]*88).toFixed(1)+','+(100+q[1]*88).toFixed(1)).join(' ')}/>{/if}
              <line class="vec" x1="100" y1="100" x2={100+x*88} y2={100+y*88}/>
              <circle class="dot" class:dz={dz(x,y)} class:press={on(s?11:10)} cx={100+x*88} cy={100+y*88} r={on(s?11:10)?12:9}/>
            </svg>
            <figcaption>
              <span>X {x.toFixed(4)} · Y {y.toFixed(4)}</span>
              <span>{t('Jarak','Magnitude')} {Math.hypot(x,y).toFixed(3)} · {Math.round((Math.atan2(y,x)*180/Math.PI+360)%360)}°</span>
              <span>{t('Error circularity','Circularity error')}: {err===null ? t('putar stik penuh','rotate the stick fully') : err.toFixed(1)+'%'}</span>
              <span class="risk" class:warn={(rest[s] ?? 0)>=0.1}>{t('Potensi drift','Drift potential')}: {rest[s]===null ? t('lepas stik 1 detik','release the stick for 1 s') : `${risk(rest[s]!)}% · ${level(rest[s]!)}`}</span>
              <meter min="0" max="100" low="20" high="60" optimum="0" value={rest[s]===null ? 0 : risk(rest[s]!)} aria-label={t('Potensi drift','Drift potential')}></meter>
              {#if drift.result}{@const d=drift.result[s]}<span class:warn={d.max>deadzone}>{t('Drift','Drift')}: {t('rata2','avg')} {d.mean.toFixed(3)} · {t('maks','max')} {d.max.toFixed(3)} {d.max>deadzone ? t('— melewati deadzone','— beyond the deadzone') : '✓'}</span>{/if}
            </figcaption>
          </figure>
        {/each}
      </div>
    </section>

    <section class="gp-card gp-trig">
      <header><span class="gp-ico"><Gamepad2 /></span><h2>{t('Pelatuk','Triggers')}</h2><span class="gp-badge" class:ok={peak[0]>.95 && peak[1]>.95}>{peak[0]>.95 && peak[1]>.95 ? t('Gerak penuh','Full travel') : t('Tekan sampai habis','Press fully')}</span></header>
      <div class="trigs">
        {#each [6,7] as i}
          <div class="tbar"><span>{n[i]}</span><b>{Math.round(val(i)*100)}<small>%</small></b>
            <meter min="0" max="1" value={val(i)} aria-label={n[i]}></meter>
            <em>{t('Puncak','Peak')} {Math.round(peak[i-6]*100)}%</em></div>
        {/each}
      </div>
    </section>

    <section class="gp-card gp-raw">
      <header><span class="gp-ico"><Gamepad2 /></span><h2>{t('Data mentah','Raw data')}</h2><span class="gp-badge">{pad0 ? pad0.buttons.length : 17} {t('tombol','buttons')} · {pad0 ? pad0.axes.length : 4} axis</span></header>
      <div class="raw-grid">
        {#each (pad0 ? pad0.buttons : Array.from({length:17},()=>({pressed:false,value:0}))) as b,i}<span class="rb" class:on={b.pressed} style:--v={b.value}>B{i}<small>{b.value.toFixed(2)}</small></span>{/each}
      </div>
      <div class="raw-axes">
        {#each (pad0 ? pad0.axes : [0,0,0,0]) as a,i}<label>Axis {i} <meter min="-1" max="1" value={a}></meter> <code>{a.toFixed(4)}</code></label>{/each}
      </div>
    </section>

    <section class="gp-card gp-rumble">
      <header><span class="gp-ico"><Vibrate /></span><h2>{t('Getar','Rumble')}</h2><span class="gp-badge" class:ok={!!pad0?.vibration}>{pad0?.vibration ? t('Didukung','Supported') : t('Tidak tersedia','Not available')}</span></header>
      <div class="gp-fx">
        {#each [['heavy',['Berat','Heavy']],['light',['Ringan','Light']],['burst',['Letupan','Burst']],['pulse',['Denyut','Pulse']]] as [k,l]}
          <button class="secondary" disabled={!pad0?.vibration} onclick={()=>rumbleFx(k as 'heavy')}>{t(l[0],l[1])}</button>
        {/each}
      </div>
      <p class="dev-note">{t('Sisi yang menyala harus bergetar. Kalau tidak, motornya mungkin rusak.','The highlighted side should vibrate. If it does not, the motor may be faulty.')}</p>
    </section>
  </div>
  </div>
  <aside class="inspector" aria-label={t('Pengaturan','Settings')}>
    {#if pad0}
      <section><h2>{t('Perangkat','Device')}</h2>
        <dl class="dev-dl"><dt>ID</dt><dd>{pad0.id}</dd><dt>{t('Pemetaan','Mapping')}</dt><dd>{pad0.mapping || t('non-standar','non-standard')}</dd><dt>{t('Tombol','Buttons')}</dt><dd>{pad0.buttons.length}</dd><dt>Axis</dt><dd>{pad0.axes.length}</dd><dt>{t('Laju update','Update rate')}</dt><dd>{hz} Hz</dd><dt>{t('Getar','Rumble')}</dt><dd>{pad0.vibration ? t('Didukung','Supported') : t('Tidak tersedia','Not available')}</dd></dl>
        <p class="dev-note">{t('Laju update hanya naik saat input berubah; gerakkan stik terus untuk mengukurnya.','The update rate only rises while input changes; keep moving a stick to measure it.')}</p>
      </section>
    {/if}
    <section><h2>{t('Tampilan','Display')}</h2>
      <Seg legend={t('Label tombol','Button labels')} options={[['xbox','Xbox'],['ps','PlayStation'],['nintendo','Nintendo']]} bind:value={labels}/>
      <label>{t('Deadzone','Deadzone')} · {deadzone.toFixed(2)}<input type="range" min="0" max="0.4" step="0.01" bind:value={deadzone}/></label>
    </section>
    {#if pad0?.vibration}
      <section><h2>{t('Uji getar','Rumble test')}</h2>
        <label>{t('Motor kuat','Strong motor')} · {rumble.strong}<input type="range" min="0" max="1" step="0.1" bind:value={rumble.strong}/></label>
        <label>{t('Motor lemah','Weak motor')} · {rumble.weak}<input type="range" min="0" max="1" step="0.1" bind:value={rumble.weak}/></label>
        <label>{t('Durasi (ms)','Duration (ms)')} · {rumble.ms}<input type="range" min="100" max="3000" step="100" bind:value={rumble.ms}/></label>
        <div class="row"><button class="secondary" onclick={()=>vibrate('strong')}>{t('Kuat','Strong')}</button><button class="secondary" onclick={()=>vibrate('weak')}>{t('Lemah','Weak')}</button></div>
      </section>
    {/if}
    <section><h2>{t('Cara membaca','How to read it')}</h2>
      <p>{t('Drift: ukur saat stik dilepas. Nilai di atas deadzone berarti stik bergerak sendiri. Circularity: putar stik pelan sepanjang tepi; error di bawah ~10% normal.','Drift: measure with the sticks released. Values above the deadzone mean the stick moves on its own. Circularity: roll the stick slowly around its edge; under ~10% error is normal.')}</p>
    </section>
  </aside>
  <p class="statusline" aria-live="polite">{pad0 ? `${pads.length} ${t('controller terhubung','controller(s) connected')} · ${hz} Hz` : t('Menunggu controller…','Waiting for a controller…')}</p>
{:else}
  <div class="tool-actions">
    <button class="secondary" onclick={resetMouse}><RotateCcw />{t('Ulang','Reset')}</button>
  </div>
  <div class="stage devices">
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="mouse-area" onmousedown={mousedown} onmouseup={mouseup} onauxclick={e=>e.preventDefault()} oncontextmenu={e=>e.preventDefault()} ondblclick={()=>dbl++} onwheel={wheeled} onpointermove={moved}>
      <p>{t('Klik, klik ganda, scroll dan gerakkan mouse di area ini','Click, double-click, scroll and move the mouse in this area')}</p>
      <small>{pos.x}, {pos.y}</small>
    </div>
    <div class="mouse-btns">
      {#each mouseNames as nm,i}
        <div class:on={mdown[i]} class:warn={mchatter[i]}><b>{mcount[i]}</b><span>{t(nm[0],nm[1])}</span>{#if mchatter[i]}<small>chatter {mchatter[i]}</small>{/if}</div>
      {/each}
    </div>
    <div class="dev-stats">
      <div><b>{dbl}</b><span>{t('Klik ganda','Double-clicks')}</span></div>
      <div><b>↑{wheel.up} ↓{wheel.down}</b><span>Scroll ({t('delta','delta')} {wheel.delta})</span></div>
      <div><b>{mhz} Hz</b><span>{t('Polling sekarang','Polling now')}</span></div>
      <div><b>{mhzMax} Hz</b><span>{t('Polling tertinggi','Peak polling')}</span></div>
    </div>
  </div>
  <aside class="inspector" aria-label={t('Tentang','About')}>
    <section><h2>{t('Cara membaca','How to read it')}</h2>
      <p>{t('Chatter: klik terdeteksi lagi kurang dari 40 ms setelah dilepas, gejala switch mouse aus (double-click sendiri). Polling: gerakkan mouse cepat berputar; mouse gaming biasanya 500–1000 Hz, dibatasi oleh browser dan layar.','Chatter: a click registering again within 40 ms of release, a sign of a worn switch (accidental double-clicks). Polling: move the mouse fast in circles; gaming mice usually report 500–1000 Hz, limited by the browser and display.')}</p>
    </section>
  </aside>
  <p class="statusline" aria-live="polite">{t(`${mcount.reduce((a,b)=>a+b,0)} klik · ${mhzMax} Hz maks.`,`${mcount.reduce((a,b)=>a+b,0)} clicks · ${mhzMax} Hz peak`)}</p>
{/if}

<style>
  .devices {display:flex;flex-direction:column;gap:14px}
  .kb-wrap {position:relative;container-type:inline-size}
  .kb {--u:calc(100cqi / var(--w));position:relative;width:100%;height:calc(var(--h) * var(--u) + 4px);border-radius:14px;outline-offset:6px;touch-action:manipulation}
  .kb:focus-visible {outline:2px solid var(--blue)}
  .kb-wrap.idle .kb {opacity:.55}
  .kb-resume {position:absolute;inset:0;margin:auto;width:max-content;height:max-content;z-index:2;box-shadow:0 6px 24px #0003}
  .key {position:absolute;display:grid;place-items:center;border:1px solid var(--line);border-radius:7px;background:var(--soft);font-size:clamp(7px,1.35cqi,13px);padding:0 2px;font-weight:600;color:var(--muted);box-shadow:0 2px 0 var(--line);white-space:nowrap;overflow:hidden;user-select:none}
  .key.tested {background:color-mix(in srgb,#16a34a 18%,var(--soft));color:var(--text);border-color:color-mix(in srgb,#16a34a 45%,var(--line))}
  .key.down {background:var(--blue);color:#fff;border-color:var(--blue);box-shadow:none;transform:translateY(2px)}
  .key.bad {box-shadow:inset 0 0 0 2px #dc2626}
  .key.mini {position:static;display:inline-block;width:14px;height:14px;vertical-align:-2px;margin:0 4px 0 10px}
  .dev-legend .key.mini:first-child {margin-left:0}
  .dev-legend {line-height:2}
  .log {overflow:auto;max-height:240px;border:1px solid var(--line);border-radius:14px}
  .log table {border-collapse:collapse;width:100%;font-size:14px}
  .log th,.log td {padding:6px 12px;border-bottom:1px solid var(--line);text-align:left;white-space:nowrap}
  .log th {position:sticky;top:0;background:var(--soft)}
  .dev-stats {display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}
  .dev-stats div,.mouse-btns div {display:flex;flex-direction:column;gap:2px;padding:12px 14px;border:1px solid var(--line);border-radius:14px;background:var(--soft)}
  .dev-stats b,.mouse-btns b {font-size:22px;font-variant-numeric:tabular-nums}
  .dev-stats span,.mouse-btns span {color:var(--muted);font-size:13px}
  .warn {border-color:#dc2626 !important;color:#dc2626}
  .dev-note {color:var(--muted);font-size:14px;margin:0}
  .dev-dl {display:grid;grid-template-columns:auto 1fr;gap:6px 12px;margin:0;font-size:14px}
  .dev-dl dt {color:var(--muted)}
  .dev-dl dd {margin:0;overflow-wrap:anywhere;font-weight:600}
  .inspector label {display:flex;flex-direction:column;gap:6px;margin-top:12px;font-size:14px;font-weight:600}
  .inspector .row {display:flex;gap:8px;margin-top:12px}
  .dev-empty {display:grid;place-items:center;text-align:center;gap:10px;padding:32px 16px;border:2px dashed var(--line);border-radius:16px}
  /* app.css sets every svg to a 21px icon; these are drawings, so size them explicitly. */
  .pad {width:100%;max-width:640px;height:auto;align-self:center}
  .pad .body {fill:var(--soft);stroke:var(--line);stroke-width:3}
  .pad .b {fill:var(--bg);stroke:var(--muted);stroke-width:2;transition:fill .06s}
  .pad .b.on {fill:var(--blue);stroke:var(--blue)}
  .pad .well {fill:var(--line)}
  .pad .trig {fill:var(--bg);stroke:var(--muted);stroke-width:2}
  .pad .trig-fill {fill:var(--blue)}
  .pad text {font:700 13px system-ui,sans-serif;fill:var(--text);text-anchor:middle;pointer-events:none}
  .pad text.small {font-size:11px;fill:var(--muted)}
  .sticks {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:12px}
  .trigs {display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}
  .stick {display:flex;gap:12px;align-items:center;margin:0;padding:12px;border:1px solid var(--line);border-radius:14px;background:var(--soft)}
  .stick svg {width:200px;height:200px;flex:none;max-width:100%}
  .stick .grid {fill:none;stroke:var(--line);stroke-width:1;stroke-dasharray:3 4}
  .stick .trail {fill:none;stroke:var(--blue);stroke-width:2.5;stroke-linecap:round;stroke-linejoin:round;opacity:.45}
  .stick .vec {stroke:var(--blue);stroke-width:2;opacity:.6}
  .stick .dot.press {fill:#dc2626}
  .stick .ring {fill:var(--bg);stroke:var(--muted);stroke-width:1.5}
  .stick .dzone {fill:color-mix(in srgb,var(--muted) 18%,transparent)}
  .stick .axis {stroke:var(--line);stroke-width:1}
  .stick .circ {fill:color-mix(in srgb,var(--blue) 15%,transparent);stroke:var(--blue);stroke-width:1.5}
  .stick .dot {fill:var(--blue)}
  .stick .dot.dz,.pad .b.dz:not(.on) {fill:var(--muted)}
  .stick figcaption {display:flex;flex-direction:column;gap:4px;font-size:13px;font-variant-numeric:tabular-nums;min-width:0}
  .raw-grid {display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}
  .rb {display:flex;flex-direction:column;align-items:center;min-width:48px;padding:6px;border:1px solid var(--line);border-radius:8px;font-size:12px;font-weight:700;background:color-mix(in srgb,var(--blue) calc(var(--v) * 100%),var(--soft))}
  .rb.on {color:#fff}
  .raw-axes {display:grid;gap:6px}
  .raw-axes label {display:flex;align-items:center;gap:10px;font-size:13px}
  .raw-axes meter {flex:1}
  .mouse-area {display:grid;place-items:center;align-content:center;gap:6px;min-height:240px;border:2px dashed var(--line);border-radius:16px;background:var(--soft);user-select:none;cursor:crosshair;text-align:center;padding:16px}
  .mouse-area small {color:var(--muted);font-variant-numeric:tabular-nums}
  .mouse-btns {display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px}
  .mouse-btns div.on {background:var(--blue);border-color:var(--blue)}
  .mouse-btns div.on b,.mouse-btns div.on span {color:#fff}
  .mouse-btns small {color:#dc2626;font-size:12px}
  .stage.gp {display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:14px;align-items:start}
  .gp-card {flex:none;border:1px solid var(--line);border-radius:18px;background:var(--bg);overflow:hidden;min-width:0}
  .gp-card>header {display:flex;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid var(--line)}
  .gp-card h2 {margin:0;font-size:18px;letter-spacing:0;flex:1}
  .gp-ico {display:grid;place-items:center;width:34px;height:34px;border-radius:10px;background:color-mix(in srgb,#16a34a 16%,var(--soft));color:#16a34a}
  .gp-ico :global(svg) {width:18px;height:18px}
  .gp-badge {font-size:12px;font-weight:700;padding:4px 10px;border-radius:999px;background:var(--soft);color:var(--muted);border:1px solid var(--line);white-space:nowrap}
  .gp-badge.ok {background:color-mix(in srgb,#16a34a 16%,var(--soft));color:#15803d;border-color:color-mix(in srgb,#16a34a 40%,var(--line))}
  .gp-badge.bad {background:color-mix(in srgb,#dc2626 14%,var(--soft));color:#dc2626;border-color:color-mix(in srgb,#dc2626 40%,var(--line))}
  .gp-side {display:flex;flex-direction:column;gap:14px;min-width:0}
  .gp-slots {display:flex;align-items:center;flex-wrap:wrap;gap:6px;padding:10px 16px}
  .gp-slot {min-height:30px;padding:0 12px;border-radius:999px;font-size:13px}
  .gp-slot.on {background:var(--ink);color:var(--bg)}
  .gp-slot:disabled {opacity:.5}
  .gp-id {color:var(--muted);font-size:13px;overflow-wrap:anywhere;margin-left:6px}
  .gp-main .dev-empty {margin:0 16px;padding:10px 14px;border-width:1px;font-size:14px}
  .gp-main .dev-empty p {margin:0}
  .gp-main .pad {display:block;margin:6px auto;padding:0 8px;max-width:none}
  .pad .call line {stroke:var(--muted);stroke-width:1;stroke-dasharray:3 3}
  .pad text.lbl {font:500 17px system-ui,sans-serif;fill:var(--muted)}
  .pad text.val {font:800 24px system-ui,sans-serif;fill:var(--text)}
  .gp-btns {display:flex;justify-content:space-between;padding:6px 16px;font-size:13px;color:var(--muted)}
  .gp-strip {display:flex;flex-wrap:wrap;gap:6px 10px;padding:0 16px 16px}
  .gp-strip span {display:flex;flex-direction:column;align-items:center;gap:3px;font-size:11px;color:var(--muted);min-width:26px}
  .gp-strip i {display:block;width:26px;height:6px;border-radius:3px;background:var(--line)}
  .gp-strip .done i {background:#16a34a}
  .gp-strip .now i {background:var(--blue)}
  .gp-sticks {background:#0e1424;color:#e6eaf5;border-color:#1c2540}
  .gp-sticks>header {border-color:#1c2540}
  .gp-sticks .gp-ico {background:#1b2a4a;color:#7fb0ff}
  .gp-sticks .gp-badge {background:#1b2540;color:#aab4d0;border-color:#2a3558}
  .gp-sticks .gp-badge.ok {background:#12301f;color:#5be08f;border-color:#1f5a38}
  .gp-sticks .gp-badge.bad {background:#3a1517;color:#ff8a8a;border-color:#6a2326}
  .gp-sticks .sticks {grid-template-columns:1fr 1fr;gap:0}
  .gp-sticks .stick {flex-direction:column;align-items:stretch;border:0;border-radius:0;background:transparent;padding:14px}
  .gp-sticks .stick+.stick {border-left:1px solid #1c2540}
  .gp-sticks .stick svg {width:100%;max-width:230px;height:auto;align-self:center}
  .gp-head {display:flex;justify-content:space-between;font-size:13px;color:#9aa6c4}
  .gp-head code {color:#e6eaf5}
  .gp-sticks .ring {fill:#0b1020;stroke:#3a4770}
  .gp-sticks .grid {stroke:#2a3558}
  .gp-sticks .axis {stroke:#2a3558}
  .gp-sticks .dzone {fill:#ffffff14}
  .gp-sticks .dot {fill:#7fb0ff}
  .gp-sticks .dot.dz {fill:#e6eaf5}
  .gp-sticks .trail {stroke:#7fb0ff}
  .gp-sticks .vec {stroke:#7fb0ff}
  .gp-sticks figcaption {color:#c5cde2}
  .stick meter {width:100%;height:8px}
  .gp-sticks .warn {color:#ff8a8a;border-color:transparent !important}
  .gp-trig .trigs {display:grid;grid-template-columns:1fr 1fr;gap:0;padding:0}
  .tbar {display:grid;grid-template-columns:auto 1fr;grid-template-rows:auto auto auto;gap:2px 10px;padding:14px 16px}
  .tbar+.tbar {border-left:1px solid var(--line)}
  .tbar span {color:var(--muted);font-size:13px;grid-column:1/3}
  .tbar b {font-size:34px;line-height:1;grid-column:1/3;font-variant-numeric:tabular-nums}
  .tbar b small {display:inline;font-size:14px;color:var(--muted)}
  .tbar meter {grid-column:1/3;width:100%;height:16px;margin-top:6px}
  .tbar em {grid-column:1/3;font-style:normal;font-size:12px;color:var(--muted)}
  .gp-raw .raw-grid,.gp-raw .raw-axes {padding:0 16px}
  .gp-raw .raw-grid {margin:14px 0 10px}
  .gp-raw .raw-axes {padding-bottom:16px}
  .gp-fx {display:grid;grid-template-columns:repeat(4,1fr);gap:8px;padding:16px 16px 6px}
  .gp-rumble .dev-note {padding:6px 16px 16px}
  @media (max-width:1100px){ .gp {grid-template-columns:1fr} .gp-main {grid-row:auto} }
  @media (max-width:520px){ .gp-sticks .sticks {grid-template-columns:1fr} .gp-sticks .stick+.stick {border-left:0;border-top:1px solid #1c2540} .gp-fx {grid-template-columns:1fr 1fr} .gp-sticks .stick {flex-direction:column} }
  @media (max-width:640px){ .mouse-btns {grid-template-columns:repeat(3,minmax(0,1fr))} .stick {flex-direction:column} }
  @media (prefers-reduced-motion:reduce){ .key.down {transform:none} .pad .b {transition:none} }
</style>

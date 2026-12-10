<script lang="ts">
  import { onMount } from 'svelte';
  import Seg from './Seg.svelte';
  import { Play, Pause, RotateCcw, Flag, SkipForward, Volume2, VolumeX } from '@lucide/svelte';
  // Stopwatch, timer, pomodoro and countdown. All times come from Date.now(), so a throttled
  // background tab never drifts: the display just catches up when the tab is visible again.
  let {slug,t}: {slug:string;t:(id:string,en:string)=>string}=$props();

  let now=$state(Date.now());
  onMount(()=>{ const id=setInterval(()=>now=Date.now(),50); return ()=>clearInterval(id) });
  const pad=(n:number,d=2)=>String(Math.floor(n)).padStart(d,'0');
  // Countdowns round up so 00:00 appears exactly when time runs out.
  const hms=(ms:number,cs=false,up=false)=>{ const s=up ? Math.ceil(Math.max(0,ms)/1000) : Math.max(0,ms)/1000, h=Math.floor(s/3600), m=Math.floor(s%3600/60); return `${h?pad(h)+':':''}${pad(m)}:${pad(s%60)}${cs?'.'+pad(Math.floor(s*100%100)):''}` };

  // ---------- Alarm ----------
  let sound=$state(true);
  let ringing=$state(false);
  let ctx: AudioContext|undefined;
  function beep(times=3){
    ringing=true;
    setTimeout(()=>ringing=false,times*450+300);
    if(!sound) return;
    try {
      ctx ??= new AudioContext(); void ctx.resume();
      for(let i=0;i<times;i++){
        const o=ctx.createOscillator(), g=ctx.createGain(), at=ctx.currentTime+i*.45;
        o.type='sine'; o.frequency.value=i%2?880:1175;
        g.gain.setValueAtTime(0,at); g.gain.linearRampToValueAtTime(.35,at+.02); g.gain.exponentialRampToValueAtTime(.001,at+.38);
        o.connect(g).connect(ctx.destination); o.start(at); o.stop(at+.4);
      }
    } catch { /* audio unavailable: the visual cue still shows */ }
  }

  // ---------- Stopwatch ----------
  let swStart=$state<number|null>(null);
  let swAcc=$state(0);
  let laps=$state<{n:number;split:number;total:number}[]>([]);
  const swElapsed=$derived(swAcc+(swStart!==null ? now-swStart : 0));
  function swToggle(){ now=Date.now(); if(swStart===null) swStart=now; else { swAcc+=Date.now()-swStart; swStart=null } }
  function swLap(){ const total=swElapsed, prev=laps[0]?.total ?? 0; laps=[{n:laps.length+1,split:total-prev,total},...laps] }
  function swReset(){ swStart=null; swAcc=0; laps=[] }
  const lapStats=$derived(laps.length>1 ? {best:Math.min(...laps.map(l=>l.split)),worst:Math.max(...laps.map(l=>l.split))} : null);

  // ---------- Timer (shared with Pomodoro) ----------
  let h=$state(0), m=$state(5), s=$state(0);
  let end=$state<number|null>(null);      // wall-clock end while running
  let held=$state(0);                      // remaining ms while paused
  let total=$state(5*60000);               // length of the current run, for the ring
  const left=$derived(end!==null ? Math.max(0,end-now) : held);
  const inputMs=$derived(((+h||0)*3600+(+m||0)*60+(+s||0))*1000);
  const idle=$derived(end===null && held===0);
  const frac=$derived(total ? Math.min(1,left/total) : 0);
  // Refresh `now` too, or the display would use a reading up to 50 ms old and flash one second too much.
  function timerStart(ms=inputMs){ if(ms<=0) return; now=Date.now(); total=ms; held=0; end=now+ms }
  function timerPause(){ if(end!==null){ held=Math.max(0,end-Date.now()); end=null } }
  function timerResume(){ if(held>0){ now=Date.now(); end=now+held; held=0 } }
  function timerReset(){ end=null; held=0 }
  $effect(()=>{ if(end!==null && now>=end) finished() });

  // ---------- Pomodoro ----------
  type Phase='focus'|'short'|'long';
  let phase=$state<Phase>('focus');
  let cfg=$state({focus:25,short:5,long:15,cycles:4,auto:true});
  let done=$state(0);
  const phaseMs=(p:Phase)=>cfg[p]*60000;
  const phaseName=$derived({focus:t('Fokus','Focus'),short:t('Istirahat singkat','Short break'),long:t('Istirahat panjang','Long break')}[phase]);
  function nextPhase(){
    if(phase==='focus'){ done++; phase=done%cfg.cycles===0 ? 'long' : 'short' } else phase='focus';
  }
  function skip(){ timerReset(); nextPhase(); held=phaseMs(phase); total=phaseMs(phase) }
  function pomoToggle(){ if(end!==null) timerPause(); else if(held>0) timerResume(); else timerStart(phaseMs(phase)) }
  function pomoReset(){ timerReset(); phase='focus'; done=0 }

  // ---------- Countdown to a date ----------
  let target=$state('');
  let eventName=$state('');
  let notified=$state(false);
  const targetMs=$derived(target ? new Date(target).getTime() : NaN);
  const toGo=$derived(Number.isFinite(targetMs) ? targetMs-now : NaN);
  const parts=$derived.by(()=>{ if(!(toGo>0)) return null; const s=toGo/1000; return {d:Math.floor(s/86400),h:Math.floor(s%86400/3600),m:Math.floor(s%3600/60),s:Math.floor(s%60)} });
  const local=(d:Date)=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  function setIn(ms:number){ target=local(new Date(Date.now()+ms)); notified=false }
  function tomorrow(){ const d=new Date(); d.setDate(d.getDate()+1); d.setHours(0,0,0,0); target=local(d); notified=false }
  function newYear(){ target=local(new Date(new Date().getFullYear()+1,0,1)); notified=false }
  $effect(()=>{ if(slug==='countdown-timer' && Number.isFinite(toGo) && toGo<=0 && !notified){ notified=true; beep() } });

  function finished(){
    beep();
    end=null; held=0;
    if(slug==='pomodoro-timer'){ nextPhase(); if(cfg.auto) timerStart(phaseMs(phase)); else { held=phaseMs(phase); total=phaseMs(phase) } }
  }
  const ringR=96, ringC=2*Math.PI*ringR;
  const showMs=$derived(slug==='pomodoro-timer' ? (idle ? phaseMs(phase) : left) : (idle ? inputMs : left));
  const running=$derived(end!==null);
</script>

{#snippet ring(value:string,progress:number,caption?:string)}
  <div class="ring" class:ringing>
    <!-- app.css makes every svg a 21px icon, so this one is sized explicitly. -->
    <svg viewBox="0 0 220 220" role="img" aria-label={caption ?? value}>
      <circle class="track" cx="110" cy="110" r={ringR}/>
      <circle class="prog" class:run={running} cx="110" cy="110" r={ringR} stroke-dasharray={ringC} stroke-dashoffset={ringC*(1-progress)} transform="rotate(-90 110 110)"/>
    </svg>
    <div class="ring-text"><b>{value}</b>{#if caption}<span>{caption}</span>{/if}</div>
  </div>
{/snippet}

{#snippet soundToggle()}
  <button class="secondary" aria-pressed={sound} onclick={()=>{ sound=!sound; if(sound) beep(1) }}>{#if sound}<Volume2 />{:else}<VolumeX />{/if}{sound ? t('Suara aktif','Sound on') : t('Suara mati','Sound off')}</button>
{/snippet}

{#if slug==='stopwatch'}
  <div class="tool-actions">
    <button class="primary" onclick={swToggle}>{#if swStart!==null}<Pause />{t('Jeda','Pause')}{:else}<Play />{swAcc ? t('Lanjut','Resume') : t('Mulai','Start')}{/if}</button>
    <button class="secondary" disabled={swStart===null} onclick={swLap}><Flag />{t('Lap','Lap')}</button>
    <button class="secondary" disabled={!swAcc && swStart===null} onclick={swReset}><RotateCcw />{t('Ulang','Reset')}</button>
  </div>
  <div class="stage clocks">
    <p class="digits" aria-live="off">{hms(swElapsed,true)}</p>
    {#if laps.length}
      <div class="log"><table><thead><tr><th>#</th><th>{t('Lap','Lap')}</th><th>{t('Total','Total')}</th></tr></thead>
        <tbody>{#each laps as l (l.n)}<tr class:best={lapStats && l.split===lapStats.best} class:worst={lapStats && l.split===lapStats.worst}><td>{l.n}</td><td>{hms(l.split,true)}</td><td>{hms(l.total,true)}</td></tr>{/each}</tbody></table></div>
    {/if}
  </div>
  <aside class="inspector" aria-label={t('Tentang','About')}>
    <section><h2>{t('Tentang','About')}</h2><p>{t('Waktu dihitung dari jam sistem, jadi tetap akurat walau tab di latar belakang. Lap tercepat berwarna hijau, terlambat merah.','Time comes from the system clock, so it stays accurate in a background tab. The fastest lap is green, the slowest red.')}</p></section>
  </aside>
  <p class="statusline" aria-live="polite">{swStart!==null ? t('Berjalan','Running') : swAcc ? t('Dijeda','Paused') : t('Siap','Ready')}{laps.length ? ` · ${laps.length} lap` : ''}</p>

{:else if slug==='timer'}
  <div class="tool-actions">
    {#if running}<button class="primary" onclick={timerPause}><Pause />{t('Jeda','Pause')}</button>
    {:else if held>0}<button class="primary" onclick={timerResume}><Play />{t('Lanjut','Resume')}</button>
    {:else}<button class="primary" disabled={inputMs<=0} onclick={()=>timerStart()}><Play />{t('Mulai','Start')}</button>{/if}
    <button class="secondary" disabled={idle} onclick={timerReset}><RotateCcw />{t('Ulang','Reset')}</button>
    {@render soundToggle()}
  </div>
  <div class="stage clocks">
    {@render ring(hms(showMs,false,true),idle?1:frac,ringing?t('Waktu habis!','Time is up!'):undefined)}
    <div class="set" aria-label={t('Atur durasi','Set duration')}>
      <label>{t('Jam','Hours')}<input type="number" min="0" max="99" disabled={!idle} bind:value={h}/></label>
      <label>{t('Menit','Minutes')}<input type="number" min="0" max="999" disabled={!idle} bind:value={m}/></label>
      <label>{t('Detik','Seconds')}<input type="number" min="0" max="999" disabled={!idle} bind:value={s}/></label>
    </div>
  </div>
  <aside class="inspector" aria-label={t('Preset','Presets')}>
    <section><h2>{t('Preset cepat','Quick presets')}</h2>
      <div class="chips">{#each [1,3,5,10,15,25,30,45,60] as min}<button class="secondary" onclick={()=>{ h=Math.floor(min/60); m=min%60; s=0; timerStart(min*60000) }}>{min} {t('mnt','min')}</button>{/each}</div>
    </section>
  </aside>
  <p class="statusline" aria-live="polite">{ringing ? t('Waktu habis!','Time is up!') : running ? t('Berjalan','Running') : held>0 ? t('Dijeda','Paused') : t('Atur durasi lalu Mulai','Set a duration, then Start')}</p>

{:else if slug==='pomodoro-timer'}
  <div class="tool-actions">
    <button class="primary" onclick={pomoToggle}>{#if running}<Pause />{t('Jeda','Pause')}{:else}<Play />{held>0 ? t('Lanjut','Resume') : t('Mulai','Start')}{/if}</button>
    <button class="secondary" onclick={skip}><SkipForward />{t('Lewati','Skip')}</button>
    <button class="secondary" onclick={pomoReset}><RotateCcw />{t('Ulang','Reset')}</button>
    {@render soundToggle()}
  </div>
  <div class="stage clocks" data-phase={phase}>
    {@render ring(hms(showMs,false,true),idle?1:frac,ringing ? t('Sesi selesai!','Session complete!') : phaseName)}
    <div class="dots" aria-label={t('Siklus','Cycles')}>{#each Array(cfg.cycles) as _,i}<span class:on={i<done%cfg.cycles || (done>0 && done%cfg.cycles===0 && phase==='long')}></span>{/each}</div>
    <p class="note">{t(`${done} sesi fokus selesai`,`${done} focus sessions done`)}</p>
  </div>
  <aside class="inspector" aria-label={t('Pengaturan','Settings')}>
    <section><h2>{t('Durasi (menit)','Lengths (minutes)')}</h2>
      <label>{t('Fokus','Focus')} · {cfg.focus}<input type="range" min="5" max="90" step="5" disabled={running} bind:value={cfg.focus}/></label>
      <label>{t('Istirahat singkat','Short break')} · {cfg.short}<input type="range" min="1" max="30" disabled={running} bind:value={cfg.short}/></label>
      <label>{t('Istirahat panjang','Long break')} · {cfg.long}<input type="range" min="5" max="60" step="5" disabled={running} bind:value={cfg.long}/></label>
      <label>{t('Sesi sebelum istirahat panjang','Sessions before a long break')} · {cfg.cycles}<input type="range" min="2" max="8" disabled={running} bind:value={cfg.cycles}/></label>
      <label class="check"><input type="checkbox" bind:checked={cfg.auto}/>{t('Mulai fase berikutnya otomatis','Start the next phase automatically')}</label>
    </section>
  </aside>
  <p class="statusline" aria-live="polite">{phaseName} · {running ? t('Berjalan','Running') : held>0 ? t('Dijeda','Paused') : t('Siap','Ready')}</p>

{:else}
  <div class="tool-actions">
    <button class="secondary" disabled={!target} onclick={()=>{ target=''; notified=false }}><RotateCcw />{t('Hapus','Clear')}</button>
    {@render soundToggle()}
  </div>
  <div class="stage clocks">
    <label class="when">{t('Hitung mundur ke','Count down to')}<input type="datetime-local" bind:value={target} oninput={()=>notified=false}/></label>
    <label class="when">{t('Nama acara (opsional)','Event name (optional)')}<input type="text" maxlength="60" bind:value={eventName}/></label>
    {#if parts}
      <div class="cd" role="timer" aria-label={eventName || t('Hitung mundur','Countdown')}>
        {#each [[parts.d,t('hari','days')],[parts.h,t('jam','hours')],[parts.m,t('menit','minutes')],[parts.s,t('detik','seconds')]] as [v,l]}<div><b>{pad(+v)}</b><span>{l}</span></div>{/each}
      </div>
      {#if eventName}<p class="note">{t('menuju','until')} <b>{eventName}</b></p>{/if}
    {:else if Number.isFinite(toGo)}
      <p class="digits done">{eventName || t('Waktunya tiba!','The time has come!')}</p>
    {:else}
      <p class="note">{t('Pilih tanggal dan jam, atau pakai tombol cepat di kanan.','Pick a date and time, or use a quick button on the right.')}</p>
    {/if}
  </div>
  <aside class="inspector" aria-label={t('Preset','Presets')}>
    <section><h2>{t('Tombol cepat','Quick set')}</h2>
      <div class="chips">
        <button class="secondary" onclick={()=>setIn(3600e3)}>+1 {t('jam','hour')}</button>
        <button class="secondary" onclick={()=>setIn(24*3600e3)}>+24 {t('jam','hours')}</button>
        <button class="secondary" onclick={()=>setIn(7*24*3600e3)}>+7 {t('hari','days')}</button>
        <button class="secondary" onclick={tomorrow}>{t('Besok 00:00','Tomorrow 00:00')}</button>
        <button class="secondary" onclick={newYear}>{t('Tahun baru','New Year')}</button>
      </div>
      <p class="note">{t('Memakai zona waktu perangkatmu.','Uses your device time zone.')}</p>
    </section>
  </aside>
  <p class="statusline" aria-live="polite">{parts ? `${parts.d}d ${pad(parts.h)}:${pad(parts.m)}:${pad(parts.s)}` : Number.isFinite(toGo) ? t('Selesai','Finished') : t('Pilih waktu tujuan','Pick a target time')}</p>
{/if}

<style>
  .clocks {display:flex;flex-direction:column;align-items:center;gap:20px;padding-top:12px}
  .digits {margin:0;font:700 clamp(40px,11vw,104px)/1 ui-monospace,Consolas,monospace;font-variant-numeric:tabular-nums;letter-spacing:-.02em;text-align:center}
  .digits.done {font-size:clamp(28px,6vw,56px);color:var(--blue);overflow-wrap:anywhere}
  .note {margin:0;color:var(--muted);text-align:center}
  .log {width:min(100%,520px);max-height:42vh;overflow:auto;border:1px solid var(--line);border-radius:14px}
  .log table {border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}
  .log th,.log td {padding:8px 14px;border-bottom:1px solid var(--line);text-align:left}
  .log th {position:sticky;top:0;background:var(--soft)}
  .log tr.best td {color:#16a34a;font-weight:700}
  .log tr.worst td {color:#dc2626;font-weight:700}
  .ring {position:relative;width:min(78vw,320px);aspect-ratio:1}
  .ring svg {width:100%;height:100%;stroke-width:12}
  .ring .track {fill:none;stroke:var(--line)}
  .ring .prog {fill:none;stroke:var(--blue);stroke-linecap:round}
  .ring .prog.run {transition:stroke-dashoffset .1s linear}
  [data-phase=short] .prog {stroke:#16a34a}
  [data-phase=long] .prog {stroke:#7c3aed}
  .ring.ringing {animation:shake .45s ease-in-out 3}
  .ring-text {position:absolute;inset:0;display:grid;place-content:center;text-align:center;gap:4px}
  .ring-text b {font:700 clamp(30px,9vw,52px)/1 ui-monospace,Consolas,monospace;font-variant-numeric:tabular-nums}
  .ring-text span {color:var(--muted);font-weight:600}
  .set {display:flex;gap:12px;flex-wrap:wrap;justify-content:center}
  .set label,.when {display:flex;flex-direction:column;gap:6px;font-weight:600;font-size:14px}
  .set input {width:92px;text-align:center;font-size:20px}
  .when {width:min(100%,360px)}
  .chips {display:flex;flex-wrap:wrap;gap:8px}
  .dots {display:flex;gap:8px}
  .dots span {width:14px;height:14px;border-radius:50%;border:2px solid var(--muted)}
  .dots span.on {background:var(--blue);border-color:var(--blue)}
  .cd {display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;width:min(100%,560px)}
  .cd div {display:flex;flex-direction:column;align-items:center;padding:16px 6px;border:1px solid var(--line);border-radius:16px;background:var(--soft)}
  .cd b {font:700 clamp(28px,8vw,56px)/1 ui-monospace,Consolas,monospace;font-variant-numeric:tabular-nums}
  .cd span {color:var(--muted);font-size:13px;margin-top:6px}
  .inspector label {display:flex;flex-direction:column;gap:6px;margin-top:12px;font-size:14px;font-weight:600}
  .inspector label.check {flex-direction:row;align-items:center}
  @keyframes shake {0%,100%{transform:none}25%{transform:rotate(-3deg)}75%{transform:rotate(3deg)}}
  @media (prefers-reduced-motion:reduce){ .ring.ringing {animation:none} .ring .prog.run {transition:none} }
</style>

<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import Output from './Output.svelte';
  import Copy from './Copy.svelte';
  import Seg from './Seg.svelte';
  import { ArrowLeftRight, RefreshCw, Download, Clock, X, Plus, ImagePlus } from '@lucide/svelte';
  let {slug,preset={},t}: {slug:string;preset?:Record<string,unknown>;t:(id:string,en:string)=>string}=$props();
  // Starting settings for tools that reuse this component (catalog presets); read once, since the page remounts per tool.
  const init=untrack(()=>preset) as Record<string,any>;
  const lang=$derived(t('id','en'));

  // QR
  let kind=$state<string>(init.kind ?? 'link');
  let f=$state({a:'',b:'',c:'',d:'',e:''});
  let security=$state('WPA');
  let level=$state<'L'|'M'|'Q'|'H'>('M');
  let dark=$state('#111111');
  let light=$state('#ffffff');
  let margin=$state(4);
  let pixels=$state(512);
  let dotStyle=$state<'square'|'dots'|'rounded'>('square');
  let eyeStyle=$state<'square'|'rounded'|'circle'>('square');
  let eyeColor=$state('#111111');
  let logo=$state.raw<HTMLImageElement>();
  let logoUrl=$state('');
  let logoSize=$state(22);
  let logoClear=$state(true);
  let logoFailed=$state(false);
  let logoPicker=$state<HTMLInputElement>();
  // The logo stays in memory as a data URL, so it can be embedded in the SVG as well.
  function addLogo(file:File|undefined){
    logoFailed=false;
    if(!file) return;
    const reader=new FileReader();
    reader.onload=async()=>{
      const img=new Image();
      img.src=reader.result as string;
      try {await img.decode()} catch {logoFailed=true;return}
      logoUrl=img.src;
      logo=img;
      // A covered center needs the strongest error correction to stay readable.
      level='H';
    };
    reader.onerror=()=>logoFailed=true;
    reader.readAsDataURL(file);
  }
  let qr=$state('');
  let svg=$state('');
  let info=$state('');
  let failed=$state(false);
  const escape=(s:string)=>s.replace(/([\\;,:"])/g,'\\$1');
  const vcard=(s:string)=>s.replace(/([\\,;])/g,'\\$1').replace(/\n/g,'\\n');
  const kinds=$derived([['link',t('Tautan','Link')],['text',t('Teks','Text')],['wifi','Wi-Fi'],['email','Email'],
    ['phone',t('Telepon','Phone')],['sms','SMS'],['contact',t('Kontak','Contact')],['location',t('Lokasi','Location')]]);
  const coords=$derived([Number(f.a),Number(f.b)]);
  const content=$derived(
    kind==='link' ? (f.a.trim() ? (/^[a-z][\w+.-]*:/i.test(f.a.trim()) ? f.a.trim() : 'https://'+f.a.trim()) : '') :
    kind==='wifi' ? (f.a ? 'WIFI:T:'+security+';S:'+escape(f.a)+';'+(security==='nopass'?'':'P:'+escape(f.b)+';')+';' : '') :
    kind==='email' ? (f.a ? 'mailto:'+f.a+'?subject='+encodeURIComponent(f.b)+'&body='+encodeURIComponent(f.c) : '') :
    kind==='phone' ? (f.a ? 'tel:'+f.a.replace(/[^\d+]/g,'') : '') :
    kind==='sms' ? (f.a ? 'SMSTO:'+f.a.replace(/[^\d+]/g,'')+':'+f.b : '') :
    kind==='contact' ? (f.a ? ['BEGIN:VCARD','VERSION:3.0','N:;'+vcard(f.a)+';;;','FN:'+vcard(f.a),f.b&&'TEL:'+vcard(f.b),f.c&&'EMAIL:'+vcard(f.c),
      f.d&&'ORG:'+vcard(f.d),f.e&&'URL:'+vcard(f.e),'END:VCARD'].filter(Boolean).join('\n') : '') :
    kind==='location' ? (f.a && f.b && Math.abs(coords[0])<=90 && Math.abs(coords[1])<=180 ? 'geo:'+coords[0]+','+coords[1] : '') : f.a);
  // Draws modules ourselves so SVG and PNG share one geometry: one path for dots, one even-odd path for the corner eyes.
  const rr=(x:number,y:number,w:number,h:number,r:number)=>`M${x+r} ${y}h${w-2*r}a${r} ${r} 0 0 1 ${r} ${r}v${h-2*r}a${r} ${r} 0 0 1 ${-r} ${r}h${2*r-w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2*r-h}a${r} ${r} 0 0 1 ${r} ${-r}z`;
  const ring=(cx:number,cy:number,r:number)=>`M${cx-r} ${cy}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0z`;
  function eye(x:number,y:number,style:string){
    if(style==='circle') return ring(x+3.5,y+3.5,3.5)+ring(x+3.5,y+3.5,2.5)+ring(x+3.5,y+3.5,1.5);
    const [a,b,c]=style==='rounded'?[2,1.4,.9]:[0,0,0];
    return rr(x,y,7,7,a)+rr(x+1,y+1,5,5,b)+rr(x+2,y+2,3,3,c);
  }
  $effect(()=>{
    const value=content, ec=level, q=Math.max(0,Math.floor(margin)||0), size=pixels, fg=dark, bg=light, dots=dotStyle, eyes=eyeStyle, eyeFg=eyeColor;
    const image=logo, imageUrl=logoUrl, share=Math.min(30,Math.max(10,logoSize))/100, clear=logoClear;
    qr=svg=info='';
    failed=false;
    if(!value) return;
    let cancelled=false;
    import('qrcode').then(({default:code})=>{
      if(cancelled) return;
      const made=code.create(value,{errorCorrectionLevel:ec});
      const n=made.modules.size, total=n+2*q;
      const finder=(r:number,c:number)=>(r<7&&c<7)||(r<7&&c>=n-7)||(r>=n-7&&c<7);
      const side=image?n*share:0, from=(total-side)/2, to=from+side;
      const covered=(x:number,y:number)=>image && clear && x+1>from-.5 && x<to+.5 && y+1>from-.5 && y<to+.5;
      let d='';
      for(let r=0;r<n;r++) for(let c=0;c<n;c++){
        const x=c+q, y=r+q;
        if(!made.modules.get(r,c) || finder(r,c) || covered(x,y)) continue;
        d+=dots==='dots' ? `M${x+.5} ${y+.08}a.42 .42 0 1 1 0 .84a.42 .42 0 1 1 0-.84z` : dots==='rounded' ? rr(x+.04,y+.04,.92,.92,.3) : `M${x} ${y}h1v1h-1z`;
      }
      const e=eye(q,q,eyes)+eye(q+n-7,q,eyes)+eye(q,q+n-7,eyes);
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=size;
      const ctx=canvas.getContext('2d')!;
      const k=size/total;
      ctx.fillStyle=bg;ctx.fillRect(0,0,size,size);
      ctx.scale(k,k);
      ctx.fillStyle=fg;ctx.fill(new Path2D(d));
      ctx.fillStyle=eyeFg;ctx.fill(new Path2D(e),'evenodd');
      let picture='';
      if(image){
        const ratio=image.naturalWidth/image.naturalHeight, w=ratio>=1?side:side*ratio, h=ratio>=1?side/ratio:side;
        ctx.drawImage(image,(total-w)/2,(total-h)/2,w,h);
        picture=`<image href="${imageUrl}" x="${from}" y="${from}" width="${side}" height="${side}" preserveAspectRatio="xMidYMid meet"/>`;
      }
      const vector=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}"${dots==='square'&&eyes==='square'?' shape-rendering="crispEdges"':''}><rect width="${total}" height="${total}" fill="${bg}"/><path fill="${fg}" d="${d}"/><path fill="${eyeFg}" fill-rule="evenodd" d="${e}"/>${picture}</svg>`;
      qr=canvas.toDataURL('image/png');
      canvas.width=0;
      svg='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(vector);
      info=t('Versi','Version')+' '+made.version+' · '+n+'×'+n+' '+t('modul','modules')+' · '+new TextEncoder().encode(value).length+' bytes';
    }).catch(()=>{if(!cancelled) failed=true});
    return ()=>{cancelled=true};
  });

  // Password
  let gen=$state<'password'|'phrase'|'string'|'key'>(init.gen ?? 'password');
  let length=$state<number>(init.length ?? 16);
  let amount=$state(1);
  let avoid=$state(false);
  const groups=['abcdefghijklmnopqrstuvwxyz','ABCDEFGHIJKLMNOPQRSTUVWXYZ','0123456789','!@#$%^&*_-+=?'];
  const groupNames=$derived([t('Huruf kecil a–z','Lowercase a–z'),t('Huruf besar A–Z','Uppercase A–Z'),t('Angka 0–9','Digits 0–9'),t('Simbol !@#','Symbols !@#')]);
  let selected=$state([...groups]);
  let password=$state('');
  const active=$derived(selected.map(group=>avoid?group.replace(/[Il1O0]/g,''):group));
  const poolSize=$derived(active.reduce((sum,group)=>sum+group.length,0));
  let wordCount=$state(6);
  let separator=$state('-');
  let capital=$state(false);
  let digit=$state(false);
  const sets:Record<string,string>={alnum:'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',hex:'0123456789abcdef',
    b64:'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_',digits:'0123456789'};
  let charset=$state<string>(init.charset ?? 'alnum');
  let keyBits=$state(256);
  let keyBytes=$state<Uint8Array>();
  const words=$derived(Math.min(12,Math.max(3,Math.floor(wordCount)||6)));
  let wordlist:string[]|undefined;
  let loadFailed=$state(false);
  // Count the guaranteed draw from each group and the remaining draws from the full pool.
  const strengthBits=$derived(gen==='phrase' ? words*Math.log2(7776)+(digit?Math.log2(10*words):0) :
    gen==='string' ? length*Math.log2(sets[charset].length) : gen==='key' ? keyBits : poolSize
    ? (length-active.length)*Math.log2(poolSize)+active.reduce((sum,group)=>sum+Math.log2(group.length),0)
    : 0);
  const count=()=>Math.min(50,Math.max(1,Math.floor(amount)||1));
  async function generatePhrase(){
    try {wordlist??=(await import('./eff-large-wordlist.txt?raw')).default.split('\n').filter(Boolean)} catch {loadFailed=true;return}
    const list=wordlist!;
    const n=words;
    password=Array.from({length:count()},()=>{
      const picked=Array.from({length:n},()=>list[random(list.length)]).map(w=>capital?w[0].toUpperCase()+w.slice(1):w);
      if(digit) picked[random(n)]+=random(10);
      return picked.join(separator);
    }).join('\n');
  }
  const strength=$derived(gen==='password' && !poolSize?0:strengthBits<40?1:strengthBits<60?2:strengthBits<80?3:4);
  const strengthLabel=$derived([
    t('Pilih setidaknya satu kelompok karakter','Select at least one character group'),
    t('Lemah','Weak'),t('Sedang','Fair'),t('Kuat','Strong'),t('Sangat kuat','Very strong')
  ][strength]);
  function random(limit:number){
    const n=new Uint32Array(1);
    do {crypto.getRandomValues(n)} while(n[0]>=4294967296-4294967296%limit);
    return n[0]%limit;
  }
  function one(){
    const chars=active.join('');
    const result=active.map(group=>group[random(group.length)]);
    while(result.length<length) result.push(chars[random(chars.length)]);
    for(let i=result.length-1;i>0;i--){
      const j=random(i+1);
      [result[i],result[j]]=[result[j],result[i]];
    }
    return result.join('');
  }
  const hex=(b:Uint8Array)=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
  const b64=(b:Uint8Array)=>btoa(String.fromCharCode(...b));
  function generate(){
    loadFailed=false;
    if(gen==='phrase') return generatePhrase();
    if(gen==='key'){
      const keys=Array.from({length:count()},()=>crypto.getRandomValues(new Uint8Array(keyBits/8)));
      keyBytes=keys[0];
      password=keys.map(hex).join('\n');
      return;
    }
    if(gen==='string'){
      const set=sets[charset];
      password=Array.from({length:count()},()=>Array.from({length},()=>set[random(set.length)]).join('')).join('\n');
      return;
    }
    password=selected.length ? Array.from({length:count()},one).join('\n') : '';
  }

  // Units: factors convert to the first unit of each kind. Temperature (index 2) is special.
  const unitKinds:[string,string,[string,number][]][]=[
    ['Panjang','Length',[['m',1],['km',1000],['cm',.01],['mm',.001],['µm',1e-6],['nm',1e-9],['in',.0254],['ft',.3048],['yd',.9144],['mi',1609.344],['nmi',1852],['pt',.0254/72],['px',.0254/96]]],
    ['Massa','Mass',[['kg',1],['g',.001],['mg',1e-6],['t',1000],['lb',.45359237],['oz',.028349523125],['st',6.35029318]]],
    ['Suhu','Temperature',[['°C',0],['°F',0],['K',0]]],
    ['Luas','Area',[['m²',1],['km²',1e6],['cm²',1e-4],['ha',1e4],['ft²',.09290304],['in²',6.4516e-4],['yd²',.83612736],['ac',4046.8564224],['mi²',2589988.110336]]],
    ['Volume','Volume',[['L',1],['mL',.001],['m³',1000],['gal (US)',3.785411784],['qt (US)',.946352946],['pt (US)',.473176473],['cup (US)',.2365882365],['fl oz (US)',.0295735295625],['tbsp',.01478676478125],['tsp',.00492892159375]]],
    ['Kecepatan','Speed',[['m/s',1],['km/h',1/3.6],['mph',.44704],['kn',1852/3600],['ft/s',.3048]]],
    ['Waktu','Time',[['s',1],['ms',.001],['min',60],['h',3600],['d',86400],['wk',604800],['mo',2629746],['yr',31556952]]],
    ['Data','Data',[['B',1],['bit',.125],['KB',1e3],['MB',1e6],['GB',1e9],['TB',1e12],['KiB',1024],['MiB',1048576],['GiB',1073741824],['TiB',1099511627776]]],
    ['Tekanan','Pressure',[['Pa',1],['kPa',1000],['bar',1e5],['atm',101325],['psi',6894.757293168],['mmHg',133.322387415]]],
    ['Energi','Energy',[['J',1],['kJ',1000],['cal',4.184],['kcal',4184],['Wh',3600],['kWh',3.6e6],['eV',1.602176634e-19],['BTU',1055.05585262]]],
    ['Sudut','Angle',[['°',1],['rad',180/Math.PI],['grad',.9],['turn',360],['′',1/60],['″',1/3600]]],
  ];
  let category=$state<number>(init.category ?? 0);
  let from=$state(0);
  let to=$state(1);
  let value=$state(1);
  const units=$derived(unitKinds[category][2]);
  function convert(target:number){
    if(!Number.isFinite(value)) return '';
    if(category===2){
      const c=[value,(value-32)*5/9,value-273.15][from];
      return [c,c*9/5+32,c+273.15][target];
    }
    return value*units[from][1]/units[target][1];
  }
  const plain=(n:number|'')=>n===''?'':String(Number(n.toPrecision(12)));
  const show=(n:number|'')=>n===''?'':n.toLocaleString(lang,{maximumSignificantDigits:12});

  // Timestamp
  let stamp=$state('0');
  let scale=$state(0);
  let now=$state(Date.now());
  const detected=$derived.by(()=>{
    const raw=stamp.trim();
    if(/^-?\d+(\.\d+)?$/.test(raw)){
      const digits=raw.replace(/^-|\..*$/g,'').length;
      const unit=scale || (digits<=11?1000:digits<=14?1:digits<=17?.001:1e-6);
      return {date:new Date(Number(raw)*unit),unit};
    }
    return {date:new Date(raw),unit:0};
  });
  const date=$derived(detected.date);
  const valid=$derived(!!stamp.trim() && Number.isFinite(date.getTime()));
  function relative(ms:number){
    const steps:[Intl.RelativeTimeFormatUnit,number][]=[['year',31536e6],['month',2592e6],['week',6048e5],['day',864e5],['hour',36e5],['minute',6e4],['second',1e3]];
    const diff=ms-now;
    const [unit,size]=steps.find(([,size])=>Math.abs(diff)>=size) ?? ['second',1e3];
    return new Intl.RelativeTimeFormat(lang,{numeric:'auto'}).format(Math.round(diff/size),unit);
  }
  function week(d:Date){
    const day=Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate());
    const thursday=new Date(day);
    thursday.setUTCDate(thursday.getUTCDate()+4-(thursday.getUTCDay()||7));
    return [(day-Date.UTC(d.getUTCFullYear(),0,1))/864e5+1,Math.ceil(((thursday.getTime()-Date.UTC(thursday.getUTCFullYear(),0,1))/864e5+1)/7)];
  }
  let zones=$state(['UTC','Asia/Jakarta','America/New_York','Europe/London','Asia/Tokyo']);
  let allZones=$state<string[]>([]);
  let newZone=$state('');
  let wallZone=$state('UTC');
  let wall=$state('');
  onMount(()=>{
    // Read the visitor's zone and the zone list in the browser so prerendered HTML stays neutral.
    allZones=Intl.supportedValuesOf('timeZone');
    const local=Intl.DateTimeFormat().resolvedOptions().timeZone;
    if(!zones.includes(local)) zones=[local,...zones];
    if(slug==='password-generator') generate();
  });
  function zoneTime(zone:string){
    const parts=new Intl.DateTimeFormat(lang,{timeZone:zone,year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',timeZoneName:'shortOffset'}).formatToParts(date);
    const offset=parts.find(p=>p.type==='timeZoneName')?.value ?? '';
    return [parts.filter(p=>p.type!=='timeZoneName').map(p=>p.value).join('').trim(),offset];
  }
  // Offset of a zone at an instant, from the wall-clock fields Intl reports there.
  function offset(zone:string,ms:number){
    const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:zone,hourCycle:'h23',year:'numeric',month:'numeric',day:'numeric',
      hour:'numeric',minute:'numeric',second:'numeric'}).formatToParts(ms).map(x=>[x.type,x.value]));
    return Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second)-Math.floor(ms/1000)*1000;
  }
  function fromWall(){
    const fields=Date.parse(wall+'Z');
    if(!Number.isFinite(fields)) return;
    // Two passes settle the offset around daylight-saving changes.
    let ms=fields-offset(wallZone,fields);
    ms=fields-offset(wallZone,ms);
    scale=1;
    stamp=String(ms);
  }
  const rows=$derived(valid ? [
    ['ISO 8601 (UTC)',date.toISOString()],
    [t('Unix detik','Unix seconds'),String(Math.floor(date.getTime()/1000))],
    [t('Unix milidetik','Unix milliseconds'),String(date.getTime())],
    [t('Waktu lokal','Local time'),date.toLocaleString(lang,{dateStyle:'full',timeStyle:'long'})],
    ['RFC 7231 (HTTP)',date.toUTCString()],
    [t('Relatif','Relative'),relative(date.getTime())],
    [t('Hari ke · minggu ISO','Day of year · ISO week'),(([d,w])=>t('Hari ','Day ')+d+' · '+t('Minggu ','Week ')+w)(week(date))],
  ] : []);
</script>

{#if slug==='qr-generator'}
  <div class="tool-actions">
    <Copy value={content} text={t('Salin isi','Copy content')} {t}/>
    {#if svg}<a class="secondary" href={svg} download="lacikit-qr.svg"><Download />SVG</a>
      <a class="primary" href={qr} download="lacikit-qr.png"><Download />PNG</a>{/if}
  </div>
  <div class="stage center">
    {#if qr}<img class="qr" src={qr} width="320" height="320" alt="QR"/><code class="content">{content}</code>
    {:else}<p>{t('Isi konten untuk membuat kode QR.','Fill in the content to make a QR code.')}</p>{/if}
    {#if failed}<p role="alert">{t('Gagal membuat QR. Coba teks lebih pendek.','QR failed. Try shorter text.')}</p>{/if}
  </div>
  <aside class="inspector" aria-label="QR">
    <section><h2>{t('Isi','Content')}</h2>
      <label>{t('Jenis isi','Content type')}<select bind:value={kind} onchange={()=>f={a:'',b:'',c:'',d:'',e:''}}>
        {#each kinds as [v,name]}<option value={v}>{name}</option>{/each}</select></label>
      {#if kind==='link'}<label>URL<input type="text" inputmode="url" placeholder="https://" bind:value={f.a}/></label>
      {:else if kind==='text'}<label>{t('Teks','Text')}<textarea class="small" bind:value={f.a}></textarea></label>
      {:else if kind==='wifi'}
        <label>{t('Nama jaringan (SSID)','Network name (SSID)')}<input type="text" bind:value={f.a}/></label>
        <label>{t('Keamanan','Security')}<select bind:value={security}><option value="WPA">WPA/WPA2/WPA3</option><option value="WEP">WEP</option><option value="nopass">{t('Tanpa sandi','No password')}</option></select></label>
        {#if security!=='nopass'}<label>{t('Kata sandi','Password')}<input type="text" bind:value={f.b}/></label>{/if}
      {:else if kind==='email'}
        <label>{t('Alamat email','Email address')}<input type="text" inputmode="email" bind:value={f.a}/></label>
        <label>{t('Subjek','Subject')}<input type="text" bind:value={f.b}/></label>
        <label>{t('Pesan','Message')}<input type="text" bind:value={f.c}/></label>
      {:else if kind==='phone' || kind==='sms'}
        <label>{t('Nomor telepon','Phone number')}<input type="text" inputmode="tel" bind:value={f.a}/></label>
        {#if kind==='sms'}<label>{t('Pesan','Message')}<input type="text" bind:value={f.b}/></label>{/if}
      {:else if kind==='contact'}
        <label>{t('Nama','Name')}<input type="text" bind:value={f.a}/></label>
        <label>{t('Telepon','Phone')}<input type="text" inputmode="tel" bind:value={f.b}/></label>
        <label>Email<input type="text" inputmode="email" bind:value={f.c}/></label>
        <label>{t('Organisasi','Organization')}<input type="text" bind:value={f.d}/></label>
        <label>{t('Situs web','Website')}<input type="text" inputmode="url" bind:value={f.e}/></label>
      {:else}
        <label>{t('Lintang','Latitude')}<input type="text" inputmode="decimal" placeholder="-6.2" bind:value={f.a}/></label>
        <label>{t('Bujur','Longitude')}<input type="text" inputmode="decimal" placeholder="106.8" bind:value={f.b}/></label>
        {#if f.a && f.b && !content}<p role="alert">{t('Lintang −90…90, bujur −180…180.','Latitude −90…90, longitude −180…180.')}</p>{/if}
      {/if}
    </section>
    <section><h2>{t('Gaya','Style')}</h2>
      <Seg legend={t('Koreksi kesalahan','Error correction')} options={[['L','L'],['M','M'],['Q','Q'],['H','H']]} bind:value={level}/>
      <p>{t('Lebih tinggi tahan rusak dan logo, tapi kode lebih padat.','Higher survives damage and logos, but makes a denser code.')}</p>
      <div class="row"><label>{t('Warna','Color')}<input type="color" bind:value={dark} oninput={e=>eyeColor=e.currentTarget.value}/></label><label>{t('Warna sudut','Corner color')}<input type="color" bind:value={eyeColor}/></label><label>{t('Latar','Background')}<input type="color" bind:value={light}/></label></div>
      <Seg legend={t('Bentuk titik','Dot shape')} options={[['square',t('Kotak','Square')],['dots',t('Bulat','Dots')],['rounded',t('Membulat','Rounded')]]} bind:value={dotStyle}/>
      <Seg legend={t('Bentuk sudut','Corner shape')} options={[['square',t('Kotak','Square')],['rounded',t('Membulat','Rounded')],['circle',t('Lingkaran','Circle')]]} bind:value={eyeStyle}/>
      <label>{t('Tepi','Quiet zone')} · {margin}<input type="range" min="0" max="10" bind:value={margin}/></label>
      <label>PNG · {pixels}px<input type="range" min="128" max="2048" step="64" bind:value={pixels}/></label>
    </section>
    <section><h2>Logo</h2>
      <input hidden type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" bind:this={logoPicker} onchange={e=>{addLogo(e.currentTarget.files?.[0]);e.currentTarget.value=''}}/>
      <div class="row">
        <button class="secondary" onclick={()=>logoPicker?.click()}><ImagePlus />{logo?t('Ganti logo','Change logo'):t('Tambah logo','Add logo')}</button>
        {#if logo}<button class="secondary" onclick={()=>{logo=undefined;logoUrl=''}}><X />{t('Hapus logo','Remove logo')}</button>{/if}
      </div>
      {#if logoFailed}<p role="alert">{t('Gambar logo gagal dibuka.','Could not open the logo image.')}</p>{/if}
      {#if logo}
        <label>{t('Ukuran logo','Logo size')} · {logoSize}%<input type="range" min="10" max="30" bind:value={logoSize}/></label>
        <label class="check"><input type="checkbox" bind:checked={logoClear}/>{t('Kosongkan titik di belakang logo','Clear dots behind the logo')}</label>
        {#if level!=='H'}<p class="warn" role="note">{t('Pakai koreksi H agar kode tetap terbaca dengan logo.','Use error correction H so the code stays readable with a logo.')}</p>{/if}
        <p>{t('Uji pindai dengan ponsel sebelum mencetak.','Test-scan with a phone before printing.')}</p>
      {/if}
    </section>
  </aside>
  <p class="statusline" aria-live="polite">{info || t('Belum ada isi','No content yet')}</p>
{:else if slug==='password-generator'}
  <div class="tool-actions">
    <button class="secondary" disabled={gen==='password' && !selected.length} onclick={generate}><RefreshCw />{t('Buat baru','New')}</button>
    <Copy value={password} text={t('Salin semua','Copy all')} {t}/>
  </div>
  <div class="stage">
    <div class="strength" data-level={strength}>
      <p role="status">{t('Perkiraan kekuatan','Estimated strength')} · <strong>{strengthLabel}</strong> · {Math.round(strengthBits)} bit</p>
      <div class="strength-bars" aria-hidden="true">
        {#each [1,2,3,4] as segment}<span class:filled={segment<=strength}></span>{/each}
      </div>
    </div>
    {#if loadFailed}<p role="alert">{t('Daftar kata gagal dimuat. Muat ulang halaman.','Could not load the word list. Reload the page.')}</p>{/if}
    {#if password}<Output value={password} {t}/>{/if}
    {#if gen==='key' && keyBytes}
      <h2>{t('Kunci yang sama, enkode lain','Same key, other encodings')}</h2>
      {#each [['Hex',hex(keyBytes)],['Base64',b64(keyBytes)],['Base64URL',b64(keyBytes).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')]] as [name,v]}
        <p>{name}</p><Output value={v} label={name} {t}/>
      {/each}
    {/if}
    {#if gen==='phrase'}<p>{t('Daftar kata: EFF Large Wordlist, lisensi','Word list: EFF Large Wordlist, licensed')} <a class="link" href="https://creativecommons.org/licenses/by/3.0/us/" rel="noreferrer" target="_blank">CC BY 3.0 US</a></p>{/if}
  </div>
  <aside class="inspector" aria-label={t('Pengaturan','Settings')}>
    <section>
      <Seg legend={t('Generator','Generator')} options={[['password',t('Kata sandi','Password')],['phrase',t('Frasa sandi','Passphrase')],['string',t('String acak','Random string')],['key',t('Kunci rahasia','Secret key')]]} bind:value={gen} change={generate}/>
      {#if gen==='phrase'}
        <label>{t('Jumlah kata','Words')}<input type="number" min="3" max="12" bind:value={wordCount} oninput={generate}/></label>
        <Seg legend={t('Pemisah','Separator')} options={[['-','-'],[' ',t('spasi','space')],['.','.'],['_','_']]} bind:value={separator} change={generate}/>
        <label class="check"><input type="checkbox" bind:checked={capital} onchange={generate}/>{t('Huruf besar di awal kata','Capitalize words')}</label>
        <label class="check"><input type="checkbox" bind:checked={digit} onchange={generate}/>{t('Tambah satu angka','Add a number')}</label>
      {:else if gen==='key'}
        <Seg legend={t('Ukuran kunci','Key size')} options={[[128,'128-bit'],[192,'192-bit'],[256,'256-bit'],[384,'384-bit'],[512,'512-bit']]} bind:value={keyBits} change={generate}/>
        <p>{t('Untuk secret HMAC/JWT, kunci sesi, dan token API. 256-bit (32 byte) pilihan umum.','For HMAC/JWT secrets, session keys and API tokens. 256-bit (32 bytes) is the usual choice.')}</p>
      {:else}
        <label>{t('Panjang','Length')} · {length}<input type="range" min={gen==='string'?4:8} max="128" bind:value={length} oninput={generate}/></label>
        {#if gen==='string'}
          <Seg legend={t('Karakter','Characters')} options={[['alnum','A–Z a–z 0–9'],['hex','Hex'],['b64','Base64URL'],['digits','0–9']]} bind:value={charset} change={generate}/>
        {:else}
          {#each groups as group,i}<label class="check"><input type="checkbox" value={group} bind:group={selected} onchange={generate}/>{groupNames[i]}</label>{/each}
          <label class="check"><input type="checkbox" bind:checked={avoid} onchange={generate}/>{t('Hindari karakter mirip','Avoid look-alikes')} (Il1O0)</label>
        {/if}
      {/if}
      <label>{t('Jumlah','Count')}<input type="number" min="1" max="50" bind:value={amount} onchange={generate}/></label>
    </section>
  </aside>
  <p class="statusline" aria-live="polite">{password ? password.split('\n').length : 0} × {Math.round(strengthBits)} bit · {t('dibuat dengan RNG kriptografis browser','made with the browser\'s cryptographic RNG')}</p>
{:else if slug==='unit-converter'}
  <div class="stage">
    <div class="tabs" role="tablist" aria-label={t('Kategori','Category')}>
      {#each unitKinds as [id,en],index}<button role="tab" aria-selected={category===index} onclick={()=>{category=index;from=0;to=1}}>{t(id,en)}</button>{/each}
    </div>
    <div class="convert">
      <label>{t('Dari','From')}<select bind:value={from}>{#each units as [unit],index}<option value={index}>{unit}</option>{/each}</select></label>
      <label>{t('Nilai','Value')}<input type="number" bind:value={value}/></label>
      <button class="secondary" aria-label={t('Tukar satuan','Swap units')} onclick={()=>[from,to]=[to,from]}><ArrowLeftRight /></button>
      <label>{t('Ke','To')}<select bind:value={to}>{#each units as [unit],index}<option value={index}>{unit}</option>{/each}</select></label>
    </div>
    <Output value={plain(convert(to))+' '+units[to][0]} {t}/>
    <h2>{show(value)} {units[from][0]} {t('dalam semua satuan','in every unit')}</h2>
    <ul class="units" aria-label={t('Semua satuan','All units')}>
      {#each units as [unit],index}<li><span>{show(convert(index))} {unit}</span><Copy value={plain(convert(index))} label={unit} {t}/></li>{/each}
    </ul>
  </div>
  <p class="statusline" aria-live="polite">{show(value)} {units[from][0]} = {show(convert(to))} {units[to][0]}</p>
{:else}
  <div class="tool-actions">
    <button class="secondary" onclick={()=>{now=Date.now();stamp=String(Math.floor(now/1000))}}><Clock />{t('Sekarang','Now')}</button>
  </div>
  <div class="stage">
    <label>{t('Timestamp atau tanggal','Timestamp or date')}<input type="text" inputmode="numeric" bind:value={stamp}/></label>
    <Seg legend="Unit" options={[[0,t('Otomatis','Auto')],[1000,'s'],[1,'ms'],[.001,'µs'],[1e-6,'ns']]} bind:value={scale}/>
    {#if !valid}<p role="alert">{t('Waktu tidak valid','Invalid date')}</p>{/if}
    {#if valid && !scale && detected.unit}<p>{t('Dibaca sebagai','Read as')} {({1000:t('detik','seconds'),1:t('milidetik','milliseconds'),.001:t('mikrodetik','microseconds')} as Record<number,string>)[detected.unit] ?? t('nanodetik','nanoseconds')}</p>{/if}
    <div class="rows">{#each rows as [name,text]}<p>{name}</p><Output value={text} label={name} {t}/>{/each}</div>
    {#if valid}
      <h2>{t('Zona waktu','Time zones')}</h2>
      <ul class="units" aria-label={t('Zona waktu','Time zones')}>
        {#each zones as zone (zone)}
          {@const [time,offset]=zoneTime(zone)}
          <li><span>{zone.replaceAll('_',' ')} · {offset} · {time}</span>
            <button aria-label={t('Hapus','Remove')+' '+zone} onclick={()=>zones=zones.filter(z=>z!==zone)}><X /></button></li>
        {/each}
      </ul>
      <div class="row actions">
        <select aria-label={t('Tambah zona waktu','Add time zone')} bind:value={newZone} style:max-width="100%" style:min-width="0">
          <option value="">{t('Pilih zona waktu…','Choose a time zone…')}</option>
          {#each allZones.filter(z=>!zones.includes(z)) as zone}<option value={zone}>{zone.replaceAll('_',' ')}</option>{/each}
        </select>
        <button class="secondary" disabled={!newZone} onclick={()=>{zones=[...zones,newZone];newZone=''}}><Plus />{t('Tambah','Add')}</button>
      </div>
    {/if}
    <h2>{t('Tanggal → timestamp','Date → timestamp')}</h2>
    <div class="row actions">
      <label>{t('Tanggal dan jam','Date and time')}<input type="datetime-local" step="1" bind:value={wall} onchange={fromWall}/></label>
      <label>{t('Di zona waktu','In time zone')}<select bind:value={wallZone} onchange={fromWall} style:max-width="100%">
        {#each ['UTC',...allZones.filter(z=>z!=='UTC')] as zone}<option value={zone}>{zone.replaceAll('_',' ')}</option>{/each}
      </select></label>
    </div>
  </div>
  <p class="statusline" aria-live="polite">{valid ? date.toISOString() : t('Waktu tidak valid','Invalid date')}</p>
{/if}

<style>
  .strength {margin-bottom:20px}
  .strength-bars {display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
  .strength-bars span {height:6px;border-radius:6px;background:var(--line)}
  .strength-bars .filled {background:var(--strength-color)}
  .strength[data-level="1"] {--strength-color:#e05062}
  .strength[data-level="2"] {--strength-color:#d78a14}
  .strength[data-level="3"] {--strength-color:#3683e1}
  .strength[data-level="4"] {--strength-color:#279765}
  .center {display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px}
  .qr {width:min(320px,100%);height:auto;border:1px solid var(--line);border-radius:12px}
  .content {max-width:100%;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--muted);text-align:center}
  .small {height:120px}
  .convert {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto minmax(0,1fr);gap:10px;align-items:end;max-width:900px}
  .convert button {margin-bottom:22px}
  .units {list-style:none;padding:0;margin:0;max-width:900px}
  .units li {display:flex;align-items:center;gap:8px;border-bottom:1px solid var(--line);padding:4px 0}
  .units span {flex:1;min-width:0;overflow-wrap:anywhere}
  .stage h2 {font-size:18px;margin:24px 0 10px;letter-spacing:-.02em}
  .rows {max-width:900px}
  @media(max-width:767px) {.convert {grid-template-columns:minmax(0,1fr)} .convert button {margin:0;justify-self:start}}
</style>

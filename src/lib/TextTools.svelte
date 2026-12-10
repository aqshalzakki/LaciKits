<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import Output from './Output.svelte';
  import Copy from './Copy.svelte';
  import Seg from './Seg.svelte';
  import { save } from './save';
  import { diffLines, createTwoFilesPatch } from 'diff';
  import { FolderOpen, X, Download, ArrowUp, ArrowLeftRight, RefreshCw, FileText } from '@lucide/svelte';
  let {slug,t,files=[],preset={}}: {slug:string;t:(id:string,en:string)=>string;files?:File[];preset?:Record<string,unknown>}=$props();
  // Starting settings for tools that reuse this component (catalog presets); read once, since the page remounts per tool.
  const init=untrack(()=>preset) as Record<string,any>;
  const id=$props.id();
  let input=$state('');
  let other=$state('');
  let mode=$state<number>(init.mode ?? 0);
  // url-encode: 0 component, 1 full URL, 2 form; base64: URL-safe flag
  let variant=$state(0);
  let urlSafe=$state(false);
  let ignoreCase=$state(false);
  let ignoreSpace=$state(false);
  let version=$state<4|7|0>(init.version ?? 4);
  let amount=$state(10);
  let nanoLength=$state(21);
  let upper=$state(false);
  let hyphens=$state(true);
  let braces=$state(false);
  let ids=$state<string[]>([]);
  let inspect=$state('');
  // Remove duplicate lines
  let extract=$state<boolean>(init.extract ?? false);
  let ops=$state({trim:false,spaces:false,empty:false,dedupe:true,dedupeCase:false,numbers:false,
    reverse:false,shuffle:false,urls:false,emails:false,html:false,quotes:false,...init.ops});
  let order=$state<string>(init.order ?? '');
  let what=$state<string>(init.what ?? 'urls');
  let uniqueOnly=$state(true);
  // Text diff
  let semantic=$state<boolean>(init.semantic ?? false);
  let unified=$state(false);
  // Base64 file mode
  let fileTab=$state(false);
  let fileName=$state('');
  let fileB64=$state('');
  let dataUrl=$state(false);
  let fileType=$state('');
  let decodeInput=$state('');
  let fileError=$state(false);
  let picker: HTMLInputElement;
  let target: 'input'|'other'|'file'='input';

  onMount(()=>{
    if(slug==='uuid-generator') generate();
    files[0]?.text().then(text=>input=text,()=>{});
  });

  function open(into: typeof target){target=into;picker.click()}
  async function opened(){
    const file=picker.files?.[0];
    picker.value='';
    if(!file) return;
    if(target==='file'){
      fileError=false;
      try {
        const bytes=new Uint8Array(await file.arrayBuffer());
        fileName=file.name;fileType=file.type||'application/octet-stream';
        fileB64=toBase64(bytes);
      } catch {fileError=true}
      return;
    }
    const text=await file.text();
    if(target==='other') other=text; else input=text;
  }
  // btoa takes a binary string; build it in chunks so large files do not overflow the argument list.
  function toBase64(bytes:Uint8Array){
    let s='';
    for(let i=0;i<bytes.length;i+=0x8000) s+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
    return btoa(s);
  }
  function fromBase64(text:string){
    const clean=text.replace(/\s/g,'').replaceAll('-','+').replaceAll('_','/');
    return Uint8Array.from(atob(clean.padEnd(Math.ceil(clean.length/4)*4,'=')),c=>c.charCodeAt(0));
  }
  const extensions:Record<string,string>={'image/png':'png','image/jpeg':'jpg','image/gif':'gif','image/webp':'webp','image/svg+xml':'svg',
    'application/pdf':'pdf','application/json':'json','text/plain':'txt','text/html':'html','text/csv':'csv','application/zip':'zip'};
  const decoded=$derived.by(()=>{
    const text=decodeInput.trim();
    if(!text) return null;
    try {
      const match=/^data:([^;,]+)?(?:;[^,]*)?,/.exec(text);
      const type=match?.[1] || 'application/octet-stream';
      return {bytes:fromBase64(match ? text.slice(match[0].length) : text),type};
    } catch {return undefined}
  });

  function uuid7(){
    const b=crypto.getRandomValues(new Uint8Array(16));
    let ms=Date.now();
    for(let i=5;i>=0;i--){b[i]=ms%256;ms=Math.floor(ms/256)}
    b[6]=b[6]&15|112;
    b[8]=b[8]&63|128;
    const h=Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
    return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');
  }
  const alphabet='useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict';
  // 64 symbols, so masking a random byte with 63 stays uniform.
  const nanoid=(size:number)=>Array.from(crypto.getRandomValues(new Uint8Array(size)),b=>alphabet[b&63]).join('');
  function generate(){
    const n=Math.min(1000,Math.max(1,Math.floor(amount)||1));
    const size=Math.min(64,Math.max(2,Math.floor(nanoLength)||21));
    ids=Array.from({length:n},()=>version===0?nanoid(size):version===7?uuid7():crypto.randomUUID());
  }
  const formatted=$derived(ids.map(id=>{
    if(version===0) return id;
    let v=hyphens?id:id.replaceAll('-','');
    if(upper) v=v.toUpperCase();
    return braces?'{'+v+'}':v;
  }).join('\n'));
  const inspected=$derived.by(()=>{
    const hex=inspect.trim().replace(/^urn:uuid:/i,'').replace(/^\{|\}$/g,'').replaceAll('-','').toLowerCase();
    if(!inspect.trim()) return null;
    if(!/^[0-9a-f]{32}$/.test(hex)) return undefined;
    if(/^0+$/.test(hex)) return {version:t('Nil UUID','Nil UUID')};
    if(/^f+$/.test(hex)) return {version:t('Max UUID','Max UUID')};
    const v=parseInt(hex[12],16);
    const n=parseInt(hex[16],16);
    const variant=n<8?'NCS':n<12?'RFC 9562':n<14?'Microsoft':t('Cadangan','Reserved');
    let time='';
    if(v===7) time=new Date(parseInt(hex.slice(0,12),16)).toISOString();
    if(v===1 || v===6){
      const ticks=v===1 ? BigInt('0x'+hex.slice(13,16)+hex.slice(8,12)+hex.slice(0,8)) : BigInt('0x'+hex.slice(0,12)+hex.slice(13,16));
      time=new Date(Number((ticks-122192928000000000n)/10000n)).toISOString();
    }
    return {version:'v'+v,variant,time};
  });

  const words=(line:string)=>line.replace(/(\p{Ll}|\p{N})(\p{Lu})/gu,'$1 $2').match(/[\p{L}\p{N}]+/gu) ?? [];
  const cap=(w:string)=>w.charAt(0).toUpperCase()+w.slice(1).toLowerCase();
  const perLine=(fn:(line:string)=>string)=>input.split('\n').map(fn).join('\n');
  const cases:[string,string,(line:string)=>string][]=[
    ['HURUF BESAR','UPPERCASE',l=>l.toUpperCase()],
    ['huruf kecil','lowercase',l=>l.toLowerCase()],
    ['Huruf Judul','Title Case',l=>l.toLowerCase().replace(/(^|\s)\p{L}/gu,c=>c.toUpperCase())],
    ['Huruf kalimat','Sentence case',l=>l.toLowerCase().replace(/(^\s*|[.!?]\s+)\p{L}/gu,c=>c.toUpperCase())],
    ['camelCase','camelCase',l=>words(l).map((w,i)=>i?cap(w):w.toLowerCase()).join('')],
    ['PascalCase','PascalCase',l=>words(l).map(cap).join('')],
    ['snake_case','snake_case',l=>words(l).join('_').toLowerCase()],
    ['CONSTANT_CASE','CONSTANT_CASE',l=>words(l).join('_').toUpperCase()],
    ['kebab-case','kebab-case',l=>words(l).join('-').toLowerCase()],
    ['Train-Case','Train-Case',l=>words(l).map(cap).join('-')],
    ['dot.case','dot.case',l=>words(l).join('.').toLowerCase()],
    ['path/case','path/case',l=>words(l).join('/').toLowerCase()],
  ];

  const patterns:Record<string,RegExp>={
    urls:/\b(?:https?:\/\/|www\.)[^\s<>"']+/gi,
    emails:/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g,
    hashtags:/(?<![\p{L}\p{N}_#&])#[\p{L}\p{N}_]+/gu,
    mentions:/(?<![\w@.])@\w(?:[\w.]*\w)?/g,
    numbers:/(?<![\w.])-?\d+(?:[.,]\d+)*(?![\w])/g,
    phones:/(?<!\w)\+?\d[\d\s().-]{5,}\d(?!\w)/g,
  };
  function clean(text:string){
    let s=text;
    if(ops.html) s=s.replace(/<[^>]*>/g,'');
    if(ops.urls) s=s.replace(patterns.urls,'');
    if(ops.emails) s=s.replace(patterns.emails,'');
    if(ops.quotes) s=s.replace(/[‘’‚‛′]/g,"'").replace(/[“”„‟″]/g,'"');
    let lines=s.split('\n');
    // "1. ", "2) ", "3: " or a cat -n style number followed by a tab
    if(ops.numbers) lines=lines.map(l=>l.replace(/^\s*\d+(?:[.):\]]\s*|\t)/,''));
    if(ops.spaces) lines=lines.map(l=>l.replace(/[ \t]{2,}/g,' '));
    if(ops.trim) lines=lines.map(l=>l.trim());
    if(ops.empty) lines=lines.filter(l=>l.trim());
    if(ops.dedupe || ops.dedupeCase){
      const seen=new Set<string>();
      lines=lines.filter(l=>{const key=ops.dedupeCase?l.toLowerCase():l;return !seen.has(key) && !!seen.add(key)});
    }
    const collator=new Intl.Collator(undefined,{numeric:order==='natural',sensitivity:'base'});
    if(order==='length') lines.sort((a,b)=>a.length-b.length);
    else if(order) lines.sort(collator.compare);
    if(order==='desc') lines.reverse();
    if(ops.reverse) lines.reverse();
    if(ops.shuffle) for(let i=lines.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[lines[i],lines[j]]=[lines[j],lines[i]]}
    return lines.join('\n');
  }
  function extracted(text:string){
    let found=(text.match(patterns[what]) ?? []).map(m=>what==='urls'?m.replace(/[.,;:!?)\]]+$/,''):m.trim());
    if(uniqueOnly) found=[...new Set(found)];
    return found;
  }
  // JSON semantic diff: compare canonical (sorted-key) pretty prints.
  const canonical=(value:any):any=>Array.isArray(value)?value.map(canonical):value && typeof value==='object'?
    Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
  const jsonText=(text:string)=>JSON.stringify(canonical(JSON.parse(text)),null,2);

  const lineCount=(s:string)=>s?s.split('\n').length:0;
  // Which side failed to parse in JSON mode.
  const jsonIssue=$derived.by(()=>{
    if(slug!=='text-diff' || !semantic) return '';
    for(const [text,name] of [[input,t('Asli','Original')],[other,t('Ubahan','Modified')]]){
      try {jsonText(text||'null')} catch {return name}
    }
    return '';
  });
  const changes=$derived.by(()=>{
    if(slug!=='text-diff' || jsonIssue) return null;
    const a=semantic?jsonText(input||'null'):input;
    const b=semantic?jsonText(other||'null'):other;
    // jsdiff's ignoreWhitespace only trims line ends, so normalize inner runs of spaces here.
    const norm=(line:string)=>{
      const spaced=ignoreSpace?line.replace(/\s+/g,' ').trim():line;
      return ignoreCase?spaced.toLowerCase():spaced;
    };
    // comparator works for lines at runtime (base equals) but is missing from the line option types.
    const options={maxEditLength:3000,comparator:(x:string,y:string)=>norm(x)===norm(y)};
    return diffLines(a,b,options) ?? undefined;
  });
  const split=(value:string)=>value.replace(/\n$/,'').split('\n');
  // Side-by-side rows: a removed block followed by an added block is shown as changed pairs.
  const rows=$derived.by(()=>{
    if(!changes) return [];
    const out:{l?:string;r?:string;ln?:number;rn?:number;kind:string}[]=[];
    let a=1,b=1;
    for(let i=0;i<changes.length;i++){
      const part=changes[i];
      if(part.removed){
        const del=split(part.value);
        const add=changes[i+1]?.added ? split(changes[++i].value) : [];
        for(let j=0;j<Math.max(del.length,add.length);j++)
          out.push({l:del[j],r:add[j],ln:j<del.length?a++:undefined,rn:j<add.length?b++:undefined,kind:'mod'});
      } else if(part.added) for(const line of split(part.value)) out.push({r:line,rn:b++,kind:'add'});
      else for(const line of split(part.value)) out.push({l:line,r:line,ln:a++,rn:b++,kind:'same'});
    }
    return out;
  });
  const tally=$derived(changes ? changes.reduce((n,p)=>p.added?{...n,add:n.add+(p.count ?? 0)}:p.removed?{...n,del:n.del+(p.count ?? 0)}:n,{add:0,del:0}) : {add:0,del:0});
  const result=$derived.by(()=>{
    try {
      if(slug==='uuid-generator') return formatted;
      if(slug==='url-encode'){
        if(mode) return variant===1?decodeURI(input):decodeURIComponent(variant===2?input.replaceAll('+',' '):input);
        return variant===1?encodeURI(input):variant===2?encodeURIComponent(input).replaceAll('%20','+'):encodeURIComponent(input);
      }
      if(slug==='base64'){
        if(mode) return new TextDecoder('utf-8',{fatal:true}).decode(fromBase64(input));
        const encoded=toBase64(new TextEncoder().encode(input));
        return urlSafe?encoded.replaceAll('+','-').replaceAll('/','_').replace(/=+$/,''):encoded;
      }
      if(slug==='remove-duplicate-lines') return extract ? extracted(input).join('\n') : clean(input);
      if(slug==='case-converter' || slug==='word-counter') return '';
      if(changes===undefined) return undefined;
      if(!changes) return '';
      if(!changes.some(part=>part.added||part.removed)) return t('Teks identik','Identical text');
      return changes.map(part=>{
        const prefix=part.added?'+ ':part.removed?'- ':'  ';
        return split(part.value).map(line=>prefix+line).join('\n');
      }).join('\n');
    } catch {return undefined}
  });
  const sample=['{"name":"LaciKit","tools":24,"tags":["pdf","json"]}\nbaris yang sama\nbaris lama',
    '{"tools":25,"name":"LaciKit","tags":["pdf","json","teks"]}\nbaris yang sama\nbaris baru'];
  // Word counter
  let wpm=$state(238);
  const common=new Set('yang dan di ke dari ini itu untuk dengan pada adalah dalam tidak akan juga atau ada the and of to a in is it that for on with as was are be this by'.split(' '));
  const wordTotal=$derived(input.trim() ? input.trim().split(/\s+/u).length : 0);
  const stats=$derived.by(()=>{
    if(slug!=='word-counter') return null;
    const tokens=input.toLowerCase().match(/[\p{L}\p{N}'’]+/gu) ?? [];
    const frequency=new Map<string,number>();
    for(const word of tokens) if(!common.has(word)) frequency.set(word,(frequency.get(word) ?? 0)+1);
    const time=(m:number)=>m<1 ? Math.round(m*60)+' '+t('dtk','sec') : Math.round(m)+' '+t('mnt','min');
    const sentences=input.split(/[.!?…]+(?:\s|$)/u).filter(s=>s.trim()).length;
    return {
      sentences,
      paragraphs:input.split(/\n\s*\n/).filter(s=>s.trim()).length,
      unique:new Set(tokens).size,
      chars:Array.from(input).length,
      noSpaces:Array.from(input.replace(/\s/gu,'')).length,
      reading:time(wordTotal/Math.max(1,wpm||238)),
      speaking:time(wordTotal/150),
      sentence:sentences ? (wordTotal/sentences).toFixed(1) : '0',
      word:tokens.length ? (tokens.join('').length/tokens.length).toFixed(1) : '0',
      longest:tokens.reduce((a,b)=>b.length>a.length?b:a,''),
      top:[...frequency].sort((a,b)=>b[1]-a[1]).slice(0,10),
    };
  });
  const fileOutput=$derived(fileB64 ? (dataUrl ? 'data:'+fileType+';base64,' : '')+fileB64 : '');
</script>
<input hidden type="file" bind:this={picker} onchange={opened} />
{#snippet head(label:string, forId:string, count:string, value:'input'|'other')}
  <div class="pane-head"><label for={forId}>{label}</label><small>{count}</small>
    <button aria-label={t('Buka file','Open file')+' · '+label} onclick={()=>open(value)}><FolderOpen /></button>
    <button aria-label={t('Kosongkan','Clear')+' · '+label} onclick={()=>value==='other'?other='':input=''}><X /></button>
  </div>
{/snippet}

<div class="tool-actions">
  {#if slug==='remove-duplicate-lines'}
    <button class="secondary" disabled={!result || result===input} onclick={()=>input=result!}><ArrowUp />{t('Terapkan','Apply')}</button>
    <Copy value={result ?? ''} {t}/>
    <button class="primary" disabled={!result} onclick={()=>save(result!,'lines.txt')}><Download />{t('Ekspor','Export')}</button>
  {:else if slug==='text-diff'}
    <button class="secondary" onclick={()=>[input,other]=[other,input]}><ArrowLeftRight />{t('Tukar','Swap')}</button>
    <button class="primary" disabled={!input && !other} onclick={()=>save(createTwoFilesPatch('original','modified',input,other),'changes.patch','text/x-diff')}><Download />{t('Ekspor patch','Export patch')}</button>
  {:else if slug==='uuid-generator'}
    <Copy value={result ?? ''} text={t('Salin semua','Copy all')} {t}/>
    <button class="primary" disabled={!ids.length} onclick={()=>save(result!,version===0?'nanoids.txt':'uuids.txt')}><Download />{t('Ekspor','Export')}</button>
  {:else if (slug==='base64' && !fileTab) || slug==='url-encode'}
    <button class="secondary" disabled={!result} onclick={()=>{input=result!;mode=mode?0:1}}><RefreshCw />{t('Pakai hasil sebagai input','Use output as input')}</button>
    <Copy value={result ?? ''} {t}/>
  {/if}
</div>

<div class="stage">
  {#if slug==='base64'}
    <div class="tabs" role="tablist" aria-label="Mode">
      <button role="tab" aria-selected={!fileTab} onclick={()=>fileTab=false}>{t('Teks','Text')}</button>
      <button role="tab" aria-selected={fileTab} onclick={()=>fileTab=true}>File</button>
    </div>
  {/if}
  {#if slug==='uuid-generator'}
    <div class="panes">
      <div class="pane"><div class="pane-head"><label for={id+'-ids'}>{version===0?'Nano ID':'UUID'}</label><small>{ids.length} × {ids[0]?.length ?? 0}</small></div>
        <pre id={id+'-ids'} aria-label={t('Hasil','Generated')}>{result}</pre></div>
      <div class="pane"><div class="pane-head"><label for={id+'-inspect'}>{t('Periksa UUID','Inspect a UUID')}</label></div>
        <textarea id={id+'-inspect'} spellcheck="false" placeholder={t('Tempel UUID','Paste a UUID')} bind:value={inspect}></textarea>
        {#if inspected}<dl class="facts"><dt>{t('Versi','Version')}</dt><dd>{inspected.version}</dd>
          {#if inspected.variant}<dt>{t('Varian','Variant')}</dt><dd>{inspected.variant}</dd>{/if}
          {#if inspected.time}<dt>{t('Waktu','Time')}</dt><dd>{inspected.time}</dd>{/if}</dl>
        {:else if inspected===undefined}<p role="alert">{t('Bukan UUID yang valid.','Not a valid UUID.')}</p>{/if}
      </div>
    </div>
  {:else if slug==='base64' && fileTab}
    <div class="panes">
      <div class="pane"><div class="pane-head">{t('File → Base64','File → Base64')}{#if fileName}<small>{fileName}</small>{/if}
        <button aria-label={t('Pilih file','Choose file')} onclick={()=>open('file')}><FolderOpen /></button></div>
        {#if fileOutput}<pre aria-label="Base64">{fileOutput}</pre>
        {:else}<button class="drop" onclick={()=>open('file')}><FileText />{t('Pilih file untuk dienkode','Choose a file to encode')}</button>{/if}
        {#if fileError}<p role="alert">{t('File gagal dibaca.','Could not read the file.')}</p>{/if}
      </div>
      <div class="pane"><div class="pane-head"><label for={id+'-decode'}>{t('Base64 atau data URL','Base64 or data URL')}</label>
        <button aria-label={t('Kosongkan','Clear')} onclick={()=>decodeInput=''}><X /></button></div>
        <textarea id={id+'-decode'} spellcheck="false" placeholder={t('Tempel Base64 untuk dijadikan file','Paste Base64 to turn it back into a file')} bind:value={decodeInput}></textarea>
        {#if decoded===undefined}<p role="alert">{t('Base64 tidak valid.','Invalid Base64.')}</p>{/if}
      </div>
    </div>
  {:else if slug==='text-diff'}
    <div class="panes short">
      <div class="pane">{@render head(t('Asli','Original'),id+'-a',lineCount(input)+' '+t('baris','lines'),'input')}
        <textarea id={id+'-a'} spellcheck="false" bind:value={input} placeholder={t('Tempel versi asli','Paste the original version')}></textarea></div>
      <div class="pane">{@render head(t('Ubahan','Modified'),id+'-b',lineCount(other)+' '+t('baris','lines'),'other')}
        <textarea id={id+'-b'} spellcheck="false" bind:value={other} placeholder={t('Tempel versi ubahan','Paste the modified version')}></textarea></div>
    </div>
    <section class="diff" aria-label={t('Perbedaan','Differences')}>
      {#if jsonIssue}<p role="alert">{t('JSON tidak valid di','Invalid JSON in')} {jsonIssue}.</p>
      {:else if result===undefined}<p role="alert">{t('Input tidak valid atau terlalu besar.','Invalid or oversized input.')}</p>
      {:else if !input && !other}<p>{t('Perbedaan muncul di sini.','Differences appear here.')}</p>
      {:else if unified}<pre class="unified">{#each result.split('\n') as line,i}{#if i}{'\n'}{/if}<span class={line[0]==='+'?'add':line[0]==='-'?'del':''}>{line}</span>{/each}</pre>
      {:else}
        <div class="sbs">
          {#each rows as row}
            <span class="n">{row.ln ?? ''}</span><span class={row.kind==='mod' && row.l!==undefined ? 'del' : ''}>{row.l ?? ''}</span>
            <span class="n">{row.rn ?? ''}</span><span class={row.kind!=='same' && row.r!==undefined ? 'add' : ''}>{row.r ?? ''}</span>
          {/each}
        </div>
      {/if}
    </section>
  {:else}
    <div class="panes">
      <div class="pane">{@render head(slug==='word-counter'?t('Teks','Text'):'Input',id+'-in',(slug==='remove-duplicate-lines'?lineCount(input)+' '+t('baris','lines'):Array.from(input).length+' '+t('karakter','chars')),'input')}
        <textarea id={id+'-in'} spellcheck="false" bind:value={input} placeholder={t('Ketik atau tempel teks…','Type or paste text…')}></textarea></div>
      {#if slug==='case-converter'}
        <div class="cases">{#each init.first ? [...cases].sort((a,b)=>+(b[1]===init.first)-+(a[1]===init.first)) : cases as [id,en,fn]}<p>{t(id,en)}</p><Output value={perLine(fn)} label={t(id,en)} {t}/>{/each}</div>
      {:else if result!==undefined && slug!=='word-counter'}
        <div class="pane"><div class="pane-head">{slug==='remove-duplicate-lines' && extract ? t('Hasil ekstrak','Extracted') : t('Hasil','Result')}
          {#if slug==='remove-duplicate-lines'}<small>{lineCount(result)} {t('baris','lines')}</small>{/if}</div>
          <pre aria-label={t('Hasil','Result')}>{result}</pre></div>
      {/if}
    </div>
    {#if result===undefined}<p role="alert">{t('Input tidak valid atau terlalu besar.','Invalid or oversized input.')}</p>{/if}
  {/if}
</div>

{#if slug==='word-counter' && stats}
<aside class="inspector" aria-label={t('Statistik','Statistics')}>
  <section><h2>{t('Hitungan','Counts')}</h2>
    <p class="big-count">{wordTotal} {t('kata','words')}</p>
    <dl class="facts plain">
      <dt>{t('Karakter','Characters')}</dt><dd>{stats.chars} · {stats.noSpaces} {t('tanpa spasi','without spaces')}</dd>
      <dt>{t('Kalimat','Sentences')}</dt><dd>{stats.sentences}</dd>
      <dt>{t('Paragraf','Paragraphs')}</dt><dd>{stats.paragraphs}</dd>
      <dt>{t('Baris','Lines')}</dt><dd>{lineCount(input)}</dd>
      <dt>{t('Kata unik','Unique words')}</dt><dd>{stats.unique}</dd>
      <dt>Bytes (UTF-8)</dt><dd>{new Blob([input]).size}</dd>
    </dl>
    <p>{stats.sentences} {t('kalimat','sentences')} · {stats.paragraphs} {t('paragraf','paragraphs')} · {stats.unique} {t('kata unik','unique words')}</p>
  </section>
  <section><h2>{t('Keterbacaan','Readability')}</h2>
    <dl class="facts plain">
      <dt>{t('Waktu baca','Reading time')}</dt><dd>{stats.reading}</dd>
      <dt>{t('Waktu bicara','Speaking time')}</dt><dd>{stats.speaking}</dd>
      <dt>{t('Rata-rata kalimat','Avg sentence')}</dt><dd>{stats.sentence} {t('kata','words')}</dd>
      <dt>{t('Rata-rata kata','Avg word')}</dt><dd>{stats.word} {t('huruf','chars')}</dd>
      {#if stats.longest}<dt>{t('Kata terpanjang','Longest word')}</dt><dd>{stats.longest}</dd>{/if}
    </dl>
    <label>{t('Kecepatan baca (kata/menit)','Reading speed (words/min)')}<input type="number" min="50" max="1000" bind:value={wpm}/></label>
  </section>
  <section><h2>{t('Kata terbanyak','Most frequent words')}</h2>
    {#if stats.top.length}<ol class="top">{#each stats.top as [word,n]}<li>{word} · {n}</li>{/each}</ol>{:else}<p>-</p>{/if}
  </section>
</aside>
{:else if slug!=='case-converter'}
<aside class="inspector" aria-label={t('Pengaturan','Settings')}>
  {#if slug==='uuid-generator'}
    <section>
      <Seg legend={t('Versi','Version')} options={[[4,'v4 · '+t('acak','random')],[7,'v7 · '+t('urut waktu','time-ordered')],[0,'Nano ID']]} bind:value={version} change={generate}/>
      {#if version===0}<label>{t('Panjang','Length')}<input type="number" min="2" max="64" bind:value={nanoLength} onchange={generate}/></label>{/if}
      <label>{t('Jumlah','Count')}<input type="number" min="1" max="1000" bind:value={amount} onchange={generate}/></label>
      {#if version!==0}
        <label class="check"><input type="checkbox" bind:checked={upper}/>{t('Huruf besar','Uppercase')}</label>
        <label class="check"><input type="checkbox" bind:checked={hyphens}/>{t('Tanda hubung','Hyphens')}</label>
        <label class="check"><input type="checkbox" bind:checked={braces}/>{t('Kurung kurawal','Braces')}</label>
      {/if}
      <button class="primary" onclick={generate}><RefreshCw />{t('Buat ulang','Regenerate')}</button>
    </section>
  {:else if slug==='base64'}
    {#if fileTab}
      <section>
        <label class="check"><input type="checkbox" bind:checked={dataUrl}/>{t('Sertakan awalan data URL','Include data URL prefix')}</label>
        <Copy value={fileOutput} text={t('Salin Base64','Copy Base64')} {t}/>
      </section>
      <section><h2>{t('Base64 → File','Base64 → File')}</h2>
        {#if decoded}<p>{decoded.bytes.length} bytes · {decoded.type}</p>{/if}
        <button class="primary" disabled={!decoded} onclick={()=>save(new Blob([decoded!.bytes as BlobPart],{type:decoded!.type}),'decoded.'+(extensions[decoded!.type] ?? 'bin'))}><Download />{t('Unduh file hasil dekode','Download decoded file')}</button>
      </section>
    {:else}
      <section>
        <Seg legend={t('Arah','Direction')} options={[[0,'Encode'],[1,'Decode']]} bind:value={mode}/>
        {#if !mode}<label class="check"><input type="checkbox" bind:checked={urlSafe}/>{t('Aman untuk URL','URL-safe')} (base64url)</label>{/if}
      </section>
    {/if}
  {:else if slug==='url-encode'}
    <section>
      <Seg legend={t('Arah','Direction')} options={[[0,'Encode'],[1,'Decode']]} bind:value={mode}/>
      <Seg legend={t('Jenis','Type')} options={[[0,t('Komponen','Component')],[1,t('URL lengkap','Full URL')],[2,t('Formulir (+)','Form (+)')]]} bind:value={variant}/>
    </section>
  {:else if slug==='remove-duplicate-lines'}
    <section><Seg legend="Mode" options={[[false,t('Bersihkan','Clean')],[true,t('Ekstrak','Extract')]]} bind:value={extract}/></section>
    {#if extract}
      <section><h2>{t('Ekstrak','Extract')}</h2>
        <Seg legend={t('Yang diambil','What to extract')} options={[['urls','URL'],['emails','Email'],['hashtags','Hashtag'],['mentions',t('Mention','Mentions')],['numbers',t('Angka','Numbers')],['phones',t('Telepon','Phones')]]} bind:value={what}/>
        <label class="check"><input type="checkbox" bind:checked={uniqueOnly}/>{t('Hanya yang unik','Unique only')}</label>
      </section>
    {:else}
      <section><h2>{t('Spasi','Whitespace')}</h2>
        <label class="check"><input type="checkbox" bind:checked={ops.trim}/>{t('Hapus spasi tepi','Trim whitespace')}</label>
        <label class="check"><input type="checkbox" bind:checked={ops.spaces}/>{t('Rapatkan spasi ganda','Remove extra spaces')}</label>
      </section>
      <section><h2>{t('Baris','Lines')}</h2>
        <label class="check"><input type="checkbox" bind:checked={ops.empty}/>{t('Hapus baris kosong','Remove empty lines')}</label>
        <label class="check"><input type="checkbox" bind:checked={ops.dedupe}/>{t('Hapus baris duplikat','Remove duplicate lines')}</label>
        <label class="check"><input type="checkbox" bind:checked={ops.dedupeCase}/>{t('Hapus duplikat (abaikan kapital)','Remove duplicates (ignore case)')}</label>
        <label class="check"><input type="checkbox" bind:checked={ops.numbers}/>{t('Hapus nomor baris di awal','Remove leading line numbers')}</label>
      </section>
      <section><h2>{t('Urutan','Order')}</h2>
        <Seg legend={t('Urutkan','Sort')} options={[['',t('Asli','Original')],['asc','A → Z'],['desc','Z → A'],['natural',t('Alami','Natural')],['length',t('Panjang','Length')]]} bind:value={order}/>
        <label class="check"><input type="checkbox" bind:checked={ops.reverse}/>{t('Balik urutan','Reverse order')}</label>
        <label class="check"><input type="checkbox" bind:checked={ops.shuffle}/>{t('Acak baris','Shuffle lines')}</label>
      </section>
      <section><h2>{t('Isi','Content')}</h2>
        <label class="check"><input type="checkbox" bind:checked={ops.urls}/>{t('Hapus URL','Remove URLs')}</label>
        <label class="check"><input type="checkbox" bind:checked={ops.emails}/>{t('Hapus alamat email','Remove email addresses')}</label>
        <label class="check"><input type="checkbox" bind:checked={ops.html}/>{t('Hapus tag HTML','Strip HTML tags')}</label>
        <label class="check"><input type="checkbox" bind:checked={ops.quotes}/>{t('Kutip miring → kutip lurus','Smart quotes → straight quotes')}</label>
      </section>
    {/if}
  {:else if slug==='text-diff'}
    <section>
      <Seg legend={t('Mode perbandingan','Comparison mode')} options={[[false,t('Teks / kode','Text / code')],[true,t('JSON (semantik)','JSON (semantic)')]]} bind:value={semantic}/>
      <Seg legend={t('Tata letak','Layout')} options={[[false,t('Berdampingan','Side by side')],[true,t('Satu kolom','Unified')]]} bind:value={unified}/>
      <label class="check"><input type="checkbox" bind:checked={ignoreSpace}/>{t('Abaikan spasi','Ignore whitespace')}</label>
      <label class="check"><input type="checkbox" bind:checked={ignoreCase}/>{t('Abaikan kapital','Ignore case')}</label>
      <button class="secondary" onclick={()=>[input,other]=sample}>{t('Muat contoh','Load sample')}</button>
    </section>
  {/if}
</aside>
{/if}

<p class="statusline" aria-live="polite">
  {#if slug==='uuid-generator'}{ids.length} {version===0?'Nano ID':'UUID'} {t('dibuat dengan RNG kriptografis browser','generated with the browser\'s cryptographic RNG')}
  {:else if slug==='remove-duplicate-lines'}{#if extract}{lineCount(result ?? '')} {t('ditemukan','found')}{:else}{lineCount(input)} → {lineCount(result ?? '')} {t('baris','lines')}{/if}
  {:else if slug==='text-diff'}{#if input || other}+{tally.add} −{tally.del} {t('baris','lines')}{:else}{t('Tempel dua teks untuk dibandingkan','Paste two texts to compare')}{/if}
  {:else if slug==='base64' && fileTab}{fileName ? fileName+' · '+fileB64.length+' '+t('karakter','chars') : t('Pilih file untuk dienkode','Choose a file to encode')}
  {:else if slug==='word-counter'}{wordTotal} {t('kata','words')} · {Array.from(input).length} {t('karakter','characters')}
  {:else if slug==='case-converter'}{input.trim() ? input.trim().split(/\s+/u).length : 0} {t('kata','words')} · {Array.from(input).length} {t('karakter','characters')}
  {:else}{Array.from(input).length} → {Array.from(result ?? '').length} {t('karakter','characters')}{/if}
</p>

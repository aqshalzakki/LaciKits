<script lang="ts">
  import { onMount, tick, setContext } from 'svelte';
  import { goto, onNavigate, afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { House, Star, History, Settings, Menu, X, Sun, Moon, Search, Globe, LockKeyhole,
    FolderOpen, LayoutGrid, List, ChevronRight, ChevronDown, Check, PanelLeftClose, Shapes, SlidersHorizontal, RotateCcw, Download } from '@lucide/svelte';
  import { tools, categories, detect, host, topTools, byWeight, blurbs, aliases, categoryWords, type Tool } from '../../lib/catalog';
  import Seg from '../../lib/Seg.svelte';
  import Utility from '../../lib/Utility.svelte';
  import Colors from '../../lib/Colors.svelte';
  import TextTools from '../../lib/TextTools.svelte';
  import Workspace from '../../lib/Workspace.svelte';
  import JsonTool from '../../lib/JsonTool.svelte';
  import Spec from '../../lib/Spec.svelte';
  import Devices from '../../lib/Devices.svelte';
  import Timers from '../../lib/Timers.svelte';
  import Capture from '../../lib/Capture.svelte';
  import Studio from '../../lib/Studio.svelte';
  import Update from '../../lib/Update.svelte';
  import JobTray from '../../lib/JobTray.svelte';
  import '@fontsource-variable/dm-sans/index.css';
  import '../../lib/app.css';

  const parts = $derived(page.url.pathname.split('/').filter(Boolean));
  const lang = $derived(parts[0] === 'en' ? 'en' : 'id');
  const i = $derived(lang === 'en' ? 1 : 0);
  const t = (id: string, en: string) => i ? en : id;
  const section = $derived(parts[1] || '');
  const current = $derived(section === 'tools' ? tools.find(tool => tool.slug === parts[2]) : undefined);
  const category = $derived(section === 'category' ? tools.find(tool => tool.category === parts[2]) : undefined);
  const nav = $derived([
    {path:'', label:t('Beranda','Home'), icon:House},
    {path:'favorites', label:t('Favorit','Favorites'), icon:Star},
    {path:'recent', label:t('Terakhir dibuka','Recently opened'), icon:History}
  ]);
  const heading = $derived(current?.name[i] ?? category?.group[i] ?? nav.find(item => item.path === section)?.label ?? 'LaciKit');
  const url = (path = '') => '/' + lang + '/' + (path ? path + '/' : '');
  let favorites = $state<string[]>([]);
  let history = $state<string[]>([]);
  let temporary = $state(false);
  let list = $state(false);
  let dark = $state(false);
  let themePref = $state<'system'|'light'|'dark'>('system');
  let langPref = $state<'id'|'en'>('id');
  let viewPref = $state<'grid'|'list'>('grid');
  let navPref = $state<'open'|'collapsed'>('open');
  let drawer: HTMLDialogElement;
  let modal: HTMLDialogElement;
  let searchButton = $state<HTMLButtonElement>();
  let mode = $state<'settings'|'search'|'files'|'related'>('search');
  // The dialog body renders only while open, so prerendered pages do not carry every tool link.
  let modalOpen = $state(false);
  // Sidebar groups the user opened or closed; otherwise only the current tool's group is open.
  // Deriving the default keeps the prerendered sidebar identical to the hydrated one (no layout shift).
  let toggled = $state<Record<string, boolean>>({});
  let collapsed = $state(false);
  // Mobile: the tool inspector slides up as a sheet.
  let sheet = $state(false);
  let sheetButton = $state<HTMLButtonElement>();
  // Opening moves focus into the sheet; closing returns it to the toggle so it never drops to the page.
  async function setSheet(open: boolean) {
    sheet = open;
    await tick();
    if (open) document.querySelector<HTMLElement>('.tool .inspector')?.querySelector<HTMLElement>('input,select,textarea,button,a[href]')?.focus();
    else sheetButton?.focus();
  }
  let query = $state('');
  let selected = $state(0);
  let picker: HTMLInputElement;
  let incoming = $state.raw<File[]>([]);
  let passed = $state.raw<File[]>([]);
  let dragging = $state(false);
  // Installable app: the browser offers the prompt once; keep it for the settings button.
  let installPrompt = $state.raw<(Event & { prompt: () => Promise<unknown> }) | null>(null);
  let offlineReady = $state(false);
  // A result handed to the next tool stays in memory; any other way of leaving a tool drops it.
  let sending = false;
  setContext('send', (files: File[], slug: string) => { sending = true; passed = files; goto(url('tools/' + slug)); });
  let transition: ViewTransition | undefined;
  const suggestions = $derived.by(()=>{
    const kind=detect(incoming);
    if(kind==='pdf-merge') return tools.filter(tool=>tool.slug===kind || (incoming.length===1 && ['pdf-split','pdf-rotate'].includes(tool.slug)));
    if(incoming.length && incoming.every(file=>detect([file])==='image-compress'))
      return tools.filter(tool=>tool.slug==='images-to-pdf'||tool.slug==='image-convert'||(incoming.length===1 && tool.category==='images'));
    return tools.filter(tool=>tool.slug===kind);
  });
  const ordered = (ids: string[]) => ids.flatMap(id => tools.filter(tool => tool.slug === id));
  const shown = $derived(section === 'favorites' ? ordered(favorites) : section === 'recent' ? ordered(history)
    : tools.filter(tool => !category || tool.category === category.category)
      // Keep each category together so neighbouring cards share one icon style; the most useful lead each one.
      .toSorted((a, b) => categories.findIndex(c => c.category === a.category) - categories.findIndex(c => c.category === b.category) || byWeight(a, b)));
  const matches = $derived.by(() => {
    const key = query.trim().toLowerCase();
    const words = key.split(/\s+/).filter(Boolean);
    function rank(tool: Tool) {
      const names = tool.name.map(n => n.toLowerCase());
      if (names.includes(key)) return 0;
      // A word of the name starting with the query counts like the whole name starting with it; weight decides among those.
      if (names.some(n => (' ' + n).includes(' ' + key))) return 1;
      const hay = [...names,...tool.group,...tool.detail,tool.slug.replace(/-/g,' '),aliases[tool.slug] ?? '',categoryWords[tool.category] ?? ''].join(' ').toLowerCase();
      if (hay.includes(key)) return 2;
      // Every typed word must appear somewhere ("gabung pdf" finds Merge PDF).
      return words.length > 1 && words.every(w => hay.includes(w)) ? 2 : 3;
    }
    return tools.filter(tool => rank(tool) < 3).sort((a,b) => rank(a) - rank(b) || byWeight(a,b));
  });

  function save(key: string, value: string) {
    try { localStorage.setItem(key, value); } catch { temporary = true; }
  }
  function favorite(slug: string) {
    favorites = favorites.includes(slug) ? favorites.filter(s => s !== slug) : [...favorites, slug];
    save('favorites', JSON.stringify(favorites));
  }
  function applyTheme(pref: 'system'|'light'|'dark') {
    themePref = pref;
    dark = pref === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : pref === 'dark';
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    try { pref === 'system' ? localStorage.removeItem('theme') : localStorage.setItem('theme', pref); } catch { temporary = true; }
  }
  const theme = () => applyTheme(dark ? 'light' : 'dark');
  function setView(next: 'grid'|'list') { list = next === 'list'; save('view', next); }
  function setNav(next: 'open'|'collapsed') { collapsed = next === 'collapsed'; save('nav', next); }
  function clearFavorites() { favorites = []; save('favorites', '[]'); }
  function resetSettings() {
    try { ['theme','view','nav','language','favorites'].forEach(k => localStorage.removeItem(k)); } catch { temporary = true; }
    favorites = []; list = false; collapsed = false; viewPref = 'grid'; navPref = 'open'; applyTheme('system');
  }
  function switchLanguage() {
    const next = lang === 'en' ? 'id' : 'en';
    save('language', next);
    goto('/' + next + '/' + parts.slice(1).map(p => p + '/').join(''));
  }
  onMount(() => {
    navigator.serviceWorker?.ready.then(() => offlineReady = true);
    const root = document.documentElement;
    dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    root.dataset.theme = dark ? 'dark' : 'light';
    try {
      const pref = localStorage.getItem('theme'); themePref = pref === 'light' || pref === 'dark' ? pref : 'system';
      list = localStorage.getItem('view') === 'list';
      const stored = JSON.parse(localStorage.getItem('favorites') || '[]');
      if (Array.isArray(stored)) favorites = stored.filter(s => tools.some(tool => tool.slug === s));
      collapsed = localStorage.getItem('nav') === 'collapsed';
      if (!parts.length) {
        const preferred = localStorage.getItem('language') || navigator.languages.map(l => l.split('-')[0]).find(l => ['id','en'].includes(l));
        if (preferred === 'en') goto('/en/', {replaceState:true});
      }
    } catch { temporary = true; }
  });
  afterNavigate(async () => {
    document.documentElement.lang = lang;
    drawer?.close();
    modal?.close();
    sheet = false;
    if (!current) passed = [];
    const slug = current?.slug;
    try {
      const storage = await import('../../lib/history');
      history = await storage.recent(slug);
    } catch {
      temporary = true;
      if (slug) history = [slug,...history.filter(s => s !== slug)].slice(0,20);
    }
  });
  onNavigate(navigation => {
    if (current && !sending) passed = [];
    sending = false;
    if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    transition?.skipTransition();
    return new Promise<void>(resolve => {
      transition = document.startViewTransition(async () => {
        resolve();
        await navigation.complete;
      });
      // A transition aborted by a resize or a newer navigation is expected; keep it out of unhandled rejections.
      transition.ready.catch(() => {});
      transition.finished.catch(() => {});
    });
  });
  async function open(next: typeof mode) {
    drawer.close();
    mode = next;
    query = '';
    selected = 0;
    if (next === 'settings') { langPref = lang; viewPref = list ? 'list' : 'grid'; navPref = collapsed ? 'collapsed' : 'open'; }
    modalOpen = true;
    await tick();
    modal.showModal();
    modal.querySelector('input')?.focus();
  }
  function toggleNav() {
    if (!matchMedia('(min-width:1200px)').matches) return drawer.open ? drawer.close() : drawer.showModal();
    collapsed = !collapsed;
    save('nav', collapsed ? 'collapsed' : 'open');
  }
  function receive(files: FileList | null) {
    if (!files?.length || current) return;
    incoming = Array.from(files);
    open('files');
  }
  function keys(event: KeyboardEvent) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      if (event.target instanceof HTMLTextAreaElement || modal.open) return;
      event.preventDefault();
      if (document.activeElement === document.body) searchButton?.focus({preventScroll:true});
      open('search');
    }
    if (event.key === 'Escape' && sheet && !modal.open) setSheet(false);
    if (!modal.open || mode !== 'search' || !matches.length) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      selected = (selected + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length;
      tick().then(()=>modal.querySelector('.option.active')?.scrollIntoView({block:'nearest'}));
    }
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
      event.preventDefault();
      modal.close();
      goto(url('tools/' + matches[selected].slug));
    }
  }
</script>

<svelte:head>
  <title>{heading} · LaciKit</title>
  <meta name="description" content={current?.detail[i] ?? t('Alat sehari-hari langsung di browser kamu.', 'Everyday tools in your browser.')} />
</svelte:head>
<svelte:window onbeforeinstallprompt={e => { e.preventDefault(); installPrompt = e as unknown as typeof installPrompt }} onkeydown={keys} onpaste={e => receive(e.clipboardData?.files ?? null)}
  ondragover={e => {e.preventDefault(); dragging = !current && !!e.dataTransfer?.types.includes('Files')}}
  ondragleave={e => {if (!e.relatedTarget) dragging = false}}
  ondrop={e => {e.preventDefault(); dragging = false; receive(e.dataTransfer?.files ?? null)}} />

{#snippet brand()}
  <a class="brand" href={url()}><span class="logo"></span>LaciKit</a>
{/snippet}
{#snippet navigation()}
  <div class="row top">{@render brand()}
    <button class="collapse" aria-label={t('Ciutkan menu','Collapse sidebar')} onclick={toggleNav}><PanelLeftClose /></button></div>
  <button class="find" onclick={() => open('search')}><Search />{t('Cari alat','Search tools')}<kbd>Ctrl K</kbd></button>
  {#each nav as item}
    <a href={url(item.path)} class:active={section === item.path} onclick={() => drawer?.close()}>
      <item.icon />{item.label}
    </a>
  {/each}
  <small>{t('Alat','Tools')}</small>
  {#each categories as group}
    {@const members = tools.filter(tool => tool.category === group.category)}
    {@const top = topTools(group.category, 4)}
    {@const isOpen = toggled[group.category] ?? current?.category === group.category}
    <button class="group" class:active={category?.category === group.category} aria-expanded={isOpen}
      onclick={() => toggled = {...toggled, [group.category]: !isOpen}}>
      <group.icon class={group.category} />{group.group[i]}<span class="count">{members.length}</span>{#if isOpen}<ChevronDown />{:else}<ChevronRight />{/if}
    </button>
    {#if isOpen}
      <div class="members">
        {#each current?.category === group.category && !top.includes(current) ? [...top, current] : top as tool}<a href={url('tools/' + tool.slug)} class:active={current?.slug === tool.slug} aria-current={current?.slug === tool.slug ? 'page' : undefined} onclick={() => drawer?.close()}>{tool.name[i]}</a>{/each}
        <a class="all" href={url('category/' + group.category)} onclick={() => drawer?.close()}>{t('Semua','All')} {members.length} →</a>
      </div>
    {/if}
  {/each}
  <button class="settings" onclick={() => open('settings')}><Settings />{t('Pengaturan','Settings')}</button>
{/snippet}
{#snippet star(tool: Tool)}
  {@const active = favorites.includes(tool.slug)}
  <button class="star" class:gold={active} aria-label={t('Favorit','Favorite') + ' ' + tool.name[i]} aria-pressed={active} onclick={() => favorite(tool.slug)}><Star /></button>
{/snippet}
{#snippet card(tool: Tool, compact = false)}
  <article>
    <a href={url('tools/' + tool.slug)}>
      <span class={'badge ' + tool.category}><tool.icon /></span>
      <span>{tool.name[i]}{#if !compact}<small>{tool.detail[i]}</small>{/if}</span>
    </a>
    {@render star(tool)}
  </article>
{/snippet}

<aside class="sidebar" class:collapsed>{@render navigation()}</aside>
<dialog bind:this={drawer} class="drawer" aria-label={t('Menu','Menu')}>
  <button class="close" aria-label={t('Tutup','Close')} onclick={() => drawer.close()}><X /></button>
  <nav>{@render navigation()}</nav>
</dialog>
<div class="shell" class:collapsed class:tooling={!!current}>
  {#if current}
    <main class="tool" class:sheet>
      <div class="bar">
        <button class="mobile" class:shown={collapsed} aria-label="Menu" onclick={toggleNav}><Menu /></button>
        <span class={'badge ' + current.category}><current.icon /></span>
        <div class="title"><a href={url('category/' + current.category)}>{current.group[i]}</a><h1>{heading}</h1></div>
        {@render star(current)}
        <button class="related" onclick={() => open('related')}><Shapes /><span>{t('Terkait','Related')}</span></button>
        <button class="mobile" aria-label={t('Cari alat','Search tools')} onclick={() => open('search')}><Search /></button>
      </div>
      {#key current.slug}
        {@const kind = host(current)}
        {@const slug = current.base ?? current.slug}
        {@const preset = current.preset ?? {}}
        {#if kind === 'colors'}
          <Colors {slug} {t} />
        {:else if kind === 'utility'}
          <Utility {slug} {preset} {t} />
        {:else if kind.startsWith('spec/')}
          <Spec slug={current.slug} module={kind.slice(5)} detail={current.detail} files={passed} {t} />
        {:else if kind === 'studio'}
          <Studio {t} />
        {:else if kind === 'capture'}
          <Capture {slug} {t} />
        {:else if kind === 'timers'}
          <Timers {slug} {t} />
        {:else if kind === 'devices'}
          <Devices {slug} {t} />
        {:else if kind === 'json'}
          <JsonTool files={passed} {preset} {t} />
        {:else if kind === 'text'}
          <TextTools {slug} {preset} files={passed} {t} />
        {:else}
          <Workspace {slug} {preset} files={passed} {t} />
        {/if}
      {/key}
      <footer class="foot">
        {#if temporary}<span class="note" aria-live="polite">{t('Penyimpanan terbatas. Preferensi mungkin hanya tersimpan sementara.','Storage restricted. Preferences may be temporary.')}</span>{/if}
        <button class="sheet-toggle secondary" bind:this={sheetButton} aria-expanded={sheet} onclick={() => setSheet(!sheet)}><SlidersHorizontal />{sheet ? t('Tutup pengaturan','Close settings') : t('Pengaturan alat','Tool settings')}</button>
        <span class="note"><LockKeyhole />{t('Diproses di browser ini · tanpa unggahan','Runs in this browser · nothing uploaded')}</span>
      </footer>
    </main>
  {:else}
  <header>
    <button class="mobile" class:shown={collapsed} aria-label="Menu" onclick={toggleNav}><Menu /></button>
    {@render brand()}
    <button class="search" bind:this={searchButton} onclick={() => open('search')}><Search />{t('Cari alat...','Search tools...')}<kbd>Ctrl K</kbd></button>
    <button onclick={switchLanguage} aria-label={t('Ganti ke Inggris','Switch to Indonesian')}><Globe />{lang.toUpperCase()}</button>
    <button onclick={theme} aria-label={t('Ganti tema','Toggle theme')}>{#if dark}<Sun />{:else}<Moon />{/if}</button>
  </header>
  {#if temporary}<p role="status">{t('Penyimpanan terbatas. Preferensi mungkin hanya tersimpan sementara.','Storage restricted. Preferences may be temporary.')}</p>{/if}
  <main>
      {#if !section}
        <section class="hero" class:dragging>
          <div>
            <h1>{t('Semua alat dalam satu laci.','Everyday tools, one drawer.')}</h1>
            <p><LockKeyhole />{t('File diproses di browser kamu.','Files stay in your browser.')}</p>
            <div class="row"><button class="primary" onclick={() => picker.click()}><FolderOpen />{t('Pilih file','Choose files')}</button>
              <span>{t('atau seret ke sini','or drop here')}</span></div>
          </div>
          <img src="/laci.webp" alt="" />
        </section>
        {#if favorites.length}
          <h2><Star class="gold" />{nav[1].label}</h2>
          <div class="favorites">{#each ordered(favorites) as tool}{@render card(tool,true)}{/each}</div>
        {/if}
      {:else}
        <a href={url()} class="crumb">{nav[0].label}<ChevronRight />{heading}</a>
        {#if category}
          <section class={'cat-hero ' + category.category}>
            <span class="eyebrow"><b>{String(categories.findIndex(c => c.category === category.category) + 1).padStart(2,'0')}</b>{t('Kategori','Category')}</span>
            <h1>{category.group[i]}</h1>
            <p>{blurbs[category.category]?.[i]}</p>
            <div class="row"><b class="pill">{shown.length} {t('alat','tools')}</b><span><LockKeyhole />{t('Semua berjalan lokal','Everything runs locally')}</span></div>
            <category.icon class="watermark" aria-hidden="true" />
          </section>
          <div class="row heading"><h2>{t('Unggulan','Featured')}</h2></div>
          <div class="catalog">{#each topTools(category.category, 3) as tool (tool.slug)}{@render card(tool)}{/each}</div>
        {/if}
      {/if}
      <div class="row heading">
        <h2>{section && !category ? heading : t('Semua alat','All tools')}</h2><small>{shown.length} {t('alat','tools')}</small>
        <div class="switch">
          <button class:active={!list} aria-label="Grid" onclick={() => {list=false; save('view','grid')}}><LayoutGrid /></button>
          <button class:active={list} aria-label="List" onclick={() => {list=true; save('view','list')}}><List /></button>
        </div>
      </div>
      <div class="catalog" class:list>
        {#each shown as tool (tool.slug)}{@render card(tool)}
        {:else}<p>{t('Belum ada alat di sini.','No tools here yet.')} <a class="link" href={url()}>{nav[0].label}</a></p>{/each}
      </div>
  </main>
  {/if}
</div>
<JobTray {lang} {t} />
<Update {t} />
<input hidden type="file" multiple bind:this={picker} accept=".pdf,.json,.txt,.jpg,.jpeg,.png,.webp" onchange={() => {receive(picker.files); picker.value=''}} />
<dialog bind:this={modal} onclose={() => {incoming=[]; modalOpen=false}} aria-labelledby="modal-title">
  <button class="close" aria-label={t('Tutup','Close')} onclick={() => modal.close()}><X /></button>
  <h2 id="modal-title">{mode === 'search' ? t('Cari alat','Search tools') : mode === 'files' ? t('Buka dengan','Open with') : mode === 'related' ? t('Alat terkait','Related tools') : t('Pengaturan','Settings')}</h2>
  {#if modalOpen}
  {#if mode === 'search'}
    <input type="search" aria-label={t('Cari alat','Search tools')} bind:value={query} oninput={() => selected=0} placeholder="PDF, JSON, ..." />
    {#each matches as tool, index}
      <a class="option" class:active={index === selected} href={url('tools/' + tool.slug)} onclick={() => modal.close()}><tool.icon />{tool.name[i]}</a>
    {:else}<p>{t('Coba kata kunci lain.','Try another keyword.')}</p>{/each}
  {:else if mode === 'related'}
    {#each tools.filter(tool => tool.category === current?.category && tool !== current).sort(byWeight) as tool}
      <a class="option" href={url('tools/' + tool.slug)} onclick={() => modal.close()}><tool.icon />{tool.name[i]}</a>
    {/each}
  {:else if mode === 'settings'}
    <div class="settings-panel">
      <Seg legend={t('Tema','Theme')} options={[['system',t('Sistem','System')],['light',t('Terang','Light')],['dark',t('Gelap','Dark')]]} bind:value={themePref} change={() => applyTheme(themePref)} />
      <Seg legend={t('Bahasa','Language')} options={[['id','Indonesia'],['en','English']]} bind:value={langPref} change={() => langPref !== lang && switchLanguage()} />
      <Seg legend={t('Tampilan daftar alat','Tool list view')} options={[['grid',t('Kartu','Grid')],['list',t('Daftar','List')]]} bind:value={viewPref} change={() => setView(viewPref)} />
      <Seg legend={t('Menu samping (layar lebar)','Sidebar (wide screens)')} options={[['open',t('Terbuka','Open')],['collapsed',t('Ciut','Collapsed')]]} bind:value={navPref} change={() => setNav(navPref)} />
      <button class="option" onclick={async () => {
        try { await (await import('../../lib/history')).clearHistory() } catch { temporary=true }
        history=[];
      }} disabled={!history.length}><History />{t('Hapus riwayat','Clear history')}{#if history.length}<small>{history.length}</small>{/if}</button>
      <button class="option" onclick={clearFavorites} disabled={!favorites.length}><Star />{t('Hapus semua favorit','Clear favorites')}{#if favorites.length}<small>{favorites.length}</small>{/if}</button>
      <button class="option" onclick={resetSettings}><RotateCcw />{t('Setel ulang semua pengaturan','Reset all settings')}</button>
      {#if installPrompt}<button class="option" onclick={async () => { await installPrompt?.prompt(); installPrompt = null }}><Download />{t('Pasang sebagai aplikasi','Install as an app')}</button>{/if}
      {#if offlineReady}<p class="note"><Check />{t('Siap dipakai tanpa internet.','Ready to use without internet.')}</p>{/if}
      <p class="note"><LockKeyhole />{t('File dan teks kamu tidak pernah disimpan. Hanya pengaturan ini, daftar favorit, dan ID alat terakhir yang tersimpan di browser.','Your files and text are never stored. Only these settings, favorites and recent tool IDs stay in this browser.')}</p>
    </div>
  {:else}
    {#each incoming as file}<p>{file.name} · {Math.ceil(file.size/1024)} KB</p>{/each}
    {#each suggestions as suggestion}
      <a class="option active" href={url('tools/' + suggestion.slug)} onclick={() => {passed=incoming; modal.close()}}><suggestion.icon />{suggestion.name[i]}</a>
    {:else}<p>{t('Pilih gambar, teks, JSON, atau PDF.','Choose images, text, JSON or PDF.')}</p>{/each}
  {/if}
  {/if}
</dialog>

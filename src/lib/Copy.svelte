<script lang="ts">
  import { Copy, Check } from '@lucide/svelte';
  let {value,t,label='',text=''}: {value:string;t:(id:string,en:string)=>string;label?:string;text?:string}=$props();
  // Remembers which value the last attempt was for, so the button resets when the value changes.
  let last=$state('');
  let ok=$state(false);
  async function copy(){
    last=value;
    try { await navigator.clipboard.writeText(value); ok=true } catch { ok=false }
  }
</script>
<button class="secondary" disabled={!value} aria-label={label ? t('Salin','Copy')+' · '+label : undefined} onclick={copy}>
  {#if last===value && value}{#if ok}<Check />{t('Disalin','Copied')}{:else}{t('Salin manual','Copy manually')}{/if}
  {:else}<Copy />{text || t('Salin','Copy')}{/if}
</button>

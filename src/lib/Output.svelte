<script lang="ts">
  import { Copy } from '@lucide/svelte';
  let {value,t,label=''}: {value:string;t:(id:string,en:string)=>string;label?:string}=$props();
  let status=$state('');
  let last=$state('');
  async function copy(){
    last=value;
    try {
      await navigator.clipboard.writeText(value);
      status=t('Disalin','Copied');
    } catch {status=t('Salin secara manual','Copy manually')}
  }
</script>
<div class="panel output">
  <button class="secondary" disabled={!value} aria-label={label ? t('Salin','Copy')+' · '+label : undefined} onclick={copy}><Copy />{t('Salin','Copy')}</button>
  <pre>{value}</pre>
  <span role="status">{last===value ? status : ''}</span>
</div>

<script lang="ts">
  import JsonTree from './JsonTree.svelte';
  import { isBig, isObject } from './json-views';
  // depth: how many levels start open (Infinity for expand all).
  let {value,name,t,depth=0}: {value:any;name:string;t:(id:string,en:string)=>string;depth?:number}=$props();
  // svelte-ignore state_referenced_locally
  let open=$state(depth>0);
  const container=$derived(Array.isArray(value) || isObject(value));
  const entries=$derived(container ? (Array.isArray(value) ? value.map((v:any,i:number)=>[String(i),v]) : Object.entries(value)) : []);
  // shortcut: shows the first 500 children per node, add paging if people inspect bigger arrays.
  const limit=500;
  const scalar=(v:any)=>v===null?'null':typeof v==='string'?JSON.stringify(v):isBig(v)?v.toString():String(v);
</script>
{#if container}
  <details bind:open>
    <summary><code>{name}</code> {Array.isArray(value) ? '['+entries.length+']' : '{'+entries.length+'}'}</summary>
    {#if open}
      <ul class="json-tree">
        {#each entries.slice(0,limit) as [key,child]}<li><JsonTree value={child} name={key} {t} depth={depth-1}/></li>{/each}
        {#if entries.length>limit}<li>… {entries.length-limit} {t('lainnya','more')}</li>{/if}
      </ul>
    {/if}
  </details>
{:else}
  <span><code>{name}</code>: <code>{scalar(value)}</code></span>
{/if}

<style>
  .json-tree {list-style:none;margin:4px 0 4px 8px;padding-left:14px;border-left:1px solid var(--line)}
  summary {cursor:pointer}
  code {overflow-wrap:anywhere}
</style>

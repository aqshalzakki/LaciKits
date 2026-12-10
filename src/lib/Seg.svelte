<script lang="ts" generics="T">
  // Segmented control built from native radios: radiogroup semantics and arrow keys come free.
  let {legend,options,value=$bindable(),change}: {legend:string;options:readonly (readonly [T,string])[];value:T;change?:()=>void}=$props();
  const name=$props.id();
</script>
<fieldset class="seg">
  <legend>{legend}</legend>
  <div>
    {#each options as [v,label]}
      <label><input type="radio" {name} checked={value===v} onchange={()=>{value=v;change?.()}}/>{label}</label>
    {/each}
  </div>
</fieldset>

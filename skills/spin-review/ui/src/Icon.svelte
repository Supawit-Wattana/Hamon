<script lang="ts">
 import {glyphs} from './icons';
 let {name,size=16}:{name:string,size?:number}=$props();
</script>
<svg class="ov-icon" aria-hidden="true" data-lucide={name} viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d={glyphs[name]??glyphs['circle-help']}/></svg>

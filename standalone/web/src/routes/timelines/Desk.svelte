<script>
 import {api} from '#lib/api.js';
 const base='/api/timelines';
 let docs=$state([]), doc=$state(null), id=$state(0), revision=$state(0), current=$state(0);
 let busy=$state(false), error=$state(''), ready=$state(false), name=$state(''), search=$state(''), draft=$state(null), modal=$state();
 let filtered=$derived((doc?.items||[]).filter(x=>[x.title,x.notes,x.tags,x.owner,x.stage,x.status].join(' ').toLowerCase().includes(search.toLowerCase())));
 let zoom=$state(1);
 function year(s){return Number(s.match(/^-?\d+/)?.[0])}
 function point(s){const [y,m=1,d=1]=s.replace(/^-/,'').split('-');return year(s)+(Number(m)-1)/12+(Number(d)-1)/372}
 function display(s){const y=year(s);return (y<=0?1-y+' BC':y+' AD')+s.replace(/^-?\d+/,'')}
 let sorted=$derived([...filtered].sort((a,b)=>point(a.start)-point(b.start)));
 let lo=$derived(Math.floor(point(sorted[0]?.start||'1'))),hi=$derived(sorted.reduce((v,x)=>Math.max(v,year(x.end)+1),lo+1));
 const pos=s=>(point(s)-lo)*100/(hi-lo);

 async function run(fn){if(busy)return;busy=true;error='';try{await fn()}catch(e){error=e.message}finally{busy=false}}
 async function open(k,rev=''){
  const res=await api('GET',base+'/'+k+'?revision='+rev);id=k;doc=res.payload;revision=res.revision;current=res.current;search='';
 }
 async function refresh(k){docs=(await api('GET',base)).timelines;if(docs.length)await open(k||docs[0].id);else{doc=null;id=0} ready=true}
 run(()=>refresh());
 async function save(payload,create=false){
  const res=await api(create?'POST':'PUT',create?base:base+'/'+id,{revision:current,payload});
  if(modal.open)modal.close();name='';await refresh(res.id)
 }
 async function drop(){if(!confirm('Delete this timeline and all its revisions?'))return;await api('DELETE',base+'/'+id+'?revision='+current);await refresh()}
 function edit(x){error='';draft=x?{...x}:{id:crypto.randomUUID(),title:'',notes:'',tags:'',parent:'',start:'',end:'',color:'#158174'};modal.showModal()}
 function submit(){const items=doc.items.filter(x=>x.id!==draft.id);return save({...doc,items:[...items,draft]})}
 function remove(){if(confirm('Delete this event?'))return save({...doc,items:doc.items.filter(x=>x.id!==draft.id)})}
 function parent(x){return doc.items.find(v=>v.id===x.parent)}
 function rename(){const next=prompt('Timeline name',doc.name);if(next)run(()=>save({...doc,name:next}))}
 function printPage(){window.print()}
</script>
<div class="desk">
 <aside><h2>Timelines</h2><form onsubmit={e=>{e.preventDefault();run(()=>save({name,items:[],},true))}}>
 <label>Timeline name<input required maxlength="200" bind:value={name}/></label><button disabled={busy}>New timeline</button></form>
 <label class="import">Import JSON<input type="file" accept=".json" onchange={e=>{const file=e.target.files[0];e.target.value='';if(file)run(async()=>save(JSON.parse(await file.text()),true))}}/></label>
 {#each docs as v}<button class="pick" aria-pressed={id===v.id} disabled={busy} onclick={()=>run(()=>open(v.id))}>{v.name}</button>{/each}</aside>
 <section>{#if !ready&&!error}<p>Loading…</p>{/if}{#if error}<p role="alert">{error}</p>{/if}
 {#if doc}
 <div class="row"><h1>{doc.name}</h1><button disabled={busy||revision!==current} onclick={()=>edit()}>Add event</button></div>
 <div class="actions"><button class="quiet" disabled={busy||revision!==current} onclick={rename}>Rename</button>
 <button class="quiet" disabled={busy||revision<=1} onclick={()=>run(()=>open(id,revision-1))}>Earlier</button>v{revision} / {current}
 {#if revision!==current}<button onclick={()=>run(()=>open(id))}>Latest</button><button onclick={()=>run(()=>save(doc))}>Restore as new version</button>{/if}
 <a href={base+'/'+id+'/export?revision='+revision} download>Export JSON</a><button class="quiet" onclick={printPage}>Print</button><button class="quiet" disabled={busy||revision!==current} onclick={()=>run(drop)}>Delete timeline</button></div>
 <div class="row"><input type="search" placeholder="Search titles, tags or notes" aria-label="Search" bind:value={search}/><small>{filtered.length} of {doc.items.length}</small></div>
 {#if filtered.length}<div class="row"><label>Zoom<input type="range" min="1" max="8" bind:value={zoom}/></label></div>
 <div class="board"><div style:width={zoom*100+'%'}><div class="axis">{#each [0,0.5,1] as fraction}<b>{display(String(Math.round(lo+fraction*(hi-lo))))}</b>{/each}</div>
 {#each sorted as x}<div class="track" style:--stripe={x.color||'#158174'}>
 <button class="tile" disabled={busy||revision!==current} style:margin-left={Math.min(pos(x.start),52)+'%'} onclick={()=>edit(x)}>
 <small>{display(x.start)} → {display(x.end)}</small><b>{x.title}</b>{#if parent(x)}<span>↳ {parent(x).title}</span>{/if}<small>{x.tags}</small>{x.notes}</button>
 <div class="duration" style:margin-left={pos(x.start)+'%'} style:width={Math.max(0,pos(x.end)-pos(x.start))+'%'}></div></div>{/each}</div></div>{:else}<p>{doc.items.length?'No matches.':'Add a event to get started.'}</p>{/if}
 {:else if ready}<h1>Your first timeline</h1><p>Name a timeline, then place dated events on its axis. Select an event to edit it.</p>{/if}</section>
 <dialog bind:this={modal} aria-label="Edit event">{#if draft}<form onsubmit={e=>{e.preventDefault();run(submit)}}>
 <h2>{doc.items.some(x=>x.id===draft.id)?'Edit':'Add'} event</h2>{#if error}<p role="alert">{error}</p>{/if}
 <label>Title<input required maxlength="500" bind:value={draft.title}/></label>
 <small>Year, year-month or year-month-day. 0 = 1 BC, −1 = 2 BC. Range: −19999 to 3000.</small>
 <label>Start<input required placeholder="-43" bind:value={draft.start}/></label><label>End<input required placeholder="2026-05-18" bind:value={draft.end}/></label><label>Color<input type="color" bind:value={draft.color}/></label>
 <label>Parent event<select bind:value={draft.parent}><option value="">None</option>{#each doc.items.filter(x=>x.id!==draft.id) as x}<option value={x.id}>{x.title}</option>{/each}</select></label>
 <label>Tags<input bind:value={draft.tags}/></label><label>Notes<textarea rows="4" bind:value={draft.notes}></textarea></label>
 <div class="actions"><button disabled={busy}>Save</button><button class="quiet" type="button" onclick={()=>modal.close()}>Cancel</button>
 {#if doc.items.some(x=>x.id===draft.id)}<button type="button" class="quiet" onclick={()=>{draft={...draft,id:crypto.randomUUID(),title:draft.title+' copy'}}}>Duplicate</button><button type="button" class="quiet" onclick={()=>run(remove)}>Delete</button>{/if}</div>
 </form>{/if}</dialog>
</div>

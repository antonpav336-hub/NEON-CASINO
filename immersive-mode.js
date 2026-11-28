/* NEON immersive game screens + server-result slot effects.
   Deliberately uses delegated click events, not a document-wide MutationObserver. */
(()=>{'use strict';
 const $=id=>document.getElementById(id);
 const panels=['crashPanel','minesPanel','plinkoPanel','ladderPanel','blackjackPanel','roulettePanel','instantGamesPanel','casesPanel','neonSlotsPanel'];
 const visible=el=>!!el&&!el.classList.contains('hidden')&&getComputedStyle(el).display!=='none';
 let activeId=null;
 function syncScreens(){
  const active=panels.map(id=>$(id)).find(visible);
  document.body.classList.toggle('neon-immersive-open',!!active);
  panels.forEach(id=>$(id)?.classList.toggle('neon-immersive',!!active&&active.id===id));
  activeId=active?.id||null;
 }
 document.addEventListener('click',()=>requestAnimationFrame(syncScreens),false);
 document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||!activeId)return;
  const panel=$(activeId),close=panel?.querySelector('[data-close-extended],.crash-close,#closeInstantGames');
  if(close){e.preventDefault();close.click();requestAnimationFrame(syncScreens);}
 });
 window.addEventListener('pageshow',syncScreens);
 syncScreens();

 const G=window.NEONGames,A=window.NEONGames912,grid=$('neonSlotGrid');
 const reduced=()=>!!(G?.reduced?.()||document.body.classList.contains('reduce-motion')||window.matchMedia('(prefers-reduced-motion: reduce)').matches);
 function startReels(){
  if(!grid)return;
  grid.classList.add('is-spinning','slot-reels-running');
  grid.querySelectorAll('.slot-symbol').forEach((cell,i)=>{
   cell.classList.remove('slot-land','slot-hit','slot-win');
   cell.style.setProperty('--reel-delay',((i%6)*85)+'ms');
  });
  const status=$('slotStatus');if(status)status.textContent='БАРАБАНЫ ВРАЩАЮТСЯ · ОЖИДАЕМ РЕЗУЛЬТАТ СЕРВЕРА';
 }
 function landReels(){
  if(!grid)return;
  grid.classList.remove('slot-reels-running','is-spinning');
  grid.classList.add('slot-result-land');
  [...grid.children].forEach((cell,i)=>{
   cell.classList.remove('slot-land');
   cell.style.setProperty('--land-delay',((i%6)*75+Math.floor(i/6)*24)+'ms');
   if(!reduced()){void cell.offsetWidth;cell.classList.add('slot-land');}
  });
 }
 function coordsOf(group){
  const source=group?.winning_cells||group?.cells||group?.positions||group?.matches;
  if(!Array.isArray(source))return [];
  const out=[];
  for(const p of source){
   if(Array.isArray(p)&&p.length>=2&&Number.isInteger(+p[0])&&Number.isInteger(+p[1]))out.push([+p[0],+p[1]]);
   else if(p&&Number.isInteger(+p.row)&&Number.isInteger(+(p.column??p.col)))out.push([+p.row,+(p.column??p.col)]);
   else if(p&&Number.isInteger(+p.index))out.push([Math.floor(+p.index/6),+p.index%6]);
  }
  return out.filter(([r,c])=>r>=0&&r<6&&c>=0&&c<6);
 }
 function addWinOverlay(result){
  if(!grid)return;
  grid.querySelectorAll('.slot-symbol').forEach(c=>c.classList.remove('slot-win','slot-hit'));
  grid.querySelector('.slot-win-svg')?.remove();
  const cascades=Array.isArray(result?.cascades)?result.cascades:[];
  const host=$('slotCascadeTimeline');if(host)host.replaceChildren();
  cascades.forEach((cascade,index)=>{
   coordsOf(cascade).forEach(([r,c])=>grid.children[r*6+c]?.classList.add('slot-win'));
   if(!host)return;
   const item=document.createElement('div');item.className='slot-cascade-step';
   const title=document.createElement('b');title.textContent='КАСКАД '+(cascade.index??index+1);
   const meta=document.createElement('span'),parts=[];
   if(cascade.symbol)parts.push(String(cascade.symbol).toUpperCase());
   if(cascade.count!=null)parts.push(String(cascade.count)+' символов');
   if(cascade.multiplier!=null)parts.push('×'+cascade.multiplier);
   if(cascade.payout_kopecks!=null)parts.push(G?.format?G.format(cascade.payout_kopecks)+' ₽':String(cascade.payout_kopecks));
   if(cascade.win_kopecks!=null)parts.push(G?.format?G.format(cascade.win_kopecks)+' ₽':String(cascade.win_kopecks));
   meta.textContent=parts.join(' · ')||'Сервер подтвердил совпадение';
   item.append(title,meta);host.append(item);
  });
  const lines=Array.isArray(result?.winning_lines)?result.winning_lines:[];
  if(lines.length&&grid.clientWidth){
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
   svg.setAttribute('viewBox','0 0 600 600');svg.setAttribute('preserveAspectRatio','none');svg.classList.add('slot-win-svg');svg.setAttribute('aria-hidden','true');
   lines.forEach(line=>{
    const cells=coordsOf({cells:line.cells||line.positions||line.path});
    if(cells.length<2)return;
    const points=cells.map(([r,c])=>((c+.5)*100)+','+((r+.5)*100)).join(' ');
    const poly=document.createElementNS('http://www.w3.org/2000/svg','polyline');
    poly.setAttribute('points',points);poly.setAttribute('fill','none');poly.setAttribute('stroke','#ffe27a');poly.setAttribute('stroke-width','5');poly.setAttribute('stroke-linecap','round');poly.setAttribute('stroke-linejoin','round');poly.classList.add('slot-win-line');svg.append(poly);
   });
   grid.append(svg);
  }
  if(host&&!cascades.length){const empty=document.createElement('div');empty.className='slot-cascade-step';empty.textContent='Каскадов не было — спин завершён.';host.append(empty);}
 }
 function showWin(result){
  const box=$('slotResult');if(!box)return;
  const payout=Number(result?.payout_kopecks||0),bet=Number(result?.bet_kopecks||0);
  box.classList.toggle('slot-win-result',payout>bet);box.classList.toggle('slot-no-win',payout<=bet);
  box.querySelector('.slot-result-headline')?.remove();
  const title=document.createElement('strong');title.className='slot-result-headline';
  title.textContent=payout>bet?'✦ ВЫИГРЫШ · +'+(G?.format?G.format(payout-bet):String(payout-bet))+' ₽':'СПИН ЗАВЕРШЁН';
  box.prepend(title);
  if(payout>bet&&!reduced()&&box.animate)box.animate([{filter:'brightness(1)',transform:'scale(1)'},{filter:'brightness(1.8)',transform:'scale(1.012)'},{filter:'brightness(1)',transform:'scale(1)'}],{duration:850,easing:'ease-out'});
 }
 if(A?.NeonSlots&&typeof A.NeonSlots.spin==='function'){
  const original=A.NeonSlots.spin.bind(A.NeonSlots);
  A.NeonSlots.spin=async bet=>{
   startReels();
   try{
    const result=await original(bet);
    landReels();
    requestAnimationFrame(()=>{addWinOverlay(result);showWin(result);});
    return result;
   }catch(error){grid?.classList.remove('is-spinning','slot-reels-running');throw error;}
  };
 }
 // Observe only symbol insertions. Class/style updates do not retrigger childList.
 if(grid){
  const gridObserver=new MutationObserver(()=>{
   if(reduced())return;
   [...grid.children].forEach((cell,i)=>{
    if(!cell.classList.contains('slot-symbol'))return;
    cell.style.setProperty('--land-delay',((i%6)*62)+'ms');cell.classList.add('slot-land');
   });
  });
  gridObserver.observe(grid,{childList:true});
 }
 try{if(localStorage.getItem('neon_reduce_motion')==='true')document.body.classList.add('reduce-motion');}catch(_){}
 window.addEventListener('storage',e=>{if(e.key==='neon_reduce_motion')document.body.classList.toggle('reduce-motion',e.newValue==='true');});
})();
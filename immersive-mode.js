/* NEON IMMERSIVE + slot presentation layer.
   This file only animates server-returned results. It never generates outcomes. */
(()=>{'use strict';
 const $=id=>document.getElementById(id);
 const panels=['crashPanel','minesPanel','plinkoPanel','ladderPanel','blackjackPanel','roulettePanel','instantGamesPanel','casesPanel','neonSlotsPanel','profileScreen'];
 const visible=el=>!!el&&!el.classList.contains('hidden')&&getComputedStyle(el).display!=='none';
 let activeId=null;
 function syncImmersive(){
  const active=panels.map(id=>$(id)).find(visible);
  document.body.classList.toggle('neon-immersive-open',!!active);
  if(active){if(!active.classList.contains('neon-immersive'))active.classList.add('neon-immersive');activeId=active.id;}
  else activeId=null;
 }
 const observer=new MutationObserver(syncImmersive);
 observer.observe(document.body,{subtree:true,attributes:true,attributeFilter:['class','style']});
 syncImmersive();
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&activeId){
   const panel=$(activeId),close=panel?.querySelector('[data-close-extended],.crash-close,#closeInstantGames');
   if(close){e.preventDefault();close.click();}
  }
 });
 window.addEventListener('popstate',()=>{if(activeId){const panel=$(activeId),close=panel?.querySelector('[data-close-extended],.crash-close,#closeInstantGames');close?.click();}});
 document.addEventListener('click',e=>{
  const launch=e.target.closest('[data-open-cases],[data-open-neon-slots],[data-open-instant-game],.crash-launch,.mines-launch,.plinko-launch,.ladder-launch,.blackjack-launch,.roulette-launch');
  if(launch&&!history.state?.neonGame){history.pushState({neonGame:true},'','#play');}
 },true);
 document.addEventListener('click',e=>{
  if(e.target.closest('[data-close-extended],#closeInstantGames,.crash-close')){if(history.state?.neonGame)history.back();}
 },true);

 const G=window.NEONGames,A=window.NEONGames912;
 const grid=$('neonSlotGrid');
 let reelTimer=null,lastServerResult=null;
 const reduced=()=>G?.reduced?.()||matchMedia('(prefers-reduced-motion: reduce)').matches;
 const symbols={crystal:'◇',bolt:'ϟ',crown:'♛',gem:'◆',wild:'✦',x2:'×2',x5:'×5'};
 function startReels(){
  if(!grid)return;
  grid.classList.add('is-spinning','slot-reels-running');
  grid.querySelectorAll('.slot-symbol').forEach((cell,i)=>{
   cell.classList.remove('slot-land','slot-hit','slot-win');
   cell.style.setProperty('--reel-delay',((i%6)*85)+'ms');
  });
  $('slotStatus')&&($('slotStatus').textContent='БАРАБАНЫ ВРАЩАЮТСЯ · ОЖИДАЕМ РЕЗУЛЬТАТ СЕРВЕРА');
 }
 function landReels(result){
  if(!grid)return;
  grid.classList.remove('slot-reels-running');
  grid.classList.add('slot-result-land');
  [...grid.children].forEach((cell,i)=>{
   cell.classList.remove('slot-land');cell.style.setProperty('--land-delay',((i%6)*75+(Math.floor(i/6))*24)+'ms');
   void cell.offsetWidth;cell.classList.add('slot-land');
  });
  lastServerResult=result;
 }
 function coordsOf(cascade){
  const source=cascade?.winning_cells||cascade?.cells||cascade?.positions||cascade?.matches;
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
   const cells=coordsOf(cascade);
   cells.forEach(([r,c])=>grid.children[r*6+c]?.classList.add('slot-win'));
   if(host){
    const item=document.createElement('div');item.className='slot-cascade-step';
    const title=document.createElement('b');title.textContent='КАСКАД '+(cascade.index??index+1);
    const meta=document.createElement('span');
    const parts=[];
    if(cascade.symbol)parts.push(String(cascade.symbol).toUpperCase());
    if(cascade.count!=null)parts.push(String(cascade.count)+' символов');
    if(cascade.multiplier!=null)parts.push('×'+cascade.multiplier);
    if(cascade.payout_kopecks!=null)parts.push(G.format(cascade.payout_kopecks)+' ₽');
    if(cascade.win_kopecks!=null)parts.push(G.format(cascade.win_kopecks)+' ₽');
    meta.textContent=parts.join(' · ')||'Сервер подтвердил совпадение';
    item.append(title,meta);host.append(item);
   }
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
  const resultBox=$('slotResult');if(!resultBox)return;
  const payout=Number(result?.payout_kopecks||0),bet=Number(result?.bet_kopecks||0);
  resultBox.classList.toggle('slot-win-result',payout>bet);
  resultBox.classList.toggle('slot-no-win',payout<=bet);
  const title=document.createElement('strong');title.className='slot-result-headline';
  title.textContent=payout>bet?'✦ ВЫИГРЫШ · +'+G.format(payout-bet)+' ₽':'СПИН ЗАВЕРШЁН';
  resultBox.prepend(title);
  if(payout>bet&&!reduced()){
   resultBox.animate([{filter:'brightness(1)',transform:'scale(1)'},{filter:'brightness(1.8)',transform:'scale(1.012)'},{filter:'brightness(1)',transform:'scale(1)'}],{duration:850,easing:'ease-out'});
  }
 }
 if(A?.NeonSlots){
  const original=A.NeonSlots.spin.bind(A.NeonSlots);
  A.NeonSlots.spin=async bet=>{
   startReels();
   try{
    const result=await original(bet);
    landReels(result);
    requestAnimationFrame(()=>{addWinOverlay(result);showWin(result);});
    return result;
   }catch(error){grid?.classList.remove('is-spinning','slot-reels-running');throw error;}
  };
 }
 // Animate each final server-rendered symbol as it enters its cell.
 if(grid){
  const gridObserver=new MutationObserver(()=>{
   if(!grid.children.length)return;
   [...grid.children].forEach((cell,i)=>{
    if(!cell.classList.contains('slot-symbol'))return;
    if(reduced()){cell.classList.add('slot-land');return;}
    cell.style.setProperty('--land-delay',((i%6)*62)+'ms');
    cell.classList.add('slot-land');
   });
  });
  gridObserver.observe(grid,{childList:true});
 }
 // Respect the profile's persistent motion setting in addition to OS preference.
 if(localStorage.getItem('neon_reduce_motion')==='true')document.body.classList.add('reduce-motion');
 window.addEventListener('storage',e=>{if(e.key==='neon_reduce_motion')document.body.classList.toggle('reduce-motion',e.newValue==='true');});
})();

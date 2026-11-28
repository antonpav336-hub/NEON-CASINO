/* Cases + NEON SLOTS UI. Server owns every prize, grid, cascade and wallet mutation. */
(()=>{'use strict';
 const G=window.NEONGames,A=window.NEONGames912;if(!G||!A)return;
 const $=id=>document.getElementById(id);
 const money=k=>G.format(k)+' ₽';
 const closeOthers=()=>['crashPanel','minesPanel','ladderPanel','blackjackPanel','roulettePanel','plinkoPanel','instantGamesPanel','profileScreen'].forEach(id=>$(id)?.classList.add('hidden'));
 const refresh=async()=>{const w=await G.request('/v1/casino/wallet');const v=money(w.balance_kopecks);if($('balance'))$('balance').textContent=v;['casesBalance','slotsBalance'].forEach(id=>{if($(id))$(id).textContent=v;});};
 const openPanel=async id=>{closeOthers();$('casesPanel').classList.add('hidden');$('neonSlotsPanel').classList.add('hidden');$(id).classList.remove('hidden');document.body.classList.add('game-open');$('quickDock')?.classList.add('hidden');await refresh();$(id).scrollIntoView({behavior:G.reduced()?'auto':'smooth',block:'start'});};
 document.querySelectorAll('[data-close-extended]').forEach(b=>b.addEventListener('click',()=>{$('casesPanel').classList.add('hidden');$('neonSlotsPanel').classList.add('hidden');document.body.classList.remove('game-open');$('quickDock')?.classList.remove('hidden');$('games')?.scrollIntoView({behavior:'smooth',block:'start'});}));
 let catalog=[],selectedCase='neon',caseBusy=false,slotBusy=false;
 const caseNames={neon:'NEON CASE',cyber:'CYBER CASE',quantum:'QUANTUM CASE'};
 async function loadCases(){
  const host=$('caseCatalog');host.innerHTML='<p>Загружаем серверный каталог…</p>';
  try{const data=await A.Cases.catalog();catalog=data.items||[];host.replaceChildren();
   catalog.forEach(item=>{const card=document.createElement('button');card.type='button';card.className='case-option'+(item.id===selectedCase?' active':'');card.dataset.caseId=item.id;
    const title=document.createElement('b');title.textContent=caseNames[item.id]||item.id.toUpperCase();
    const price=document.createElement('strong');price.textContent=money(item.price_kopecks);
    const odds=document.createElement('small');odds.textContent=item.prizes.map(p=>Math.round(p.chance*10000)/100+'%').join(' · ');
    const prizes=document.createElement('span');prizes.textContent=item.prizes.map(p=>'T'+p.tier+' '+money(p.payout_kopecks)).join('  /  ');
    card.append(title,price,odds,prizes);card.addEventListener('click',()=>{selectedCase=item.id;host.querySelectorAll('.case-option').forEach(x=>x.classList.toggle('active',x===card));updateCasePrice();});host.append(card);
   });updateCasePrice();$('caseOpen').disabled=!catalog.length;
  }catch(e){host.textContent='Не удалось загрузить каталог: '+e.message;}
 }
 function updateCasePrice(){const item=catalog.find(x=>x.id===selectedCase);const q=Number($('caseQuantity').value||1);$('caseOpen').textContent=item?'ОТКРЫТЬ · '+money(item.price_kopecks*q):'ОТКРЫТЬ КЕЙС';}
 $('caseQuantity').addEventListener('change',updateCasePrice);
 $('caseOpen').addEventListener('click',async()=>{if(caseBusy)return;const item=catalog.find(x=>x.id===selectedCase);if(!item)return;caseBusy=true;$('caseOpen').disabled=true;$('caseResult').textContent='Сервер выбирает призы и проводит транзакцию…';
  try{const result=await A.Cases.open(selectedCase,Number($('caseQuantity').value));$('caseResult').replaceChildren();const title=document.createElement('strong');title.textContent='ОТКРЫТИЕ ЗАВЕРШЕНО · '+money(result.payout_kopecks);$('caseResult').append(title);result.prizes.forEach((p,i)=>{const line=document.createElement('span');line.textContent='Кейс '+(i+1)+' · Уровень '+p.tier+' · '+money(p.payout_kopecks);$('caseResult').append(line);});await refresh();G.sound('win');}
  catch(e){$('caseResult').textContent=e.message||'Ошибка открытия кейса.';}finally{caseBusy=false;$('caseOpen').disabled=false;updateCasePrice();}
 });
 document.querySelector('[data-open-cases]')?.addEventListener('click',async()=>{await openPanel('casesPanel');await loadCases();});
 const symbols={crystal:'◇',bolt:'ϟ',crown:'♛',gem:'💎',wild:'✦',x2:'×2',x5:'×5'};
 function renderGrid(grid){const host=$('neonSlotGrid');host.replaceChildren();(grid||[]).forEach((row,y)=>row.forEach((id,x)=>{const cell=document.createElement('div');cell.className='slot-symbol slot-'+id;cell.textContent=symbols[id]||'◇';cell.setAttribute('aria-label',id);cell.style.animationDelay=((x+y)%8)*35+'ms';host.append(cell);}));}
 renderGrid(Array.from({length:6},()=>Array(6).fill('crystal')));
 $('neonSlotSpin').addEventListener('click',async()=>{if(slotBusy)return;const amount=Number($('slotBet').value),bet=Math.round(amount*100);if(!Number.isFinite(amount)||amount<.01||amount>G.MAX_RUB||!Number.isSafeInteger(bet)){$('slotResult').textContent='Ставка от 0,01 до 1 000 000 000 виртуальных ₽.';return;}
  slotBusy=true;$('neonSlotSpin').disabled=true;$('slotStatus').textContent='СЕРВЕР РАССЧИТЫВАЕТ СПИН И КАСКАДЫ…';$('slotResult').textContent='Не закрывай страницу до получения ответа сервера.';
  try{const result=await A.NeonSlots.spin(bet);renderGrid(result.grid);$('slotStatus').textContent='КАСКАДОВ: '+result.cascades.length+' · '+(result.win?'ВЫИГРЫШ':'СПИН ЗАВЕРШЁН');$('slotResult').textContent='Ставка '+money(result.bet_kopecks)+' · Выплата '+money(result.payout_kopecks)+' · '+result.cascades.map(c=>'Каскад '+c.index+' ×'+c.multiplier).join(' / ');$('neonSlotGrid').classList.remove('is-spinning');void $('neonSlotGrid').offsetWidth;$('neonSlotGrid').classList.add('is-spinning');await refresh();G.sound(result.win?'win':'chip');}
  catch(e){$('slotStatus').textContent='ОШИБКА СПИНА';$('slotResult').textContent=e.message||'Не удалось выполнить спин.';}finally{slotBusy=false;$('neonSlotSpin').disabled=false;}
 });
 document.querySelector('[data-open-neon-slots]')?.addEventListener('click',()=>openPanel('neonSlotsPanel'));
})();

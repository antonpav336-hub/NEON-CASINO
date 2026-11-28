/* NEON CASINO games core. Server responses are authoritative; this module never rolls outcomes. */
(()=>{'use strict';
 const API_BASE='https://neon-wallet-api-rpkc.onrender.com',MAX_RUB=1_000_000_000,MAX_KOPECKS=100_000_000_000;
 const locks=new Map(),pending=new Map();
 const token=()=>localStorage.getItem('neon_access_token')||'';
 const key=()=>('ng-'+(crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+'-'+Math.random().toString(36).slice(2))).replace(/_/g,'-');
 const reduced=()=>localStorage.getItem('neon_reduce_motion')==='true'||matchMedia('(prefers-reduced-motion: reduce)').matches;
 const sound=(kind,meta)=>{if(localStorage.getItem('neon_sound')!=='false')window.NEONSound?.play(kind,meta)};
 const lock=(name)=>{if(locks.get(name))throw new Error('Действие уже выполняется. Подожди завершения анимации.');locks.set(name,true);return()=>locks.delete(name)};
 const amountToKopecks=value=>{const n=Number(value);if(!Number.isFinite(n)||n<=0||n>MAX_RUB)throw new RangeError('Ставка должна быть от 0,01 до 1 000 000 000 виртуальных кредитов');const k=Math.round(n*100);if(!Number.isSafeInteger(k)||k>MAX_KOPECKS)throw new RangeError('Сумма превышает допустимый предел');return k};
 const format=kopecks=>(Number(kopecks||0)/100).toLocaleString('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2});
 async function request(path,{method='GET',body,signal,timeout=60000,idempotent=false}={}){
  const headers={'Content-Type':'application/json'};if(token())headers.Authorization='Bearer '+token();
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);if(signal)signal.addEventListener('abort',()=>controller.abort(),{once:true});
  const payload=body===undefined?undefined:JSON.stringify(body);let response;
  try{
   try{response=await fetch(API_BASE+path,{method,headers,body:payload,signal:controller.signal})}
   catch(error){if(!idempotent||!payload||controller.signal.aborted)throw error;response=await fetch(API_BASE+path,{method,headers,body:payload,signal:controller.signal})}
   const data=await response.json().catch(()=>({}));
   if(!response.ok){const e=new Error(data.detail||'Ошибка сервера ('+response.status+')');e.status=response.status;e.data=data;throw e}
   return data;
  }finally{clearTimeout(timer)}
 }
 async function action(name,path,body,{idempotent=false,animateMs=0}={}){
  const release=lock(name);
  try{const data=await request(path,{method:'POST',body,idempotent});if(animateMs&&!reduced())await new Promise(r=>setTimeout(r,animateMs));return data}
  finally{release()}
 }
 async function restore(){
  if(!token())return {};
  const paths={crash:'/v1/casino/crash-active',mines:'/v1/casino/mines-active',ladder:'/v1/casino/ladder-active',blackjack:'/v1/casino/blackjack-active'};
  const pairs=await Promise.all(Object.entries(paths).map(async([name,path])=>{try{return[name,await request(path,{timeout:35000})]}catch(e){if(e.status===404||e.status===204)return[name,null];return[name,{error:e.message}]}}));
  return Object.fromEntries(pairs);
 }
 function animateNumber(el,target,duration=450){if(!el)return;const from=Number(el.dataset.value||0),to=Number(target);el.dataset.value=String(to);if(reduced()){el.textContent=format(to);return}const start=performance.now();const tick=t=>{const p=Math.min(1,(t-start)/duration),e=1-Math.pow(1-p,3);el.textContent=format(from+(to-from)*e);if(p<1)requestAnimationFrame(tick)};requestAnimationFrame(tick)}
 class BetDock{
  constructor(root,{input='#betAmount',onBet}={}){this.root=typeof root==='string'?document.querySelector(root):root;this.input=this.root?.querySelector(input)||document.querySelector(input);this.onBet=onBet;this.busy=false;this.bind()}
  get rub(){return Number(this.input?.value||0)}
  set rub(v){if(this.input)this.input.value=String(Math.min(MAX_RUB,Math.max(.01,Number(v)||.01)))}
  bind(){if(!this.root)return;this.root.addEventListener('click',e=>{const b=e.target.closest('[data-bet-op]');if(!b)return;const op=b.dataset.betOp,v=this.rub;if(op==='half')this.rub=v/2;else if(op==='double')this.rub=v*2;else if(op==='min')this.rub=.01;else if(op==='max')this.rub=MAX_RUB;else if(op.startsWith('+'))this.rub=v+Number(op.slice(1));sound('chip')});}
  async submit(...args){if(this.busy||!this.onBet)return;this.busy=true;try{return await this.onBet(amountToKopecks(this.rub),...args)}finally{this.busy=false}}
 }
 window.NEONGames={API_BASE,MAX_RUB,MAX_KOPECKS,key,request,action,restore,amountToKopecks,format,animateNumber,BetDock,sound,reduced,lock,isLocked:name=>!!locks.get(name),pending};
})();
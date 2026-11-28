/* NEON FX Engine · visual-only; never calculates game outcomes */
(()=>{'use strict';
 const reduced=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches||localStorage.getItem('neon_reduce_motion')==='true';
 const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 function haptic(kind='tap'){if(reduced()||!('vibrate'in navigator))return;const p={tap:8,win:[18,24,18],loss:[35,20,35],impact:24};try{navigator.vibrate(p[kind]||p.tap)}catch(_){}}
 function burst(x,y,opts={}){if(reduced())return;const count=clamp(opts.count||18,1,50),colors=opts.colors||['#00F0FF','#7B61FF','#00E676','#FFB800'];const layer=document.createElement('div');layer.className='neon-fx-layer';layer.setAttribute('aria-hidden','true');layer.style.left=x+'px';layer.style.top=y+'px';document.body.appendChild(layer);
  for(let i=0;i<count;i++){const p=document.createElement('i'),a=Math.PI*2*i/count+(Math.random()-.5)*.4,d=24+Math.random()*(opts.distance||76);p.style.setProperty('--dx',Math.cos(a)*d+'px');p.style.setProperty('--dy',Math.sin(a)*d+'px');p.style.setProperty('--hue',colors[i%colors.length]);p.style.setProperty('--size',(3+Math.random()*4)+'px');layer.appendChild(p)}
  setTimeout(()=>layer.remove(),850);
 }
 function shake(target=document.body,intensity=1){if(reduced())return;target.classList.remove('fx-shake');target.style.setProperty('--shake',clamp(intensity,0,2));void target.offsetWidth;target.classList.add('fx-shake');setTimeout(()=>target.classList.remove('fx-shake'),420)}
 function count(element,to,{duration=520,format=v=>Math.round(v).toLocaleString('ru-RU')}={}){if(!element)return;const from=Number(element.dataset.countValue||String(element.textContent).replace(/[^0-9.-]/g,''))||0;const end=Number(to);if(!Number.isFinite(end))return;element.dataset.countValue=String(end);if(reduced()){element.textContent=format(end);return}const start=performance.now();const tick=now=>{const t=clamp((now-start)/duration,0,1),e=1-Math.pow(1-t,3);element.textContent=format(from+(end-from)*e);if(t<1)requestAnimationFrame(tick)};requestAnimationFrame(tick)}
 document.addEventListener('pointerdown',e=>{const b=e.target.closest('button:not(:disabled),[data-fx]');if(!b||reduced())return;const r=b.getBoundingClientRect();const dot=document.createElement('i');dot.className='fx-ripple';dot.style.left=(e.clientX-r.left)+'px';dot.style.top=(e.clientY-r.top)+'px';b.appendChild(dot);setTimeout(()=>dot.remove(),650);if(b.matches('.game-button,.primary-button,.crash-start,.mines-start'))haptic('tap')},{passive:true});
 window.NEONFX={burst,shake,haptic,count,reduced};
})();

/* NEON procedural SoundEngine · Web Audio only, no external media */
(()=>{'use strict';
 let ctx=null,master=null;
 const enabled=()=>localStorage.getItem('neon_sound')!=='false';
 function init(){const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return null;if(!ctx){ctx=new AC();master=ctx.createGain();master.gain.value=.22;master.connect(ctx.destination)}if(ctx.state==='suspended')ctx.resume();return ctx}
 function tone(freq,duration=.08,wave='sine',volume=.16,endFreq=null,delay=0){const c=init();if(!c||!enabled())return;const t=c.currentTime+delay,o=c.createOscillator(),g=c.createGain();o.type=wave;o.frequency.setValueAtTime(freq*(.97+Math.random()*.06),t);if(endFreq)o.frequency.exponentialRampToValueAtTime(Math.max(1,endFreq),t+duration);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(volume,t+.008);g.gain.exponentialRampToValueAtTime(.0001,t+duration);o.connect(g);g.connect(master);o.start(t);o.stop(t+duration+.02)}
 function play(kind='click',meta={}){if(!enabled())return;const p={
  click:()=>tone(480,.045,'sine',.075,610),chip:()=>tone(650,.055,'triangle',.07,780),
  safe:()=>{tone(680,.12,'sine',.1,980);tone(1020,.16,'sine',.045,1240,.045)},
  mine:()=>tone(145,.24,'sawtooth',.12,58),win:()=>{[660,830,990,1320].forEach((f,i)=>tone(f,.28,'sine',.075,f*1.08,i*.055))},
  cash:()=>{tone(620,.12,'triangle',.1,880);tone(920,.16,'sine',.06,1180,.07)},
  start:()=>tone(330,.12,'triangle',.09,520),plinko:()=>tone(390+(meta.row||0)*42,.065,'sine',.065,520+(meta.row||0)*52),
  card:()=>tone(240,.07,'triangle',.055,180),roulette:()=>tone(280,.4,'sine',.07,95),
  tower:()=>tone(210,.22,'sawtooth',.045,420),case:()=>{tone(260,.16,'triangle',.07,520);tone(540,.4,'sine',.08,1080,.18)}
 };(p[kind]||p.click)()}
 window.NEONSound={play,init,setEnabled(v){localStorage.setItem('neon_sound',v?'true':'false')}};
 document.addEventListener('pointerdown',()=>{if(enabled())init()},{once:true,passive:true});
})();

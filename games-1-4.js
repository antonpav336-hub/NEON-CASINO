/* Games 1–4: Crash, Mines, Plinko and Ladder. No client-side outcome generation. */
(()=>{'use strict';const G=window.NEONGames;if(!G)throw Error('games-core.js required');
 const post=(name,path,body,opts)=>G.action(name,path,body,opts);
 const Crash={
  start:bet=>post('crash-start','/v1/casino/crash/start',{bet_kopecks:bet}),
  active:()=>G.request('/v1/casino/crash-active'),
  round:id=>G.request('/v1/casino/crash/'+encodeURIComponent(id)),
  cashout:id=>post('crash-cashout','/v1/casino/crash/'+encodeURIComponent(id)+'/cashout',{}),
  history:()=>G.request('/v1/casino/crash-history?limit=30'),
  multiplier(startedAt,serverNow=Date.now()){const elapsed=Math.max(0,(serverNow-new Date(startedAt).getTime())/1000);return Math.exp(elapsed/12*Math.log(2))}
 };
 const Mines={
  start:(bet,mineCount)=>post('mines-start','/v1/casino/mines/start',{bet_kopecks:bet,mine_count:mineCount}),
  active:()=>G.request('/v1/casino/mines-active'),
  pick:(id,cell)=>post('mines-pick','/v1/casino/mines/'+encodeURIComponent(id)+'/pick',{cell}),
  cashout:id=>post('mines-cashout','/v1/casino/mines/'+encodeURIComponent(id)+'/cashout',{}),
  history:()=>G.request('/v1/casino/mines-history?limit=30'),
  nextChance(mineCount,opened){return opened>=25-mineCount?0:(25-mineCount-opened)/(25-opened)*100}
 };
 const Plinko={
  multipliers:[8,4,2,1.4,1.1,.8,.5,.8,1.1,1.4,2,4,8],
  drop:bet=>post('plinko-drop','/v1/casino/plinko/drop',{bet_kopecks:bet,request_key:G.key()},{idempotent:true,animateMs:2600}),
  history:()=>G.request('/v1/casino/plinko-history?limit=30'),
  validate(result){return Array.isArray(result.path)&&result.path.length===12&&result.path.every(x=>x===0||x===1)&&result.bucket===result.path.reduce((a,b)=>a+b,0)&&result.bucket>=0&&result.bucket<=12},
  async animate(canvas,result,{duration=2600}={}){if(!this.validate(result))throw Error('Сервер вернул некорректную траекторию Plinko');const ctx=canvas.getContext('2d'),w=canvas.width=canvas.clientWidth*devicePixelRatio,h=canvas.height=canvas.clientHeight*devicePixelRatio;ctx.scale(devicePixelRatio,devicePixelRatio);const cw=canvas.clientWidth,ch=canvas.clientHeight,rows=12,points=[];let x=cw/2,y=24;points.push([x,y]);for(let row=0;row<rows;row++){const spacing=cw/(2*rows+2);x+=(result.path[row]?1:-1)*spacing;y+=((ch-55)/rows);points.push([x,y])}const start=performance.now();return new Promise(resolve=>{function frame(now){const p=Math.min(1,(now-start)/duration),ease=p*p*(3-2*p),idx=ease*rows,segment=Math.min(rows-1,Math.floor(idx)),t=idx-segment,a=points[segment],b=points[segment+1],px=a[0]+(b[0]-a[0])*t,py=a[1]+(b[1]-a[1])*t;ctx.clearRect(0,0,cw,ch);ctx.strokeStyle='rgba(0,240,255,.10)';ctx.lineWidth=1;for(let r=0;r<rows;r++)for(let c=0;c<=r;c++){const spacing=cw/(2*rows+2),px0=cw/2+(2*c-r)*spacing,py0=24+r*(ch-55)/rows;ctx.beginPath();ctx.arc(px0,py0,3.2,0,Math.PI*2);ctx.fillStyle='rgba(0,240,255,.55)';ctx.shadowColor='#00F0FF';ctx.shadowBlur=7;ctx.fill();ctx.shadowBlur=0}ctx.beginPath();ctx.moveTo(...points[0]);for(let i=1;i<points.length;i++)ctx.lineTo(...points[i]);ctx.strokeStyle='rgba(0,240,255,.18)';ctx.lineWidth=2;ctx.stroke();ctx.beginPath();ctx.arc(px,py,7,0,Math.PI*2);ctx.fillStyle='#00F0FF';ctx.shadowColor='#00F0FF';ctx.shadowBlur=18;ctx.fill();ctx.shadowBlur=0;if(p<1)requestAnimationFrame(frame);else{G.sound('plinko',{row:12});resolve(result.bucket)}}requestAnimationFrame(frame)})}
 };
 const Ladder={
  start:bet=>post('ladder-start','/v1/casino/ladder/start',{bet_kopecks:bet}),
  active:()=>G.request('/v1/casino/ladder-active'),
  pick:(id,step,side)=>post('ladder-pick','/v1/casino/ladder/'+encodeURIComponent(id)+'/pick',{step,side}),
  cashout:id=>post('ladder-cashout','/v1/casino/ladder/'+encodeURIComponent(id)+'/cashout',{}),
  history:()=>G.request('/v1/casino/ladder-history?limit=30')
 };
 window.NEONGames14={Crash,Mines,Plinko,Ladder};
})();
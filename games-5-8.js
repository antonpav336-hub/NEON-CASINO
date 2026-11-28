/* Games 5–8: Blackjack, Roulette, Dice and Hi-Lo. All random values come from API. */
(()=>{'use strict';const G=window.NEONGames,post=(name,path,body,opts)=>G.action(name,path,body,opts);
 const Blackjack={
  start:bet=>post('blackjack-start','/v1/casino/blackjack/start',{bet_kopecks:bet}),
  active:()=>G.request('/v1/casino/blackjack-active'),
  action:(id,action)=>post('blackjack-action','/v1/casino/blackjack/'+encodeURIComponent(id)+'/action',{action}),
  history:()=>G.request('/v1/casino/blackjack-history?limit=30'),
  score(cards){let total=0,aces=0;for(const c of cards||[]){if(c.rank==='A'){total+=11;aces++}else if(['K','Q','J'].includes(c.rank))total+=10;else total+=Number(c.rank)||0}while(total>21&&aces){total-=10;aces--}return{total,soft:aces>0}}
 };
 const Roulette={
  spin:bets=>post('roulette-spin','/v1/casino/roulette/spin',{bets,request_key:G.key()},{idempotent:true,animateMs:0}),
  history:()=>G.request('/v1/casino/roulette-history?limit=30'),
  bet(selection,value,amount){if(!['number','color','parity','range','dozen','column'].includes(selection))throw Error('Неизвестный тип ставки');return{selection,value:String(value),amount_kopecks:amount}}
 };
 const Instant={
  play:(game,choice,bet)=>post('instant-'+game,'/v1/casino/instant/play',{game,choice:String(choice),bet_kopecks:bet,request_key:G.key()},{idempotent:true}),
  dice:(bet,choice)=>this.play('dice',choice,bet),
  hilo:(bet,choice)=>this.play('hilo',choice,bet),
  baccarat:(bet,choice)=>this.play('baccarat',choice,bet),
  tower:(bet,floors)=>this.play('tower',String(floors),bet)
 };
 const Dice={play:(bet,side)=>Instant.play('dice',side,bet),formatRoll:r=>String(r).padStart(2,'0')};
 const HiLo={play:(bet,choice)=>Instant.play('hilo',choice,bet)};
 window.NEONGames58={Blackjack,Roulette,Instant,Dice,HiLo};
})();
/* Games 9–12: Baccarat and Tower use existing instant endpoint. Cases/Slots intentionally fail closed until server endpoints exist. */
(()=>{'use strict';const G=window.NEONGames,I=window.NEONGames58?.Instant;
 const Baccarat={play:(bet,side)=>I.play('baccarat',side,bet),sides:['player','banker','tie'],payouts:{player:2,banker:1.95,tie:8}};
 const Tower={play:(bet,floors)=>I.play('tower',String(floors),bet),heights:[1,2,3,4,5]};
 const post=(name,path,body)=>G.action(name,path,body,{idempotent:true});
 const Dice={roll:(bet,threshold,direction)=>post('extended-dice','/v1/casino/dice/roll',{bet_kopecks:bet,threshold,direction,request_key:G.key()})};
 const HiLo={
  start:bet=>post('hilo-start','/v1/casino/hilo/start',{bet_kopecks:bet,request_key:G.key()}),
  active:()=>G.request('/v1/casino/hilo/active'),
  pick:(id,choice)=>post('hilo-pick','/v1/casino/hilo/'+encodeURIComponent(id)+'/pick',{choice,request_key:G.key()})
 };
 const Tower={
  start:(bet,rows,columns)=>post('tower-start','/v1/casino/tower/start',{bet_kopecks:bet,rows,columns,request_key:G.key()}),
  active:()=>G.request('/v1/casino/tower/active'),
  pick:(id,column)=>post('tower-pick','/v1/casino/tower/'+encodeURIComponent(id)+'/pick',{column,request_key:G.key()}),
  cashout:id=>post('tower-cashout','/v1/casino/tower/'+encodeURIComponent(id)+'/cashout',{request_key:G.key()})
 };
 const Cases={
  catalog:()=>G.request('/v1/casino/cases/catalog'),
  open:(caseId,quantity=1)=>post('case-open','/v1/casino/cases/open',{case_id:caseId,quantity,request_key:G.key()})
 };
 const NeonSlots={
  columns:6,rows:6,
  spin:bet=>post('neon-slot-spin','/v1/casino/slots/spin',{bet_kopecks:bet,request_key:G.key()})
 };
 window.NEONGames912={Baccarat,Tower,Cases,NeonSlots,Dice,HiLo};
})();
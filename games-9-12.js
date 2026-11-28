/* Games 9–12: Baccarat and Tower use existing instant endpoint. Cases/Slots intentionally fail closed until server endpoints exist. */
(()=>{'use strict';const G=window.NEONGames,I=window.NEONGames58?.Instant;
 const Baccarat={play:(bet,side)=>I.play('baccarat',side,bet),sides:['player','banker','tie'],payouts:{player:2,banker:1.95,tie:8}};
 const Tower={play:(bet,floors)=>I.play('tower',String(floors),bet),heights:[1,2,3,4,5]};
 const unsupported=(name)=>{const e=new Error(name+' пока недоступен: сервер NEON API не имеет маршрута для серверного результата, выплаты и защиты от повторного списания. Клиент не будет генерировать призы локально.');e.code='SERVER_ENDPOINT_REQUIRED';throw e};
 const Cases={available:false,catalog:[],open:()=>unsupported('Кейсы'),claim:()=>unsupported('Кейсы'),sell:()=>unsupported('Кейсы')};
 const NeonSlots={available:false,columns:6,rows:5,minMatch:8,spin:()=>unsupported('NEON SLOTS'),autoSpin:()=>unsupported('Авто-спины NEON SLOTS')};
 window.NEONGames912={Baccarat,Tower,Cases,NeonSlots};
})();
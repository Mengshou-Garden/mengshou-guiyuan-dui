/** V5 connected life districts. Shared by rules, renderer, map and navigation. */
export interface LifePoint { x: number; z: number }
export interface LifeRegion { id: string; name: string; center: LifePoint; entry: LifePoint; description: string }
export interface LifeTarget { id: string; label: string; region: string; kind: string; position: LifePoint; surface: 'hard'; companion?: 'rabbit' | 'monkey' | 'penguin' }
export const LIFE_REGIONS: LifeRegion[] = [
 { id: 'town', name: '青禾小镇', center: {x:92,z:25}, entry:{x:62,z:23}, description:'林医生的诊所、唐掌柜的药房和梁叔的建材铺。' },
 { id: 'nursery', name: '暖芽育幼园', center:{x:-94,z:24}, entry:{x:-62,z:24}, description:'清理、建窝、喂养，陪幼兽一步步恢复。' },
 { id: 'wetland', name: '芦苇湿地', center:{x:96,z:-88}, entry:{x:62,z:-78}, description:'修桥、引水，恢复一片可以生活的水岸。' },
 { id: 'orchard', name: '晨露农场', center:{x:-96,z:-66}, entry:{x:-65,z:-51}, description:'亲自播种浇水，为园里的伙伴准备食物。' },
 { id: 'garden', name: '归园游客谷', center:{x:0,z:78}, entry:{x:0,z:58}, description:'接待来客、安排员工，用收入照顾这座园。' },
];
const t = (id:string,label:string,region:string,x:number,z:number,kind='workpoint',companion?:'rabbit'|'monkey'|'penguin'):LifeTarget => ({id,label,region,kind,position:{x,z},surface:'hard',...(companion?{companion}:{})});
export const LIFE_TARGETS: LifeTarget[] = [
 t('life-arrival','周伯留下的园长手册','camp',-7,42),
 t('life-rabbit','雨棚下的小兔米粒','camp',-21,5,'animal','rabbit'),
 t('life-clinic','林医生的诊疗室','town',74,14),
 t('life-pharmacy','唐掌柜的药房','town',89,29),
 t('life-builder','梁叔的建材铺','town',108,13),
 t('life-market','青禾种子铺','town',92,44),
 t('life-ward','安静隔离床位','nursery',-82,14),
 t('life-warmhouse','暖芽照护棚','nursery',-96,27),
 t('life-kitchen','饲料与清水台','nursery',-110,19),
 t('life-home','幼兽活动草坪','nursery',-94,43),
 t('life-monkey','旧巡护站的小猴栗子','forest',-53,-31,'animal','monkey'),
 t('life-bridge','湿地木桥施工点','wetland',64,-78),
 t('life-penguin','围网旁的企鹅豆包','wetland',90,-88,'animal','penguin'),
 t('life-sluice','湿地分水闸','wetland',78,-68),
 t('life-pool','芦苇康复浅池','wetland',103,-101),
 t('life-garden','晨露菜畦','orchard',-92,-60),
 t('life-water','农场蓄水桶','orchard',-107,-66),
 t('life-orchard','果树与树屋空地','orchard',-91,-80),
 t('life-staff','小岚的巡护驿站','garden',-17,69),
 t('life-gate','归园游客入口','garden',0,76),
 t('life-visitors','第一批游客等候区','garden',12,83),
 t('life-quiet','静养步道入口','nursery',-75,39),
 t('life-ledger','园长经营小屋','garden',-12,86),
 t('life-observation','动物观察台','wetland',113,-80),
];
export const LIFE_PATHS: LifePoint[][] = [
 [{x:0,z:23},{x:23,z:23},{x:45,z:23},{x:74,z:23},{x:109,z:23}],
 [{x:74,z:23},{x:74,z:14}], [{x:89,z:23},{x:89,z:44},{x:92,z:44}], [{x:108,z:23},{x:108,z:13}],
 [{x:0,z:37},{x:-27,z:37},{x:-60,z:24},{x:-94,z:24},{x:-110,z:19}],
 [{x:-82,z:24},{x:-82,z:14}], [{x:-94,z:24},{x:-94,z:43},{x:-75,z:39}],
 [{x:-32,z:-20},{x:-56,z:-34},{x:-76,z:-53},{x:-92,z:-60},{x:-107,z:-66}],
 [{x:-94,z:24},{x:-98,z:-10},{x:-96,z:-40},{x:-92,z:-60},{x:-91,z:-80}],
 [{x:32,z:-45},{x:50,z:-60},{x:64,z:-78},{x:90,z:-88},{x:103,z:-101}],
 [{x:64,z:-78},{x:78,z:-68}], [{x:90,z:-88},{x:113,z:-80}],
 [{x:0,z:46},{x:0,z:58},{x:0,z:76},{x:-12,z:86}],
 [{x:0,z:69},{x:-17,z:69}], [{x:0,z:76},{x:12,z:83}],
];
export function getLifeTarget(id:string):LifeTarget|undefined { return LIFE_TARGETS.find(target=>target.id===id); }

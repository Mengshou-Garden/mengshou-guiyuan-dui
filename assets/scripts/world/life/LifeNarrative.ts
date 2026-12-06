import { LIFE_CHAPTERS, type LifeStep } from './LifeContent';
import type { LifeState } from './LifeCore';

export interface LifeChronicleChapter {
    id:string;title:string;summary:string;status:'completed'|'current'|'locked';
    steps:{id:string;title:string;outcome:string;completed:boolean}[];
}
export interface LifeEpilogue {
    unlocked:boolean;title:string;introduction:string;
    memories:{id:string;title:string;text:string}[];continuation:string;
}

/** A completed page must describe what this save actually did. V5's harvest
 * text remains valid for migrated saves, while new V6.1 journeys use two
 * rooted plants and may choose to give both of them to the farm/community. */
function completedStepMemory(life:LifeState,step:LifeStep):{title:string;outcome:string}{
    let title=step.label,outcome=step.outcome;
    if(life.v61?.tutorial.mode==='new'){
        if(step.id==='life-02-rabbit')outcome='米粒到了营地巡诊点，林医生接过了它的护理篮。';
        if(step.id==='life-06-ward')outcome='临时巡诊点腾出了第一张干净小床。小岚一起帮了忙。';
    }
    const harvest=life.v61?.firstHarvest;
    if(harvest&&harvest.status!=='legacy'){
        if(step.id==='life-34-harvest'){
            title='第一畦鲜菜的去处';
            outcome=harvest.status==='confirmed'
                ?'你亲手收起两份带根菜株，并把它们安排到两个去处。抽苔苗留在田里观察，没有额外领取种子。'
                :'你亲手收起两份带根菜株，放进菜篮等待分配。确认前，两份收成仍可免费调整。';
        }
        if(step.id==='life-35-own-food'&&harvest.status==='confirmed'&&!harvest.committed.includes('bowl')){
            title='给米粒准备今天的食物';
            outcome='首批鲜菜留给供货和育苗，米粒吃上了免费的基础干草。它的饭有保障，尝鲜的纪念留给下一次真实喂菜。';
        }
    }
    return{title,outcome};
}

/** A view of the authoritative journey, never a second story/save ledger.
 * Outcomes of future steps are deliberately absent from the returned data. */
export function getLifeChronicle(life:LifeState):LifeChronicleChapter[]{
    const done=new Set(life.completedSteps);
    return LIFE_CHAPTERS.map((chapter,index)=>{
        const complete=chapter.steps.every(step=>done.has(step.id));
        const unlocked=complete||index<=life.chapterIndex;
        return{id:chapter.id,title:chapter.title,summary:unlocked?chapter.summary:'这页故事还在前方，完成当前园务后继续。',
            status:complete?'completed':unlocked?'current':'locked',
            steps:unlocked?chapter.steps.map(step=>{
                const memory=completedStepMemory(life,step);
                return{id:step.id,title:memory.title,outcome:done.has(step.id)?memory.outcome:'',completed:done.has(step.id)};
            }):[]};
    });
}

/** The closing scene remembers actual choices instead of an identical ending
 * for every save. It gives no rewards and cannot advance or rewind a task. */
export function getLifeEpilogue(life:LifeState):LifeEpilogue{
    const unlocked=life.completedSteps.includes('life-51-our-park');
    const result:LifeEpilogue={unlocked,title:'钥匙不用还了',introduction:'',memories:[],continuation:''};
    if(!unlocked)return result;
    result.introduction='傍晚，周伯把手册合上，却没有接过你递来的钥匙。米粒在门口等脚步，栗子坐在树屋边，豆包自己走回水岸。你曾经只是替这里开门的人，现在，这些住客都认识你。';
    const add=(id:string,title:string,text:string)=>result.memories.push({id,title,text});
    const facing=life.choices['life-11-floor']||life.buildings.warmhouse?.placement;
    add('mili-house','兑现给米粒的承诺',facing==='near-care'
        ?'你把小屋入口留在照护台旁。林医生每天巡看都很方便；米粒认得推门送饭的声音，也能随时退回自己的安静角落。'
        :'你把小屋朝向背风的草坪。米粒从雨棚下的那团小毛球，变成了会在门口等你放好食盆的住客。');
    add('bridge','走得过去的路',life.v61?.bridgeType==='ramp'
        ?'梁叔推着小车走过缓坡桥，车轮没有再陷进泥里。原先横在水岸的距离，现在成了大家每天经过的小路。'
        :'梁叔扛着最后一捆木料走过木桥，顺手敲了敲栏杆。你亲手选下的桥型，留在了园区的路线上。');
    const harvest=life.v61?.firstHarvest;
    if(harvest?.status==='confirmed'){
        const uses=harvest.committed.map(destination=>destination==='bowl'?'米粒餐碗里留着第一份鲜菜的味道':destination==='supply'?'唐掌柜的供货筐换回了紧缺的零件':'阿禾替二号菜畦浇着水，第一回留下的苗正在长大');
        add('harvest','第一畦鲜菜的去处',uses.join('；')+'。那两份收成，由你亲手分配，也留下了能看见的改变。');
    }else if(life.crops.harvests>0)add('harvest','菜畦开始有了收成','你和阿禾把荒着的土翻成了菜畦。收获可以留下照护，也可以换成园区要用的材料。');
    const bell=life.choices['side-bell-3'];
    if(life.sideQuests['lost-bell']?.completed)add('bell','栗子记住的声音',bell==='cabinet'
        ?'旧铃铛放进纪念柜。周伯走到树屋边时会停一会，栗子也知道，安静收藏的东西没有被忘记。'
        :'旧铃铛挂在门廊。周伯路过会轻拨一下，那声曾经报平安的铃响，如今又有了新的归处。');
    if(life.sideQuests['old-cabinet']?.completed)add('cabinet','一张写着名字的标签','唐掌柜不肯卖的旧柜，留在了照护台。柜门的旧划痕没有磨掉，翻过来的标签写着“米粒”。来帮忙的人，从这只柜子认识了第一个住客。');
    if(life.sideQuests['school-visit']?.completed)add('school-map','地图上没有笼子','孩子把'+(life.choices['side-school-1']==='penguin'?'豆包':'米粒')+'画进了地图。图上标着小屋、菜畦和水岸，他们把“笼子”改成了“家”。');
    add('visitors','你决定的开园方式',life.business.policy==='guided'
        ?'小岚带着来客沿导览路线慢慢走。想休息的住客可以退回阴影，开园仍按你定下的距离进行。'
        :'园区保留着安静的观察距离。来客知道什么时候该停下脚步，住客也有不必面对游客的地方。');
    add('ledger','那页没有催过你的旧账',life.aid.debt>0
        ?'你先留下明天的照护预算，药房的记账仍在。唐掌柜没有催你：把住客照顾好，下次经过再商量。'
        :'账目核对清楚了。唐掌柜把本子收回抽屉，说你现在会同时记得买药的钱和明天的饭。');
    result.continuation='主线故事已完成，园区生活继续。照护三位住客、安排小岚的园务、采收与建设、接待新的访客；尚未完成的人物支线仍会在园务手册中保留。周伯的钥匙留给你，后面的日子也由你继续写。';
    return result;
}

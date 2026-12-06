import type { CampaignEntry } from '../contracts/Campaign';
import type { ParkSave } from './ParkSave';
import { starsFor } from '../gameplay/core/progression';
import { CHAPTER_SIZE, CHAPTERS, chapterRange, normalizeChapter } from './Chapters';

/** Facts mirror the frozen species in all 500 authored missions. No collection
 * operation grants resources or changes a mission. */
export const CHALLENGE_SPECIES = [
    {id:'rabbit',title:'兔子',seats:1,facility:'普通座位',icon:'paw'},
    {id:'penguin',title:'企鹅',seats:1,facility:'需要冷藏',icon:'snow'},
    {id:'monkey',title:'猴子',seats:2,facility:'普通座位',icon:'paw'},
    {id:'fox',title:'狐狸',seats:1,facility:'普通座位',icon:'paw'},
    {id:'otter',title:'水獭',seats:1,facility:'需要水槽',icon:'water'},
    {id:'giraffe',title:'长颈鹿',seats:2,facility:'需要高顶',icon:'house'},
    {id:'elephant',title:'大象',seats:3,facility:'普通座位',icon:'paw'},
] as const;

const completed=(save:ParkSave,id:string)=>Object.prototype.hasOwnProperty.call(save.progress.best,id);
export function campaignCurrent(catalog:readonly CampaignEntry[],save:ParkSave):number{
    const first=catalog.findIndex(e=>!completed(save,e.id));
    return first<0?Math.max(0,catalog.length-1):first;
}
export function campaignResume(catalog:readonly CampaignEntry[],save:ParkSave):number{
    const current=campaignCurrent(catalog,save);
    const active=save.run?catalog.findIndex(e=>e.id===save.run!.mission):-1;
    return active>=0&&active<=current?active:current;
}
export function campaignStars(entry:CampaignEntry,save:ParkSave):number{
    return completed(save,entry.id)?starsFor(save.progress.best[entry.id],entry.optimalSteps):0;
}
export function campaignChapters(catalog:readonly CampaignEntry[],save:ParkSave){
    const current=campaignCurrent(catalog,save);
    return CHAPTERS.slice(0,Math.ceil(catalog.length/CHAPTER_SIZE)).map((chapter,index)=>{
        const [start,end]=chapterRange(index,catalog.length),entries=catalog.slice(start,end);
        const cleared=entries.filter(e=>completed(save,e.id)).length;
        return { ...chapter,index,start,end,cleared,total:entries.length,stars:entries.reduce((n,e)=>n+campaignStars(e,save),0),
            available:start<=current,complete:entries.length>0&&cleared===entries.length };
    });
}
export function chapterContinue(catalog:readonly CampaignEntry[],save:ParkSave,chapter:number):number|null{
    const [start,end]=chapterRange(normalizeChapter(chapter,catalog.length),catalog.length);
    if(start>=catalog.length||start>campaignCurrent(catalog,save))return null;
    const resume=campaignResume(catalog,save);
    if(resume>=start&&resume<end)return resume;
    const first=catalog.slice(start,end).findIndex(e=>!completed(save,e.id));
    return first>=0?start+first:Math.max(start,end-1);
}

/** Shared measured native layout, exposed so boundary tests can verify every
 * touch target at short/tall phone sizes without claiming a renderer test. */
export function campaignPageLayout(v:{safeLeft:number;safeRight:number;safeTop:number;safeBottom:number}){
    const width=Math.min(390,Math.max(300,v.safeRight-v.safeLeft-20));
    return {x:(v.safeLeft+v.safeRight)/2,width,top:v.safeTop,bottom:v.safeBottom,height:v.safeTop-v.safeBottom};
}

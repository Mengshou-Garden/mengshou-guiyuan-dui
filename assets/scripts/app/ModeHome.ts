import { BlockInputEvents, Node } from 'cc';
import { watchViewport } from '../ui/Responsive';
import { preloadUIV61 } from '../ui/UIV61Assets';
import { ReferenceUI, refRect as rr } from '../ui/ReferenceUI';
import { ENTRY_REFERENCE_LAYOUT } from '../ui/EntryReferenceLayout';
import type { ReferenceRect } from '../ui/UIReferenceAtlas';
import { roundedReferencePolygon } from '../ui/ReferenceAlphaSpec';

export interface ModeHomeData { completed:number;total:number;notice?:string }
export interface ModeHomeActions { world():void;challenges():void;story():void;settings():void }

export const MODE_HOME_PIXELS=Object.freeze(ENTRY_REFERENCE_LAYOUT.home);
/** Kept as a logical-coordinate description for integrations; the original
 * pixel rectangles above are the authoring source. */
export const MODE_HOME_REFERENCE=Object.freeze({width:390,height:844,
    brand:{x:194.1,y:87.6,width:245.4,height:93.8},settings:{x:34.8,y:36.4},
    world:{x:195.7,y:445.7,width:378.6,height:176.2},
    challenge:{x:195.7,y:626.5,width:378.6,height:176.2},diary:{x:194.3,y:755,width:161.6,height:47.6}});

export function drawModeHome(parent:Node,data:ModeHomeData,actions:ModeHomeActions):void{
    let page:Node|undefined,alive=true;
    const draw=()=>{
        if(page?.isValid){page.removeFromParent();page.destroy();}
        const p=new ReferenceUI(parent,'reference-01','ModeHomeV61'),c=MODE_HOME_PIXELS;page=p.root;
        p.background([c.settings,c.brand,c.world,c.challenge,c.diary]);
        p.art('HomeBrand',c.brand,undefined,{polygon:c.brandOutline});p.button('HomeSettings',c.settings,actions.settings,{radius:45.5});
        const card=(name:string,frame:ReferenceRect,title:ReferenceRect,copy:ReferenceRect,scene:ReferenceRect,play:ReferenceRect,run:()=>void)=>{
            const shell=p.node(name,frame);p.tap(shell,run);p.pieces(frame,[title,copy,scene,play],name+'Paper',{polygon:roundedReferencePolygon(frame,64)});
            p.art(name+'Title',title);p.art(name+'Description',copy);p.art(name+'Vignette',scene);p.button(name+'Play',play,run,{radius:play.height/2});
        };
        card('WorldMode',c.world,c.worldTitle,c.worldCopy,c.worldScene,c.worldPlay,actions.world);
        card('ChallengeMode',c.challenge,c.challengeTitle,c.challengeCopy,c.challengeScene,c.challengePlay,actions.challenges);
        if(data.total!==500)p.textPatch('ChallengeTotal','运输排序 · '+data.total+'关',c.challengeCopy,36,rr(76,1379,286,6));
        p.button('Diary',c.diary,actions.story,{radius:52});
        if(data.notice){const r=rr(80,1722,692,60);p.paint('StorageNotice',r,'#FFF1CD',23).addComponent(BlockInputEvents);p.text('StorageNoticeMessage',data.notice,rr(99,1725,654,54),24,'#864A2D',false);}
        p.gate();
    };
    // The ordinary startup loader still owns the core assets; reference-01
    // is fetched by the page gate and never stalls unrelated game data.
    void preloadUIV61().then(()=>{if(alive&&parent.isValid&&parent.parent)watchViewport(parent,draw);},()=>{
        if(alive&&parent.isValid&&parent.parent)watchViewport(parent,draw);
    });
    parent.once(Node.EventType.NODE_DESTROYED,()=>{alive=false;});
}

import { BlockInputEvents, Graphics, Node } from 'cc';
import { fullScreenBounds, viewportFor, watchViewport } from './Responsive';
import { v4Color, v4Node } from '../world/v4/WorldV4UIArt';
import { CampaignReferenceSurface, campaignRoundContour, cr } from './CampaignReferenceSurface';
import { referenceSlice } from './UIReferenceAtlas';
import { guardPageAssets } from './LockedUI';

export interface ChallengeSettingsActions {
    soundOn(): boolean; musicOn(): boolean; saveReady(): boolean;
    sound(): void; music(): void; close(): void; chapters(): void;
}
export const CHALLENGE_SETTINGS_PIXELS={width:830,height:1896,card:cr(47,661,733,702),heading:cr(228,640,377,119),close:cr(667,639,96,98),
    status:cr(207,758,416,63),music:cr(552,851,154,74),sound:cr(552,951,154,74),resume:cr(112,1074,604,118),chapters:cr(122,1208,589,101)} as const;

/** Board 36 is assembled from its real source rectangles over the live puzzle.
 * Only the pause sheet is sampled; the screenshot's old board is never used. */
export function drawChallengeSettings(parent: Node, actions: ChallengeSettingsActions): void {
    let content: Node | undefined;
    const draw=()=>{
        if(!parent.isValid)return;content?.destroy();const v=viewportFor(parent);content=v4Node(parent,'ChallengeSettingsContent',0,0,v.width,v.height);
        const shield=v4Node(content,'SettingsShield',(v.left+v.right)/2,(v.top+v.bottom)/2,v.width,v.height);shield.addComponent(BlockInputEvents);fullScreenBounds(shield);
        const shade=shield.addComponent(Graphics);shade.fillColor=v4Color('#142C1C',150);shade.rect(-v.width/2,-v.height/2,v.width,v.height);shade.fill();
        const p=CHALLENGE_SETTINGS_PIXELS,s=new CampaignReferenceSurface(content,'reference-36',p.width,p.height,v,'SettingsReferenceCanvas');
        const body=s.node('ChallengeSettingsCard',p.card);body.addComponent(BlockInputEvents);
        const origin=v4Node(body,'OriginalSettingsOrigin',-p.card.x-p.card.width/2,p.card.y+p.card.height/2,p.width,p.height);
        s.pieces('OriginalSettingsPaper',p.card,[p.status,p.music,p.sound,p.resume,p.chapters],origin,{polygon:campaignRoundContour(p.card,63)});
        const heading=s.node('SettingsHeading',p.heading);
        const titleContour=[[0,.80],[.02,.64],[.10,.60],[.05,.31],[.10,.19],[.22,.37],[.24,.15],[.28,.03],[.72,.03],[.76,.15],[.78,.37],[.90,.19],[.95,.31],[.90,.60],[.98,.64],[1,.80],[.90,.94],[.74,1],[.26,1],[.10,.94]].map(([x,y])=>[p.heading.x+x*p.heading.width,p.heading.y+y*p.heading.height] as const);
        referenceSlice(heading,'reference-36',p.heading,0,0,p.heading.width,p.heading.height,{name:'OriginalSettingsTitle',alpha:{polygon:titleContour}});s.text('ChallengeSettingsTitle','设置',cr(302,646,218,102),88,'#214E25',false);
        s.button('CloseChallengeSettings',p.close,'关闭设置',()=>{if(parent.isValid)actions.close();});s.art('ChallengeSaveStatusPill',p.status,p.status,s.root,{radius:31},true);
        s.value('ChallengeSaveStatus',actions.saveReady()?'当前关卡进度已保留':'当前进度尚未保存','当前关卡进度已保留',cr(240,767,351,44),cr(225,771,11,40),36);
        (['music','sound'] as const).forEach(key=>{
            const r=p[key],on=key==='music'?actions.musicOn():actions.soundOn();
            const n=s.button('ChallengeSetting-'+key,r,on?'关闭'+(key==='music'?'音乐':'音效'):'开启'+(key==='music'?'音乐':'音效'),()=>{if(!parent.isValid)return;if(key==='music')actions.music();else actions.sound();draw();},true,false);
            const original=referenceSlice(n,'reference-36',r,0,0,r.width,r.height,{name:'OriginalToggleOn',alpha:{radius:37},restoreCorners:true});original.active=on;
            if(!on){
                // A Graphics on n renders before its children, so the opaque
                // original paper would paint the old green switch over it.
                // Keep the paper corners and draw the off state above them.
                const track=v4Node(n,'ToggleOffTrack',0,0,r.width,r.height),g=track.addComponent(Graphics);
                g.fillColor=v4Color('#A0A28F');g.roundRect(-r.width/2+3,-r.height/2+3,r.width-6,r.height-6,35);g.fill();
                referenceSlice(n,'reference-36',cr(r.x+86,r.y+7,61,62),-r.width/2+34,0,61,62,{name:'Knob',alpha:{radius:30.5}});
            }
        });
        // Only controls wholly inside the unchanged paper sheet restore its
        // original corners. The outer sheet still exposes the live puzzle.
        s.button('ResumeChallenge',p.resume,'继续闯关',()=>{if(parent.isValid)actions.close();},true,true,p.resume,{radius:p.resume.height*.48},true);
        s.button('ChallengeChapterMap',p.chapters,'返回章节地图',()=>{if(parent.isValid)actions.chapters();},true,true,p.chapters,{radius:p.chapters.height*.48},true);
        const active = content;
        guardPageAssets(active, draw, {
            exitLabel: '继续闯关',
            onExit: () => {
                if (!parent.isValid || content !== active) return false;
                actions.close(); return true;
            },
        });
    };
    watchViewport(parent,draw);draw();
}

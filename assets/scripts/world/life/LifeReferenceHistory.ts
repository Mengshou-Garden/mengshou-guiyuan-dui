import {BlockInputEvents,Node,UIOpacity,UITransform,Vec2} from 'cc';
import type {WorldV4HUDFrame,WorldV4HUDActions} from '../v4/WorldV4HUD';
import {referencePageGate,type ReferenceRect} from '../../ui/UIReferenceAtlas';
import {roundedReferencePolygon} from '../../ui/ReferenceAlphaSpec';
import {lifeCheck,lifePanelView} from './LifeV61Layout';
import {LIFE_SIDE_QUESTS} from './LifeContent';
import {getLifeChronicle,getLifeEpilogue} from './LifeNarrative';
import {StorySurface,storyBind,storySubtract,sr,type StorySpace} from './LifeReferenceStorySurface';
import {LIFE_R5_REFERENCE_PIXELS,lifeBlankPaperSource} from './LifeReferenceR5';

const INK='#214E25',MUTED='#74734C';
const historyOffsets=new WeakMap<Node,number>();

/** The album and written archive have separate reference canvases. Opening
 * a chapter expands its real recorded consequences; it never writes a save. */
export function buildLifeReferenceHistory(parent:Node,f:WorldV4HUDFrame,actions:WorldV4HUDActions,showAlbum?:()=>void):boolean{
    if(f.panel!=='journal'||!f.lifeView)return false;
    const owner=parent.parent||parent,view=lifePanelView(owner);
    if(!view.journalHistory&&view.journalTab==='memories'&&!view.journalJump)return false;
    if(view.journalJump)historyOffsets.delete(owner);
    view.journalHistory=true;view.journalJump=false;
    const q=LIFE_R5_REFERENCE_PIXELS.history,life=f.lifeView.life,b=new StorySurface(parent,'reference-r5-journal-history',q.width,q.height,'V61Page-journal-history');
    const redraw=(reset=false)=>{historyOffsets.set(owner,reset?0:scroll.controller.getScrollOffset().y);b.page.removeFromParent();b.page.destroy();buildLifeReferenceHistory(parent,f,actions,showAlbum);};
    const act=(id:string)=>{actions.tap?.();actions.action(id);};
    b.background(sr(0,0,q.width,q.height),[q.back,q.heading,q.stamp,...q.tabs,q.body,q.resume]);
    b.button('CloseLifePanel',q.back,()=>{actions.tap?.();view.journalHistory=false;view.journalTab='memories';view.journalJump=false;view.journalExpanded='';historyOffsets.delete(owner);
        b.page.removeFromParent();b.page.destroy();if(showAlbum)showAlbum();else actions.panel('none');});
    b.art('PageHeading',q.heading);b.art('ArchiveStamp',q.stamp);
    const tabs=[['memories','园长手记'],['stories','人物故事'],['chapters','章节回顾']] as const;
    tabs.forEach(([id,label],i)=>{
        const r=q.tabs[i],selected=view.journalTab===id,same=(id==='chapters')===selected;
        // The selected skin changes source, but the paper around the tab must
        // stay at this destination. Its alpha corners cannot reveal the page
        // surround through the rectangular hole in the archive backdrop.
        if(!same)b.art('JournalTabPaper-'+id,r);
        b.button('JournalTabs-'+id,r,()=>{view.journalTab=id;view.journalExpanded='';actions.tap?.();redraw(true);},true,undefined,selected?q.tabs[2]:q.tabs[i===2?0:i]);
        if(!same){const field=sr(r.x+20,r.y+20,r.width-40,r.height-40);b.replace('ArchiveTabLabel-'+id,label,field,selected?sr(588,489,8,44):sr(69,488,8,44),38,undefined,selected?'#FFF8DC':INK);}
    });
    b.button('panel:none',q.resume,()=>act('panel:none'));
    const scroll=b.scroll(q.body,5000),space=scroll.space;
    // A constant paper backing remains under the entire scroll range.
    const scrollPaper=b.art('ArchiveScrollPaper',q.body,sr(82,626,24,104),space);
    let top=q.card.y,usesBlankPaper=false,usesActionPaper=false;
    function panel(id:string,title:string,description:string,height:number,ruled=true){
        const rect=sr(q.card.x,top,q.card.width,height),node=b.node(id,rect,space),scaleY=height/q.card.height;
        node.addComponent(BlockInputEvents);
        const ns:StorySpace={parent:node,dx:q.width/2-rect.x-rect.width/2,dy:rect.y+rect.height/2-q.height/2};
        const map=(r:ReferenceRect)=>sr(rect.x+r.x-q.card.x,rect.y+(r.y-q.card.y)*scaleY,r.width,r.height*scaleY);
        const plainBody=sr(77,747,715,270),holes=[q.cardTitle,q.cardDescription,...(ruled?[...q.rows,...q.checks]:[plainBody])];
        for(const [i,piece] of storySubtract(q.card,holes).entries()){
            const x=Math.max(q.card.x,piece.x-.6),y=Math.max(q.card.y,piece.y-.6),right=Math.min(q.card.x+q.card.width,piece.x+piece.width+.6),bottom=Math.min(q.card.y+q.card.height,piece.y+piece.height+.6),bleed=sr(x,y,right-x,bottom-y);
            b.art('ArchiveCardPaper-'+i,map(bleed),bleed,ns,{polygon:roundedReferencePolygon(q.card,44)});
        }
        if(ruled){q.rows.forEach((r,i)=>b.art('ArchiveRowPaper-'+i,map(r),r,ns,{radius:r.height/2}));q.checks.forEach((r,i)=>b.art('ArchiveMarkerPaper-'+i,map(r),sr(80,827,55,8),ns));}
        else{const dest=map(plainBody);b.artFrom('ArchivePlainPaper','reference-r5-diary-empty',dest,lifeBlankPaperSource(dest),ns);usesBlankPaper=true;}
        const titleBox=map(q.cardTitle),descBox=map(q.cardDescription);
        b.art('ArchiveTitleBrush',titleBox,q.cardTitle,ns);
        b.art('ArchiveTitlePaper',map(sr(222,620,420,51)),sr(204,620,8,51),ns);
        b.art('ArchiveDescriptionPaper',descBox,sr(154,686,9,52),ns);
        b.text('Title',title,titleBox,42,ns,INK,true,1);b.text('Record',description,descBox,31,ns,INK,false,1);
        top+=height+22;
        return{node,space:ns,map,rect};
    }
    if(view.journalTab==='chapters'){
        const epilogue=getLifeEpilogue(life);
        if(epilogue.unlocked){
            const row=panel('StoryEpilogue',epilogue.title,'你亲手留下的改变，都留在这座园里。',610,false);
            const message=sr(row.rect.x+100,row.rect.y+223,610,311);
            b.text('StoryEpilogueIntroduction',epilogue.introduction,message,33,row.space,INK,false,0);
            b.text('EpilogueOpenHint','轻点这封信，看看周伯记住的事',sr(row.rect.x+100,row.rect.y+565,610,26),23,row.space,MUTED,false);
            storyBind(row.node,()=>{view.journalExpanded=view.journalExpanded==='epilogue'?'':'epilogue';actions.tap?.();redraw();});
            if(view.journalExpanded==='epilogue'){
                for(let offset=0;offset<epilogue.memories.length;offset+=3){
                    const detail=panel(offset?'StoryContinuation-'+offset:'StoryContinuation',offset?'一起留下的变化':'园子里的明天',offset?'每一个选择，都有自己的去处。':epilogue.continuation,890);
                    q.rows.forEach((r,i)=>{const memory=epilogue.memories[offset+i],dest=detail.map(r);b.art('MemoryRow-'+i,dest,r,detail.space,{radius:r.height/2});b.text('EndingMemory-'+(memory?.id||i),memory?memory.title+'\n'+memory.text:'',dest,31,detail.space,INK,false);const box=detail.map(q.checks[i]),check=sr(box.x,box.y+(box.height-box.width)/2,box.width,box.width);if(memory)b.art('MemoryTick-'+i,check,q.checks[i],detail.space,{radius:q.checks[i].width/2});});
                }
            }
        }
        for(const chapter of getLifeChronicle(life)){
            const expanded=view.journalExpanded===chapter.id,height=expanded?890:478;
            const row=panel('ChapterReview-'+chapter.id,chapter.title,chapter.status==='locked'?'故事还在前方':chapter.summary,height);
            storyBind(row.node,()=>{view.journalExpanded=expanded?'':chapter.id;actions.tap?.();redraw();});
            q.rows.forEach((r,i)=>{
                const step=chapter.steps[i],dest=row.map(r),mark=row.map(q.checks[i]);
                b.art('ChapterStepPaper-'+i,dest,r,row.space,{radius:r.height/2});
                b.art('ChapterCheckPaper-'+i,mark,sr(80,827,55,8),row.space);
                const at=b.pos(mark,row.space);lifeCheck(row.node,'ChapterStepCheck-'+i,at.x,at.y,!!step?.completed,43);
                const visibleTitle=step?.completed?step.title:chapter.status==='locked'?'故事还在前方':step?.title||'';
                if(expanded&&step?.completed){
                    b.text('StepTitle-'+step.id,visibleTitle,sr(dest.x+14,dest.y+7,dest.width-28,48),35,row.space,INK,true,0);
                    b.text('Outcome-'+step.id,step.outcome,sr(dest.x+14,dest.y+59,dest.width-28,dest.height-65),30,row.space,INK,false,0);
                }else b.text('StepTitle-'+(step?.id||i),visibleTitle,sr(dest.x+14,dest.y+4,dest.width-28,dest.height-8),35,row.space,step?.completed?INK:MUTED,true,0);
            });
        }
    }else if(view.journalTab==='stories'){
        for(const quest of LIFE_SIDE_QUESTS){
            const saved=life.sideQuests[quest.id],index=saved?.stepIndex||0,done=!!saved?.completed||index>=quest.steps.length,unlocked=life.flags.includes(quest.unlockFlag),step=quest.steps[Math.min(index,quest.steps.length-1)];
            const row=panel('Story-'+quest.id,quest.title,done?'这段故事已写下结尾':unlocked?'第 '+(index+1)+' / '+quest.steps.length+' 步':'等待相遇',478,false);
            const copy=sr(row.rect.x+96,row.rect.y+183,623,166);b.text('StoryRecord',done?step.outcome:unlocked?step.dialogue:quest.description,copy,33,row.space,INK,false,0);
            const button=sr(row.rect.x+100,row.rect.y+363,602,80),node=b.node('life:side:'+quest.id,button,row.space),bs:StorySpace={parent:node,dx:q.width/2-button.x-button.width/2,dy:button.y+button.height/2-q.height/2},source=LIFE_R5_REFERENCE_PIXELS.inventory.primary;
            b.artFrom('StoryActionBody','reference-r5-inventory-empty',button,source,bs,{radius:source.height/2});const inset=button.width*source.height/source.width*.5;
            b.artFrom('StoryActionBlank','reference-r5-inventory-empty',sr(button.x+inset,button.y,button.width-inset*2,button.height),sr(source.x+source.height*.75,source.y,5,source.height),bs);
            b.text('StoryActionLabel',done?'这段故事已完成':unlocked?step.verb:'继续主线后相遇',sr(button.x+22,button.y+10,button.width-44,button.height-20),35,bs,'#FFF8DC');
            if(!unlocked||done)node.addComponent(UIOpacity).opacity=145;storyBind(node,()=>act('life:side:'+quest.id),unlocked&&!done);usesActionPaper=true;
        }
        for(const card of (f.cards||[]).filter(card=>card.id.startsWith('visitor-memory-'))){
            const row=panel(card.id,card.title,card.subtitle||'来访的故事',478,false),copy=sr(row.rect.x+96,row.rect.y+183,623,255);b.text('VisitorMemory', [card.description,card.footnote].filter(Boolean).join('\n'),copy,33,row.space,INK,false,0);
        }
    }else{
        const entries=life.journal.length?life.journal.slice().reverse():['从接过钥匙开始，每一步都会留在这里。'];
        entries.forEach((entry,i)=>{const row=panel('Entry-'+i,life.journal.length?'第 '+(life.journal.length-i)+' 则手记':'园长手记','亲手做过的事，都会被记住。',478,false),copy=sr(row.rect.x+96,row.rect.y+183,623,255);b.text('EntryText',entry,copy,35,row.space,INK,false,0);});
    }
    const contentHeight=Math.max(q.body.height,top-q.body.y+10);
    scroll.content.getComponent(UITransform)!.setContentSize(q.body.width,contentHeight);
    scrollPaper.getComponent(UITransform)!.setContentSize(q.body.width,contentHeight);
    const paperAt=b.pos(sr(q.body.x,q.body.y,q.body.width,contentHeight),space);scrollPaper.setPosition(paperAt.x,paperAt.y,0);
    const offset=Math.min(historyOffsets.get(owner)||0,Math.max(0,contentHeight-q.body.height));if(offset)scroll.controller.scrollToOffset(new Vec2(0,offset),0);
    if(usesBlankPaper)referencePageGate(b.page,'reference-r5-diary-empty',{local:true});if(usesActionPaper)referencePageGate(b.page,'reference-r5-inventory-empty',{local:true});
    referencePageGate(b.page,'reference-r5-journal-history');return true;
}

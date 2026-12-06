import { drawReferenceRescue } from './RescueReferenceHUD';
import { Graphics, Node, tween } from 'cc';
import { viewportFor, watchViewport } from './Responsive';
import type { Controls, Frame } from '../contracts/Presentation';
import { v4Color, v4Icon, v4Node } from '../world/v4/WorldV4UIArt';
import type { StationCosmeticPalette } from '../actors/StationView';

/** Native controls, portraits and game facts layered over independent scenery. */
export class RescueHUD {
    private root:Node;
    private content?:Node;
    private frame?:Frame;
    private modal:'hint'|'bonus'|'lesson'|undefined;
    private lessonDismissed=false;
    private tutorialHidden=false;
    private disposed=false;
    private cosmetics:StationCosmeticPalette={};
    constructor(parent:Node,private readonly controls:Controls,private readonly layoutChanged?:(collapsed:boolean)=>void){
        this.root=v4Node(parent,'RescueHUD',0,0,360,640);
        watchViewport(this.root,()=>{if(this.frame)this.draw();});
    }
    setCosmetics(palette:StationCosmeticPalette={}):void {
        const checked:StationCosmeticPalette={};
        for(const key of ['vehicle','platform','cheer','frame'] as const){const value=palette[key];if(value&&/^#[0-9a-f]{6}$/i.test(value.bodyColor)&&/^#[0-9a-f]{6}$/i.test(value.accentColor))checked[key]={...value};}
        if(JSON.stringify(checked)===JSON.stringify(this.cosmetics))return;
        this.cosmetics=checked;if(this.frame?.state.status==='won')this.draw();
    }
    render(frame:Frame):void{
        if(this.disposed)return;
        if(this.frame?.mission.level.id!==frame.mission.level.id){this.modal=undefined;this.lessonDismissed=false;}
        this.frame=frame;
        if(!this.lessonDismissed&&frame.index===160&&frame.moves===0)this.modal='lesson';
        this.draw();
    }
    destroy():void{if(this.disposed)return;this.disposed=true;this.frame=undefined;this.root.destroy();}
    private invoke(fn:()=>void,allowSettled=true,modalAction=false):void{
        const f=this.frame;if(!f||f.busy||f.adPending||(!allowSettled&&f.state.status!=='playing')||(this.modal&&!modalAction))return;fn();
    }
    get tutorialCollapsed():boolean{return this.tutorialHidden;}
    private draw():void{
        const f=this.frame;if(!f||this.disposed)return;
        this.content?.destroy();const page=this.content=v4Node(this.root,'LivePuzzleUI',0,0,360,640),v=viewportFor(this.root);
        drawReferenceRescue(page,f,v,this.controls,{
            hidden:this.tutorialHidden,modal:this.modal,lessonDismissed:this.lessonDismissed,
            invoke:(fn,settled=true,modal=false)=>this.invoke(fn,settled,modal),
            fold:()=>{this.tutorialHidden=!this.tutorialHidden;this.layoutChanged?.(this.tutorialHidden);this.draw();},
            showModal:kind=>{this.modal=kind;this.draw();},
            closeModal:()=>{this.modal=undefined;this.draw();},
            dismissLesson:()=>{this.lessonDismissed=true;this.modal=undefined;this.draw();},
        });
        if(f.state.status==='won'&&!f.busy)this.drawVictoryCosmetics(page,{w:Math.min(384,v.width-16),x:(v.left+v.right)/2,top:v.top-8,bottom:v.bottom+8});
    }
    private drawVictoryCosmetics(page:Node,l:{w:number;x:number;top:number;bottom:number}):void {
        const {w,x,top,bottom}=l,frame=this.cosmetics.frame,cheer=this.cosmetics.cheer;
        if(frame){
            const n=v4Node(page,'EquippedVictoryFrame',x,(top+bottom)/2,w+6,top-bottom),g=n.addComponent(Graphics);
            for(const [inset,color,width] of [[0,frame.bodyColor,5],[6,frame.accentColor,2]] as const){g.strokeColor=v4Color(color);g.lineWidth=width;g.roundRect(-w/2+inset,-(top-bottom)/2+inset,w-inset*2,top-bottom-inset*2,20);g.stroke();}
            for(const sx of [-1,1])for(const sy of [-1,1])v4Icon(n,'leaf',sx*(w/2-11),sy*((top-bottom)/2-11),26,frame.accentColor);
        }
        if(cheer){
            const n=v4Node(page,'EquippedVictoryCheer',x,top-280,w,160),g=n.addComponent(Graphics),clock={t:0};
            const paint=()=>{if(!n.isValid)return;g.clear();for(let i=0;i<22;i++){const px=-w/2+15+i*(w-30)/21+Math.sin(i*2.1+clock.t*4)*9,py=70-(i%5)*18-clock.t*78;g.fillColor=v4Color(i%2?cheer.bodyColor:cheer.accentColor);g.ellipse(px,py,2+i%2,5);g.fill();}};
            paint();const run=tween(clock).to(1.4,{t:1},{onUpdate:paint}).start();n.once(Node.EventType.NODE_DESTROYED,()=>run.stop());
        }
    }
}

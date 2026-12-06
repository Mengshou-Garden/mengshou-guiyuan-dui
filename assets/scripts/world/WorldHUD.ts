import { BlockInputEvents, Button, Color, Graphics, Label, Node, UITransform } from 'cc';
import { fullScreenBounds, viewportFor, watchViewport } from '../ui/Responsive';

export type WorldPanel = 'none' | 'garage' | 'pets' | 'contracts' | 'rewards' | 'settings';
export interface WorldCard {
    id: string;
    title: string;
    description: string;
    footnote: string;
    action: string;
    enabled: boolean;
    selected?: boolean;
}
export interface WorldHudData {
    coins: number;
    parts: number;
    progress: string;
    taskTitle: string;
    taskDescription: string;
    companion: string;
    action: string;
    notice: string;
    panel: WorldPanel;
    cards: WorldCard[];
    panelDescription: string;
    rewardsAvailable: boolean;
    soundOn: boolean;
    musicOn: boolean;
}
export interface WorldHudActions {
    primary(): void;
    guide(): void;
    panel(panel: WorldPanel): void;
    card(id: string): void;
    challenges(): void;
    sound(): void;
    music(): void;
    camera(): void;
    tap(): void;
}

const C = { ink:'#244538', dark:'#193B31', green:'#386A4C', sage:'#8DA475', cream:'#FFF6DF',
    paper:'#F8ECCD', muted:'#7C856C', gold:'#D9B46D', sky:'#DDE9D7', white:'#FFFCF1' };

function color(hex: string, alpha=255): Color {
    return new Color(parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16),alpha);
}
function node(parent: Node, name: string, x: number, y: number, w: number, h: number): Node {
    const n=new Node(name); n.layer=parent.layer; parent.addChild(n); n.setPosition(x,y,0);
    n.addComponent(UITransform).setContentSize(w,h); return n;
}
function plate(parent: Node,name:string,x:number,y:number,w:number,h:number,fill:string,alpha=255,r=14):Node {
    const n=node(parent,name,x,y,w,h),g=n.addComponent(Graphics);
    g.fillColor=color('#11291F',35);g.roundRect(-w/2-1,-h/2-3,w+2,h+2,r);g.fill();
    g.fillColor=color(fill,alpha);g.roundRect(-w/2,-h/2,w,h,r);g.fill();
    return n;
}
function text(parent:Node,name:string,value:string,x:number,y:number,w:number,h:number,size=14,tint=C.ink,bold=false,align=0):Label {
    const n=node(parent,name,x,y,w,h),l=n.addComponent(Label);
    l.string=value;l.fontSize=size;l.lineHeight=size*1.3;l.color=color(tint);l.isBold=bold;
    l.horizontalAlign=align;l.verticalAlign=1;l.enableWrapText=true;l.overflow=2;return l;
}
function icon(parent:Node,kind:string,x:number,y:number,tint=C.cream,scale=1):void {
    const n=node(parent,'Icon-'+kind,x,y,24,24);n.setScale(scale,scale,1);
    const g=n.addComponent(Graphics);g.strokeColor=color(tint);g.fillColor=color(tint);g.lineWidth=1.7;
    if(kind==='garage'){
        g.moveTo(-9,2);g.lineTo(0,9);g.lineTo(9,2);g.stroke();
        g.rect(-7,-8,14,10);g.stroke();g.rect(-3,-8,6,7);g.stroke();
    }else if(kind==='pets'){
        g.ellipse(0,-4,6,5);g.fill();for(const p of [[-7,3],[-2.5,7],[3,7],[8,2]]){g.circle(p[0],p[1],2.4);g.fill();}
    }else if(kind==='contracts'){
        g.roundRect(-8,-10,16,19,3);g.stroke();g.moveTo(-4,4);g.lineTo(4,4);g.moveTo(-4,0);g.lineTo(4,0);g.moveTo(-4,-4);g.lineTo(1,-4);g.stroke();
    }else if(kind==='challenge'){
        g.roundRect(-10,-6,20,12,3);g.stroke();g.circle(-5,-8,2);g.fill();g.circle(5,-8,2);g.fill();
        g.moveTo(-6,1);g.lineTo(6,1);g.stroke();
    }else if(kind==='parts'){
        g.circle(0,0,5);g.stroke();for(let i=0;i<8;i++){const a=i*Math.PI/4;g.moveTo(Math.cos(a)*6,Math.sin(a)*6);g.lineTo(Math.cos(a)*9,Math.sin(a)*9);g.stroke();}
    }else if(kind==='coin'){
        g.circle(0,0,8);g.stroke();g.circle(0,0,5);g.stroke();
    }else if(kind==='camera'){
        g.roundRect(-9,-6,18,13,3);g.stroke();g.circle(0,0,4);g.stroke();g.moveTo(-5,8);g.lineTo(1,8);g.stroke();
    }else if(kind==='close'){
        g.moveTo(-5,-5);g.lineTo(5,5);g.moveTo(-5,5);g.lineTo(5,-5);g.stroke();
    }else if(kind==='guide'){
        g.moveTo(-8,-3);g.lineTo(8,7);g.lineTo(2,-9);g.lineTo(-1,-2);g.close();g.stroke();
    }else if(kind==='settings'){
        for(const yy of [-6,0,6]){g.moveTo(-8,yy);g.lineTo(8,yy);g.stroke();}
        for(const p of [[-3,6],[4,0],[-1,-6]]){g.circle(p[0],p[1],2);g.fill();}
    }
}
function button(parent:Node,name:string,title:string,x:number,y:number,w:number,h:number,fn:()=>void,enabled=true,fill=C.green,tint=C.cream):Node {
    const n=plate(parent,name,x,y,w,h,enabled?fill:'#B4BBA2',255,Math.min(12,h/3));
    const b=n.addComponent(Button);b.interactable=enabled;
    text(n,'Label',title,0,0,w-12,h-4,14,tint,true,1);
    n.on(Button.EventType.CLICK,()=>{if(b.interactable)fn();});return n;
}

/** Cocos canvas UI. The 3D world remains independently rendered underneath. */
export class WorldHUD {
    readonly root:Node;
    private content?:Node;
    private actionLabel?:Label;
    private messageLabel?:Label;
    private data?:WorldHudData;
    private destroyed=false;
    constructor(parent:Node,private readonly actions:WorldHudActions){
        this.root=node(parent,'WorldHUD',0,0,360,640);
        watchViewport(this.root,()=>{if(this.data&&!this.destroyed)this.render(this.data);});
    }
    render(data:WorldHudData):void {
        if(this.destroyed)return;
        this.data=data;
        if(this.content?.isValid){this.content.removeFromParent();this.content.destroy();}
        this.content=node(this.root,'WorldHudContent',0,0,360,640);
        const root=this.content,v=viewportFor(root),top=v.safeTop,bottom=v.safeBottom;
        const header=plate(root,'Brand',-47,top-25,234,37,C.cream,244,13);
        text(header,'WorldName','萌兽归园队',-23,0,172,30,19,C.ink,true);
        const settings=button(root,'WorldSettings','',139,top-25,42,37,()=>this.open('settings'));
        icon(settings,'settings',0,0);
        const coins=plate(root,'Coins',-92,top-69,144,31,C.dark,224,12);
        icon(coins,'coin',-54,0,C.gold,.72);text(coins,'Value',String(data.coins),4,0,95,27,14,C.cream,true);
        const parts=plate(root,'Parts',60,top-69,144,31,C.dark,224,12);
        icon(parts,'parts',-54,0,C.gold,.72);text(parts,'Value',String(data.parts)+' 零件',4,0,95,27,14,C.cream,true);

        const task=plate(root,'CurrentWorldTask',0,top-145,328,105,C.cream,245,16);
        text(task,'Eyebrow','溪谷救援站  /  '+data.progress,-9,34,282,20,10,C.muted,true);
        text(task,'Title',data.taskTitle,-9,13,282,29,17,C.ink,true);
        text(task,'Description',data.taskDescription,-25,-21,251,38,11,C.ink);
        const guide=button(task,'GuideToTask','',136,-19,37,35,()=>{this.actions.tap();this.actions.guide();});
        icon(guide,'guide',0,0,C.cream,.8);

        const camera=button(root,'ResetWorldCamera','',143,bottom+197,35,35,()=>{this.actions.tap();this.actions.camera();},true,C.cream,C.ink);
        icon(camera,'camera',0,0,C.ink,.85);
        if(data.rewardsAvailable){
            button(root,'OpenWorldReward','视频补给',-118,bottom+197,91,33,()=>this.open('rewards'),true,C.cream,C.ink);
        }
        const msg=plate(root,'WorldMessage',0,bottom+152,328,43,C.dark,223,12);
        this.messageLabel=text(msg,'Message',data.notice||('同行伙伴 · '+data.companion+'    点击地面移动'),0,0,302,37,11,C.cream,false,1);
        const primary=button(root,'WorldInteract',data.action,0,bottom+95,328,49,()=>{this.actions.tap();this.actions.primary();});
        this.actionLabel=primary.getChildByName('Label')!.getComponent(Label)!;
        const footer=plate(root,'WorldNavigation',0,bottom+35,344,55,C.cream,248,16);
        const items:[string,string,()=>void][]=[
            ['garage','车库',()=>this.open('garage')],['pets','伙伴',()=>this.open('pets')],
            ['contracts','委托',()=>this.open('contracts')],['challenge','挑战',()=>{this.actions.tap();this.actions.challenges();}],
        ];
        items.forEach(([kind,label,run],i)=>{
            const b=node(footer,'Nav-'+kind,(i-1.5)*83,0,80,51);b.addComponent(Button);b.on(Button.EventType.CLICK,run);
            icon(b,kind,0,7,C.green,.85);text(b,'Text',label,0,-14,75,18,11,C.ink,true,1);
        });
        if(data.panel!=='none')this.modal(root,data);
    }
    private open(panel:WorldPanel):void {this.actions.tap();this.actions.panel(panel);}
    private modal(parent:Node,data:WorldHudData):void {
        const shade=node(parent,'WorldModal',0,0,360,640);fullScreenBounds(shade);
        shade.addComponent(BlockInputEvents);
        const v=viewportFor(shade),g=shade.addComponent(Graphics);g.fillColor=color('#0D261F',150);
        g.rect(v.left,v.bottom,v.width,v.height);g.fill();
        const h=450,center=(v.safeTop+v.safeBottom)/2;
        const panel=plate(shade,'WorldPanel',0,center,340,h,C.cream,255,22);
        const names:Record<string,string>={garage:'救援车库',pets:'我的萌兽伙伴',contracts:'溪谷委托',rewards:'额外补给',settings:'声音与操作'};
        text(panel,'PanelTitle',names[data.panel],-24,190,272,33,23,C.ink,true);
        const close=button(panel,'CloseWorldPanel','',142,192,31,31,()=>this.actions.panel('none'),true,C.paper,C.ink);
        icon(close,'close',0,0,C.ink,.8);
        text(panel,'PanelDescription',data.panelDescription,0,148,300,40,11,C.muted);
        if(data.panel==='settings'){
            button(panel,'ToggleWorldSound','操作音效  ·  '+(data.soundOn?'开':'关'),0,65,294,57,()=>this.actions.sound());
            button(panel,'ToggleWorldMusic','园区音乐  ·  '+(data.musicOn?'开':'关'),0,-9,294,57,()=>this.actions.music());
            text(panel,'ControlsHelp','点击地面走动\n拖动画面调整视角\n靠近目标后点击下方互动按钮',0,-113,285,95,14,C.ink,false,1);
            return;
        }
        if(!data.cards.length){text(panel,'EmptyCards',data.panel==='rewards'?'当前没有待领取的额外补给。':'完成营地的救援任务后，这里会有新的内容。',0,25,280,100,15,C.ink,false,1);return;}
        data.cards.slice(0,3).forEach((card,i)=>{
            const row=plate(panel,'Card-'+card.id,0,73-i*100,306,92,card.selected?C.sky:C.paper,255,13);
            text(row,'CardTitle',card.title,-40,27,205,25,16,C.ink,true);
            text(row,'CardBody',card.description,-43,0,201,32,10,C.ink);
            text(row,'CardFootnote',card.footnote,-42,-29,200,19,10,C.muted);
            button(row,'CardAction-'+card.id,card.action,105,-2,76,35,()=>{this.actions.tap();this.actions.card(card.id);},card.enabled);
        });
        text(panel,'PanelFooter',data.panel==='garage'?'改装后的装备会直接出现在救援车上。':
            data.panel==='pets'?'每次选择一位同行伙伴，一起发现溪谷的秘密。':
            data.panel==='rewards'?'自愿观看；提前关闭不会影响已获得的任务奖励。':'完成委托目标后，回到营地告示板领取报酬。',0,-197,300,34,10,C.muted,false,1);
    }
    updateAction(value:string):void {if(this.actionLabel)this.actionLabel.string=value;}
    updateNotice(value:string):void {if(this.messageLabel)this.messageLabel.string=value;}
    destroy():void {this.destroyed=true;if(this.root.isValid){this.root.removeFromParent();this.root.destroy();}}
}

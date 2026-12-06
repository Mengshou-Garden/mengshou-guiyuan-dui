import { Color, Graphics, Node, UITransform } from 'cc';

function fill(g:Graphics, colour:string):void { g.fillColor = new Color().fromHEX(colour); }
function slab(g:Graphics,x:number,y:number,w:number,h:number,colour:string,r=2):void {
    fill(g,colour); g.roundRect(x,y,w,h,r); g.fill();
}
function oval(g:Graphics,x:number,y:number,rx:number,ry:number,colour:string):void {
    fill(g,colour);g.ellipse(x,y,rx,ry);g.fill();
}
function polygon(g:Graphics,colour:string,...points:number[]):void {
    fill(g,colour);g.moveTo(points[0],points[1]);
    for(let i=2;i<points.length;i+=2)g.lineTo(points[i],points[i+1]);
    g.close();g.fill();
}
function post(g:Graphics,x:number,y:number,h:number):void {
    slab(g,x,y,5,h,'#7B5033');slab(g,x+1,y+2,2,h-3,'#C9945E',1);
}
function water(g:Graphics,ice=false):void {
    oval(g,0,-3,25,9,ice?'#ABCDD0':'#9E9674');
    oval(g,0,-1,24,9,ice?'#E4F5F9':'#CAB995');oval(g,1,0,20,6,'#74BDCD');
    oval(g,-7,2,7,1,'#ECFCF1');oval(g,8,-1,5,0.8,'#C3EFF2');
}
function leaves(g:Graphics,x:number,y:number):void {
    oval(g,x-4,y,5,3,'#629352');oval(g,x+1,y+3,4,3,'#83A657');
}
function platform(g:Graphics):void {
    for(const x of [-21,14])post(g,x,-8,24);
    polygon(g,'#8C5939',-26,15,15,19,25,14,-18,9);
    polygon(g,'#D8AD72',-26,18,14,23,25,17,-17,12);
    post(g,-24,15,10);post(g,13,19,10);slab(g,-23,24,40,3,'#AA794C',1);
}
function hut(g:Graphics):void {
    platform(g);slab(g,-15,17,28,13,'#DBAA6E');slab(g,-5,17,7,10,'#684F3E');
    polygon(g,'#5A8354',-23,28,-3,42,20,29,1,26);
    polygon(g,'#8EAD69',-23,28,-3,42,4,40,-10,29);
}
function bench(g:Graphics):void {
    post(g,-20,-8,16);post(g,13,-8,16);slab(g,-25,4,50,6,'#A36C44');
    slab(g,-24,7,48,4,'#E2B57D');post(g,-18,7,11);post(g,13,7,11);
    slab(g,-24,15,47,6,'#D4A470');
}
function path(g:Graphics):void {
    for(let i=0;i<5;i++)oval(g,-20+i*9,2+Math.sin(i)*3,7,4,i%2?'#DABF97':'#C4AD89');
    for(const dir of [-1,1]){
        leaves(g,dir*16,9);
        for(const d of [-2,0,2])oval(g,dir*15+d,11+Math.abs(d),2.5,2.4,'#F2AC88');
        oval(g,dir*15,12,1.4,1.5,'#FFE094');
    }
}
function vines(g:Graphics):void {
    post(g,-21,-5,32);post(g,16,-5,32);slab(g,-23,23,45,5,'#A67846');
    g.strokeColor=new Color().fromHEX('#598859');g.lineWidth=2.5;
    for(const x of [-13,-4,5,13]){g.moveTo(x,24);g.quadraticCurveTo(x-3,12,x+1,1);g.stroke();leaves(g,x,13);}
}
function slide(g:Graphics):void {
    polygon(g,'#7DB6C9',-25,-3,-19,19,-9,24,-4,20,2,8,21,-1,24,-4,14,-6,-6,3,-13,15,-17,-5);
    polygon(g,'#E3F7FB',-20,19,-9,26,-2,22,4,11,23,1,22,-2,1,7,-6,19,-11,21,-18,16);
}
function feed(g:Graphics):void {
    post(g,-18,-7,13);post(g,14,-7,13);
    polygon(g,'#A67248',-23,9,20,10,15,-1,-17,-2);
    polygon(g,'#E5BF73',-23,9,-15,15,17,15,23,11,-15,7);
    for(const x of [-15,-8,-1,6,12])polygon(g,'#9BAC63',x,11,x-3,20,x+2,16,x+5,21,x+3,11);
}

/** 显示玩家已经建成的设施，每次升级在原景物上增加一处。 */
export function placeWorks(parent:Node,habitat:number,stage:number,from=0):void {
    const plans=[[(g:Graphics)=>water(g),bench,path],[platform,vines,hut],[(g:Graphics)=>water(g,true),slide,platform],[feed,(g:Graphics)=>water(g),hut]];
    const slots=[[-93,-12],[74,10],[-31,29]];
    for(let i=from;i<stage;i++){
        const n=new Node('BuiltFacility'+(i+1));parent.addChild(n);n.layer=parent.layer;
        n.addComponent(UITransform).setContentSize(62,52);n.setPosition(slots[i][0],slots[i][1]);
        const g=n.addComponent(Graphics);oval(g,0,-6,24,5,'#55482F54');plans[habitat][i](g);
    }
}

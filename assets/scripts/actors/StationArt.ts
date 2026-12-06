import { Color, Graphics, Node } from 'cc';
import { caption, group, pic } from '../ui/LockedUI';
import { sizes } from './StationSizes';

export type Point = readonly [number, number];
export type Rect = readonly [number, number, number, number];

export const names: Record<string, string> = {
    rabbit:'兔子', monkey:'猴子', penguin:'企鹅', fox:'狐狸', otter:'水獭', giraffe:'长颈鹿', elephant:'大象',
};
export const facility: Record<string, string> = { cold:'冷藏', water:'水槽', tall:'高顶' };

export function art(p: Node, id: string, key: string, x: number, y: number, w: number, h: number): Node {
    return pic(p, id, 'uistation', key, x, y, w, h);
}

export function fit(key: string, cx: number, bottom: number, maxW: number, maxH: number): Rect {
    const [w,h] = sizes[key];
    const scale = Math.min(maxW/w, maxH/h);
    return [cx-w*scale/2, bottom-h*scale, w*scale, h*scale];
}

export function plaque(p: Node, id: string, title: string, x: number, y: number, w: number, h: number, size: number): void {
    art(p, id+'Plate', 'enamel-normal', x-0.032*w, y-0.08*h, w*1.064, h*1.32);
    caption(p,id,title,x+5,y,w-10,h,size,{bold:true,color:'#FFF3D0'});
}

export function ink(p: Node, name: string): Graphics {
    const n=group(p,name);
    // Draw in the same source-pixel coordinates as the locked plates (downward Y).
    n.setPosition(-180,320);
    n.setScale(1/3,-1/3,1);
    return n.addComponent(Graphics);
}

export function line(g: Graphics, color: string, width: number, from: Point, to: Point): void {
    g.strokeColor=new Color().fromHEX(color);
    g.lineWidth=width;
    g.moveTo(from[0],from[1]);g.lineTo(to[0],to[1]);g.stroke();
}

export function ring(g: Graphics, cx: number, cy: number, w: number, h: number, hint: boolean): void {
    if(!hint){
        g.strokeColor=new Color().fromHEX('#F0AD59');
        g.lineWidth=11;g.ellipse(cx,cy,w/2,h/2);g.stroke();
        return;
    }
    g.lineWidth=18; g.strokeColor=new Color().fromHEX('#64F39865');
    g.roundRect(cx-w/2,cy-h/2,w,h,Math.min(20,h/3));g.stroke();
    g.lineWidth=6;g.strokeColor=new Color().fromHEX('#B2FFD5');g.roundRect(cx-w/2,cy-h/2,w,h,Math.min(20,h/3));g.stroke();
}

export function shadow(g: Graphics,cx:number,y:number,w:number):void {
    for(const [factor,alpha] of [[.72,'23'],[.64,'34'],[.54,'3A']] as const){
        g.fillColor=new Color().fromHEX('#352817'+alpha);
        g.ellipse(cx,y,w*factor/2,Math.min(12,w*.045)*factor);g.fill();
    }
}

export function place(n:Node,x:number,y:number):void { n.setPosition(x/3-180,320-y/3); }
export function center(rect:Rect):Point { return [rect[0]+rect[2]/2,rect[1]+rect[3]/2]; }

export function remove(n?:Node|null):void {
    if(n?.isValid){n.removeFromParent();n.destroy();}
}

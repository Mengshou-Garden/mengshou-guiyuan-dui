import { Button, Color, Graphics, Label, Node, Rect, Size, Sprite, SpriteFrame, UIOpacity, UITransform, Vec2 } from 'cc';
import { getReferenceSprite } from '../v42/ReferenceAssets';
import { uiV61Frame } from '../../ui/UIV61Assets';

/** Live native UI laid over the approved paper/enamel materials. Text, controls,
 * clipping and timers remain Cocos components, never a flattened target image. */
export const WORLD_V4_PALETTE = {
    ink: '#214E25', forest: '#315B37', deep: '#1D3C2A', green: '#397628',
    lightGreen: '#66844E', sage: '#A7B18A', cream: '#FFF5DD', paper: '#F7E8C4',
    paperLight: '#FFF8E6', sand: '#E7D1A3', brass: '#CCA45E', brassLight: '#E9C981',
    muted: '#78806A', white: '#FFFCF2', track: '#D6C7A1', rose: '#A86A51',
} as const;

export type WorldV4Icon = 'paw' | 'coin' | 'parts' | 'settings' | 'bus' | 'camp' |
    'house' | 'book' | 'compass' | 'hammer' | 'winch' | 'tyres' | 'cabin' | 'rabbit' |
    'monkey' | 'penguin' | 'snow' | 'sound' | 'music' | 'back' | 'close' | 'rotate' |
    'clock' | 'check' | 'lock' | 'arrow' | 'map' | 'flag' | 'leaf' | 'gift' | 'tools' |
    'decor' | 'water' | 'play' | 'exit' | 'enter' | 'camera' | 'box' | (string & {});

export function v4Color(value: string, alpha = 255): Color {
    const result = new Color().fromHEX(value);
    result.a = alpha;
    return result;
}

export function v4Node(parent: Node, name: string, x: number, y: number, width: number, height: number): Node {
    const node = new Node(name);
    node.layer = parent.layer;
    parent.addChild(node);
    node.setPosition(x, y, 0);
    node.addComponent(UITransform).setContentSize(width, height);
    return node;
}

export function v4Text(parent: Node, name: string, value: string, x: number, y: number,
    width: number, height: number, size = 14, color: string = WORLD_V4_PALETTE.ink,
    bold = false, align: 0 | 1 | 2 = 0): Label {
    const label = v4Node(parent, name, x, y, width, height).addComponent(Label);
    label.string = value;
    label.fontSize = size;
    label.lineHeight = Math.round(size * 1.35);
    label.color = v4Color(color);
    label.isBold = bold;
    label.fontFamily = '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
    if (bold) {
        // A very small letterpress highlight keeps dark labels embedded in the
        // warm paper; cream lettering has the enamel plaque's soft lower shade.
        label.enableShadow = true;
        const light = color === WORLD_V4_PALETTE.cream || color === WORLD_V4_PALETTE.white;
        label.shadowColor = v4Color(light ? '#18351E' : '#FFFBE9', light ? 160 : 155);
        label.shadowOffset = new Vec2(0, light ? -1 : -.6);
        label.shadowBlur = light ? .6 : 0;
    }
    label.horizontalAlign = align;
    label.verticalAlign = 1;
    label.enableWrapText = true;
    label.overflow = 2; // Label.Overflow.SHRINK: long translations stay inside the card.
    return label;
}

type Surface = 'paper' | 'green' | 'gold' | 'quiet' | 'dark';

export type WorldV4SkinName = 'paper-panel' | 'paper-pill' | 'green-pill' | 'green-primary' | 'gold-pill' | 'compass';

/** Insets are fractions of the original untrimmed, normalized PNG. Reference
 * assets are preloaded once by the shared resource layer before the world opens. */
export const WORLD_V4_UI_SKINS: Readonly<Record<WorldV4SkinName, {
    sliced: boolean; insets: readonly [number, number, number, number];
    crop?: readonly [number, number, number, number];
}>> = {
    'paper-panel': { sliced: true, insets: [1 / 8, 1 / 8, 1 / 8, 1 / 8], crop: [24 / 768, 28 / 768, 720 / 768, 712 / 768] },
    // The horizontal cuts sit beyond each complete curved cap. Vertical cuts
    // almost meet at the straight centre, so resizing never turns a cap into a
    // pointed diamond. Insets are relative to the cropped source, not the PNG.
    'paper-pill': { sliced: true, insets: [.22, .22, .49, .49], crop: [10 / 768, 18 / 224, 748 / 768, 190 / 224] },
    'green-pill': { sliced: true, insets: [.22, .22, .49, .49], crop: [16 / 768, 16 / 224, 736 / 768, 196 / 224] },
    'green-primary': { sliced: true, insets: [.3, .3, .26, .26], crop: [14 / 384, 30 / 448, 354 / 384, 385 / 448] },
    'gold-pill': { sliced: true, insets: [.22, .22, .49, .49] },
    compass: { sliced: false, insets: [0, 0, 0, 0] },
};

/** Each sliced SpriteFrame is a light view of the shared texture. Its source
 * pixel borders are preserved, while a child-node scale maps them into logical
 * UI pixels. Merely assigning 96px insets to a 32px button collapses its centre. */
export function v4Skin(parent: Node, skin: WorldV4SkinName, width: number, height: number,
    corner = 18): Node {
    const node = v4Node(parent, `Skin-${skin}`, 0, 0, width, height);
    const modern = skin === 'paper-panel' ? uiV61Frame('reference-controls',0,3,2,[51/512,76/512,430/512,390/512])
        : skin === 'paper-pill' ? uiV61Frame('reference-controls',3,3,2,[40/512,163/512,457/512,171/512])
        : skin === 'green-pill' || skin === 'green-primary' ? uiV61Frame('reference-controls',5,3,2,[7/512,162/512,474/512,178/512])
        : skin === 'gold-pill' ? uiV61Frame('reference-controls',2,3,2,[13/512,186/512,456/512,169/512]) : undefined;
    const source = modern || getReferenceSprite(skin === 'gold-pill' ? 'paper-pill' : skin);
    if (!source) return node; // The shared startup gate owns the visible retry page.
    const definition = WORLD_V4_UI_SKINS[skin];
    const sprite = node.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.trim = false;
    if (!definition.sliced) {
        sprite.type = Sprite.Type.SIMPLE;
        sprite.spriteFrame = source;
        return node;
    }
    const frame: SpriteFrame = source.clone();
    frame.packable = false;
    if (definition.crop && !modern) {
        const [x, y, w, h] = definition.crop, sourceRect = source.rect;
        frame.rect = new Rect(sourceRect.x + sourceRect.width * x, sourceRect.y + sourceRect.height * y,
            sourceRect.width * w, sourceRect.height * h);
        frame.originalSize = new Size(frame.rect.width, frame.rect.height);
        frame.offset = new Vec2(0, 0);
    }
    const [left, right, top, bottom] = modern ? (skin === 'paper-panel' ? [.14,.14,.14,.14] : [.22,.22,.47,.47]) : definition.insets;
    frame.insetLeft = frame.rect.width * left;
    frame.insetRight = frame.rect.width * right;
    frame.insetTop = frame.rect.height * top;
    frame.insetBottom = frame.rect.height * bottom;
    const scale = Math.min(1, Math.max(1, corner) / Math.max(1, frame.insetTop),
        width / Math.max(1, frame.insetLeft + frame.insetRight + 2),
        height / Math.max(1, frame.insetTop + frame.insetBottom + 2));
    node.setScale(scale, scale, 1);
    node.getComponent(UITransform)!.setContentSize(width / scale, height / scale);
    sprite.type = Sprite.Type.SLICED;
    sprite.spriteFrame = frame;
    node.once(Node.EventType.NODE_DESTROYED, () => frame.destroy());
    return node;
}

/** The actual GPT-generated paper/enamel material is independently sliced behind
 * live labels and hit targets. No substitute line-art skin masks a load failure. */
export function v4Plate(parent: Node, name: string, x: number, y: number, width: number,
    height: number, surface: Surface = 'paper', radius = 13): Node {
    const node = v4Node(parent, name, x, y, width, height);
    if (surface === 'quiet') return node;
    const green = surface === 'green' || surface === 'dark';
    const pill = height < 75 && width > height * 1.7 && name !== 'CurrentTask';
    const skin = surface === 'gold' ? 'gold-pill' : green ? (pill ? 'green-pill' : 'green-primary') : (pill ? 'paper-pill' : 'paper-panel');
    v4Skin(node, skin, width, height, Math.min(radius, height * .46, width * .3));
    return node;
}

export function v4Rule(parent: Node, x: number, y: number, width: number, color: string = WORLD_V4_PALETTE.sand): Node {
    const node = v4Node(parent, 'Divider', x, y, width, 1);
    const g = node.addComponent(Graphics);
    g.lineWidth = 0.8;
    g.strokeColor = v4Color(color);
    g.moveTo(-width / 2, 0); g.lineTo(width / 2, 0); g.stroke();
    return node;
}

/** Only the construction thumbnails have illustrated reference art; companion
 * navigation icons keep their recognizable native silhouettes. */
export function v4ProjectIcon(parent: Node, name: WorldV4Icon, x: number, y: number, size = 44): Node {
    const key = name === 'winch' ? 'thumbnail-winch' : name === 'rabbit' || name === 'house'
        ? 'thumbnail-rabbit-house' : name === 'penguin' ? 'thumbnail-penguin-pool' : '';
    if (!key) return v4Icon(parent, name, x, y, size * .8, WORLD_V4_PALETTE.ink);
    const node = v4Node(parent, `Thumbnail-${name}`, x, y, size, size);
    const frame = getReferenceSprite(key);
    if (frame) {
        const sprite = node.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.type = Sprite.Type.SIMPLE;
        sprite.trim = false;
        sprite.spriteFrame = frame;
    }
    return node;
}

/** Approved transparent companion portraits, shared from the startup preload.
 * Inspection and following are separate UI states; this function owns neither. */
export function v4Portrait(parent: Node, id: string, x: number, y: number, size = 64): Node {
    const node = v4Node(parent, `Portrait-${id}`, x, y, size, size);
    const frame = getReferenceSprite(`portrait-${id}`);
    if (frame) {
        const sprite = node.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.type = Sprite.Type.SIMPLE;
        sprite.trim = false;
        sprite.spriteFrame = frame;
    }
    return node;
}

/** Small native silhouette icons remain crisp at all portrait aspect ratios. */
export function v4Icon(parent: Node, name: WorldV4Icon, x: number, y: number, size = 24,
    ink: string = WORLD_V4_PALETTE.ink): Node {
    const node = v4Node(parent, `Icon-${name}`, x, y, size, size);
    if (name === 'compass') { v4Skin(node, 'compass', size, size); return node; }
    const illustrated:Record<string,number>={book:0,paw:1,hammer:2,box:3,backpack:3,coin:4,parts:5,
        settings:6,location:7,rotate:8,reset:9,camera:9,leaf:10,hint:11};
    const frame=illustrated[name]===undefined?undefined:uiV61Frame('reference-icons',illustrated[name],4,3,[1/18,0,8/9,1]);
    if(frame){const sprite=node.addComponent(Sprite);sprite.sizeMode=Sprite.SizeMode.CUSTOM;sprite.trim=false;sprite.spriteFrame=frame;return node;}
    const g = node.addComponent(Graphics);
    const s = size / 24;
    g.lineWidth = 2.3 * s;
    g.strokeColor = v4Color(ink);
    g.fillColor = v4Color(ink);
    const line = (points: number[]) => {
        g.moveTo(points[0] * s, points[1] * s);
        for (let i = 2; i < points.length; i += 2) g.lineTo(points[i] * s, points[i + 1] * s);
        g.stroke();
    };
    const polygon = (points: number[], fill = true) => {
        g.moveTo(points[0] * s, points[1] * s);
        for (let i = 2; i < points.length; i += 2) g.lineTo(points[i] * s, points[i + 1] * s);
        g.close(); if (fill) g.fill(); else g.stroke();
    };
    const circle = (x: number, y: number, r: number, fill = false) => {
        g.circle(x * s, y * s, r * s); if (fill) g.fill(); else g.stroke();
    };
    const rect = (x: number, y: number, w: number, h: number, r = 1, fill = false) => {
        g.roundRect(x * s, y * s, w * s, h * s, r * s); if (fill) g.fill(); else g.stroke();
    };
    const paw = () => {
        g.ellipse(0, -3 * s, 5.6 * s, 4.6 * s); g.fill();
        circle(-7, 3, 2.8, true); circle(-2.5, 7, 2.7, true);
        circle(3.2, 7, 2.7, true); circle(7.2, 2, 2.6, true);
    };
    switch (name) {
        case 'paw': paw(); break;
        case 'coin':
            g.fillColor = v4Color('#A46A19'); circle(0, -.9, 11, true);
            g.fillColor = v4Color('#FFDE6D'); circle(0, .2, 10.6, true);
            g.fillColor = v4Color('#F2A821'); circle(0, -.2, 8.9, true);
            g.fillColor = v4Color('#FFC941'); circle(-.35, .6, 8.2, true);
            g.strokeColor = v4Color('#FFF0A3'); g.lineWidth = 1.1 * s; circle(0, .2, 8.9);
            g.fillColor = v4Color('#FFE887'); node.setScale(1, 1, 1);
            g.ellipse(0, -2 * s, 3.8 * s, 3 * s); g.fill();
            circle(-4.8, 2.5, 1.9, true); circle(-1.6, 5, 1.8, true); circle(2.1, 5, 1.8, true); circle(5, 2, 1.8, true); break;
        case 'parts': case 'settings': {
            const pts: number[] = [];
            for (let i = 0; i < 32; i++) {
                const a = i * Math.PI / 16, r = i % 4 === 1 || i % 4 === 2 ? 10.5 : 8;
                pts.push(Math.cos(a) * r, Math.sin(a) * r);
            }
            if (name === 'parts') g.fillColor = v4Color('#A2AA9B');
            polygon(pts);
            if (name === 'parts') {
                g.strokeColor = v4Color('#E2E5D9'); g.lineWidth = .9 * s; g.stroke();
                g.fillColor = v4Color('#D7DBCE'); circle(0, 0, 6.1, true);
                g.fillColor = v4Color('#5B6857'); circle(0, -.2, 4.5, true);
                g.strokeColor = v4Color('#F2F0DF'); g.lineWidth = .6 * s; circle(0, .2, 5);
            } else {
                g.fillColor = v4Color(WORLD_V4_PALETTE.forest); circle(0, 0, 4.5, true);
            }
            break;
        }
        case 'bus':
            rect(-10, -7, 20, 17, 4, true); circle(-6,-8,2.6,true); circle(6,-8,2.6,true);
            g.fillColor = v4Color(ink === WORLD_V4_PALETTE.cream ? WORLD_V4_PALETTE.forest : WORLD_V4_PALETTE.paperLight);
            rect(-7.5, 1, 6, 6, 1, true); rect(1.5, 1, 6, 6, 1, true);
            circle(-6,-4,1.35,true); circle(6,-4,1.35,true); break;
        case 'cabin':
            rect(-10, -8, 20, 15, 2.5, true); polygon([-9,9,-7,12,7,12,9,9]);
            g.fillColor = v4Color(ink === WORLD_V4_PALETTE.cream ? WORLD_V4_PALETTE.forest : WORLD_V4_PALETTE.paperLight);
            rect(-7, 0, 5, 4, .5, true); rect(2, 0, 5, 4, .5, true); break;
        case 'camp':
            polygon([-10,-8,0,8,10,-8]); g.fillColor = v4Color(WORLD_V4_PALETTE.paper);
            polygon([-3,-8,0,0,3,-8]); g.fillColor = v4Color(WORLD_V4_PALETTE.brassLight);
            polygon([0,8,0,12,7,10]); break;
        case 'house':
            polygon([-11,1,0,11,11,1]); rect(-8,-10,16,12,1); rect(-2,-10,4,7,1); break;
        case 'clipboard':
            rect(-7,-10,14,18,1.5);rect(-3.5,7,7,4,1,true);
            line([-3,3,4,3]);line([-3,-1,4,-1]);line([-3,-5,4,-5]);break;
        case 'layers':
            polygon([-10,4,0,9,10,4,0,-1],false);
            line([-10,-2,0,-7,10,-2]);line([-10,-7,0,-12,10,-7]);break;
        case 'bag-outline':
            rect(-8,-10,16,17,4);rect(-4,7,8,4,2);
            line([-7,0,7,0]);line([-2,3,-2,-3,2,-3,2,3]);break;
        case 'book':
            line([0,-9,0,8]); polygon([-1,7,-9,9,-10,-7,-1,-9],false); polygon([1,7,9,9,10,-7,1,-9],false); break;
        case 'compass': case 'map':
            if(name==='map'){polygon([-10,-8,-4,-5,3,-8,10,-5,10,9,3,6,-4,9,-10,6],false);line([-4,-5,-4,9]);line([3,-8,3,6]);}
            else {circle(0,0,10);g.fillColor=v4Color(WORLD_V4_PALETTE.brassLight);polygon([-4,-5,5,7,2,-3]);g.fillColor=v4Color('#E57354');polygon([-4,-5,5,7,-2,3]);circle(0,0,1.5,true);} break;
        case 'hammer': case 'tools':
            polygon([-9,-7,-6,-10,4,2,1,5]); polygon([-2,7,3,12,11,4,6,-1]); break;
        case 'winch':
            rect(-9,-4,18,10,2); for(let i=-6;i<=6;i+=3)line([i,-3,i,5]);
            line([-11,-7,-11,8]); line([11,-7,11,8]); line([0,-4,0,-8,4,-10,7,-7]); break;
        case 'tyres':
            circle(0,0,10); circle(0,0,5); circle(0,0,1.5,true);
            for(let i=0;i<8;i++){const a=i*Math.PI/4;line([Math.cos(a)*7,Math.sin(a)*7,Math.cos(a+.15)*10,Math.sin(a+.15)*10]);}break;
        case 'rabbit':
            g.ellipse(-4*s,8*s,2.6*s,6*s);g.fill();g.ellipse(4*s,8*s,2.6*s,6*s);g.fill();
            g.ellipse(0,-2*s,8*s,7*s);g.fill();g.fillColor=v4Color(WORLD_V4_PALETTE.cream);circle(-3,-1,1,true);circle(3,-1,1,true);break;
        case 'monkey':
            circle(-8,1,4,true);circle(8,1,4,true);circle(0,1,8,true);
            g.fillColor=v4Color(WORLD_V4_PALETTE.cream);g.ellipse(0,-1*s,5.8*s,5*s);g.fill();
            g.fillColor=v4Color(ink);circle(-2,1,1,true);circle(2,1,1,true);line([-2,-3,0,-4,2,-3]);break;
        case 'penguin':
            g.ellipse(0,-1*s,7.5*s,10*s);g.fill();polygon([-6,2,-11,-5,-6,-3]);polygon([6,2,11,-5,6,-3]);
            g.fillColor=v4Color(WORLD_V4_PALETTE.cream);g.ellipse(0,-3*s,4.8*s,6.3*s);g.fill();
            g.fillColor=v4Color(WORLD_V4_PALETTE.brass);polygon([-2,2,2,2,0,-1]);break;
        case 'sound':
            polygon([-10,-3,-6,-3,0,-9,0,9,-6,3,-10,3]);
            g.arc(-3*s,0,10*s,-.65,.65,false);g.stroke();
            g.arc(-3*s,0,15*s,-.65,.65,false);g.stroke();break;
        case 'music':
            polygon([-5,5,-5,9,9,12,9,8]);line([-4,-5,-4,8]);line([8,-3,8,10]);
            g.ellipse(-6.5*s,-6*s,3.7*s,2.8*s);g.fill();g.ellipse(5.5*s,-4*s,3.7*s,2.8*s);g.fill();break;
        case 'back':line([4,8,-4,0,4,-8]);break;
        case 'arrow':line([-3,7,4,0,-3,-7]);break;
        case 'close':line([-6,-6,6,6]);line([-6,6,6,-6]);break;
        case 'check':line([-8,0,-2,-6,9,7]);break;
        case 'clock':circle(0,0,10);line([0,6,0,0,5,-3]);break;
        case 'lock':rect(-7,-9,14,12,2);g.arc(0,3*s,5*s,0,Math.PI,false);g.stroke();circle(0,-2,1.5,true);line([0,-2,0,-6]);break;
        case 'rotate':case 'camera':
            if(name==='camera'){rect(-10,-7,20,14,3);circle(1,0,4);rect(-7,7,7,3,1,true);}
            else {g.arc(0,0,8*s,-.5,Math.PI*1.55,false);g.stroke();polygon([-10,1,-8,-7,-3,-2]);}break;
        case 'leaf':g.ellipse(0,0,5*s,10*s);g.fill();g.strokeColor=v4Color(WORLD_V4_PALETTE.cream);line([0,-8,0,7]);break;
        case 'decor':
            rect(-10,-2,12,4,1);line([-8,-2,-10,-8]);line([0,-2,2,-8]);line([-9,1,-9,8,1,8,1,1]);
            rect(6,-8,6,6,1,true);line([9,-2,9,5]);g.ellipse(6*s,6*s,3*s,1.8*s);g.fill();g.ellipse(11*s,8*s,3*s,1.8*s);g.fill();break;
        case 'flag':line([-6,-10,-6,10]);polygon([-5,9,8,6,-5,2]);break;
        case 'snow':
            for(let i=0;i<3;i++){const a=i*Math.PI/3;line([-9*Math.cos(a),-9*Math.sin(a),9*Math.cos(a),9*Math.sin(a)]);}break;
        case 'water':polygon([0,11,-7,-1,-6,-7,0,-10,6,-7,7,-1]);break;
        case 'gift':rect(-9,-9,18,14,1);rect(-11,4,22,4,1);line([0,-9,0,8]);g.ellipse(-4*s,10*s,4*s,2.5*s);g.stroke();g.ellipse(4*s,10*s,4*s,2.5*s);g.stroke();break;
        case 'box':polygon([-10,5,0,10,10,5,10,-6,0,-11,-10,-6],false);line([-10,5,0,0,10,5]);line([0,0,0,-11]);line([-5,8,5,2,5,-2]);break;
        case 'enter':case 'exit':rect(-9,-10,10,20,1);line([-3,0,11,0]);line([6,5,11,0,6,-5]);break;
        case 'play':polygon([-6,-9,-6,9,10,0]);break;
        case 'star':{
            const points:number[]=[];
            for(let i=0;i<10;i++){const a=Math.PI/2+i*Math.PI/5,r=i%2?4.8:11;points.push(Math.cos(a)*r,Math.sin(a)*r);}
            polygon(points);break;
        }
        default:paw();break;
    }
    return node;
}

export interface WorldV4NativeButton { node: Node; button: Button; label: Label; opacity: UIOpacity; }

export function v4Button(parent: Node, name: string, title: string, x: number, y: number,
    width: number, height: number, invoke: () => void,
    options: { surface?: Surface; icon?: WorldV4Icon; enabled?: boolean; size?: number; iconOnly?: boolean; iconSize?: number } = {}): WorldV4NativeButton {
    const surface = options.surface ?? 'green';
    const node = v4Plate(parent, name, x, y, width, height, surface, Math.min(17, height / 2));
    const button = node.addComponent(Button);
    button.transition = 0;
    button.interactable = options.enabled !== false;
    const opacity = node.addComponent(UIOpacity);
    opacity.opacity = button.interactable ? 255 : 135;
    const ink = surface === 'green' || surface === 'dark' ? WORLD_V4_PALETTE.cream : WORLD_V4_PALETTE.ink;
    if (options.icon) v4Icon(node, options.icon, options.iconOnly ? 0 : -width / 2 + 24, 0, options.iconSize ?? Math.min(height - 14, 24), ink);
    const withIcon = options.icon && !options.iconOnly;
    const label = v4Text(node, 'Label', options.iconOnly ? '' : title, withIcon ? 10 : 0, 0,
        width - (withIcon ? 48 : 18), height - 8, options.size ?? 15, ink, true, 1);
    node.on(Button.EventType.CLICK, () => { if (button.interactable) invoke(); });
    return { node, button, label, opacity };
}

export function v4Progress(parent: Node, name: string, x: number, y: number, width: number, height = 7): (value: number) => void {
    const node = v4Node(parent, name, x, y, width, height);
    const g = node.addComponent(Graphics);
    let previous = -1;
    return (raw: number) => {
        const value = Math.round(Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0)) * 1000) / 1000;
        if (value === previous) return;
        previous = value;
        g.clear(); g.fillColor = v4Color('#AC8E58');
        g.roundRect(-width / 2, -height / 2, width, height, height / 2); g.fill();
        g.fillColor = v4Color('#E5CDA0');
        g.roundRect(-width / 2 + .7, -height / 2 + .7, width - 1.4, height - 1.4, height / 2 - .7); g.fill();
        g.strokeColor = v4Color('#FFF3D3', 210); g.lineWidth = .55;
        g.moveTo(-width / 2 + height / 2, -height / 2 + .2);
        g.lineTo(width / 2 - height / 2, -height / 2 + .2); g.stroke();
        if (value > 0) {
            const fill = Math.max(height, width * value);
            g.fillColor = v4Color('#467F28');
            g.roundRect(-width / 2, -height / 2, Math.min(width, fill), height, height / 2); g.fill();
            if (height > 6) {
                g.fillColor = v4Color('#71A940', 215);
                g.roundRect(-width / 2 + .7, -height / 2 + 1.2, Math.max(1, Math.min(width, fill) - 1.4), height - 2, height / 2 - 1); g.fill();
                g.fillColor = v4Color('#BDD76B', 150);
                g.roundRect(-width / 2 + 1.4, .6, Math.max(1, Math.min(width, fill) - 2.8), height / 2 - 1.4, height / 4); g.fill();
            }
        }
    };
}

export function v4TimeLabel(remainingMs: number): string {
    const seconds = Math.max(0, Math.ceil(remainingMs / 1000));
    const h = Math.floor(seconds / 3600), m = Math.floor(seconds % 3600 / 60), s = seconds % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function v4CompactNumber(value: number): string {
    const n = Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
    return n >= 100000 ? `${(n / 10000).toFixed(n < 1000000 ? 1 : 0)}万` : n.toLocaleString('en-US');
}

/** One readable HUD line; the complete step remains in the mission/action data. */
export function v4ShortText(value: string, maxUnits = 15): string {
    const text = value.replace(/\s+/g, ' ').trim();
    const points = Array.from(text), weight = (character: string) => character.charCodeAt(0) > 255 ? 1 : .56;
    if (points.reduce((sum, character) => sum + weight(character), 0) <= maxUnits) return text;
    let used = 0, result = '';
    for (const character of points) {
        if (used + weight(character) > Math.max(1, maxUnits - 1)) break;
        result += character; used += weight(character);
    }
    return result.trim() + '…';
}

import { assetManager, AssetManager, BlockInputEvents, Button, Color, Graphics, Label, Node, Rect, Size, Sprite, SpriteFrame, UITransform, Vec2 } from 'cc';
import { fullScreenBounds, viewportFor, watchViewport } from './Responsive';
import { pendingPageAssets, registerPageAsset } from './PageAssetReadiness';

/** 坐标使用定稿的左上原点和 1080 × 1920 画布；父节点为居中的 360 × 640 页面。 */
function region(parent: Node, name: string, x: number, y: number, w: number, h: number): Node {
    const node = new Node(name);
    node.layer = parent.layer;
    parent.addChild(node);
    node.setPosition((x + w / 2) / 3 - 180, 320 - (y + h / 2) / 3);
    node.addComponent(UITransform).setContentSize(w / 3, h / 3);
    return node;
}

export function group(parent: Node, name: string): Node {
    return region(parent, name, 0, 0, 1080, 1920);
}

const bundles = new Map<string, Promise<AssetManager.Bundle>>();
function getBundle(name: string): Promise<AssetManager.Bundle> {
    const cached = assetManager.getBundle(name);
    if (cached) return Promise.resolve(cached);
    const loading = bundles.get(name);
    if (loading) return loading;
    const job = new Promise<AssetManager.Bundle>((resolve, reject) =>
        assetManager.loadBundle(name, (err, bundle) => err ? reject(err) : resolve(bundle)));
    bundles.set(name, job);
    void job.then(() => bundles.delete(name), () => bundles.delete(name));
    return job;
}

export async function warmUIBundle(name: string): Promise<void> {
    const bundle = await getBundle(name);
    await new Promise<void>((resolve, reject) =>
        bundle.loadDir('', SpriteFrame, error => error ? reject(error) : resolve()));
}

type CachedArt = { ready: Promise<SpriteFrame>; frame?: SpriteFrame; users: number; bytes: number; touched: number };
const art = new Map<string, CachedArt>();
type ArtReadiness = { ready: Promise<void>; settled: boolean };
const pageGuards = new WeakMap<Node, () => void>();
let clock = 0;
const spareBudget = 24 * 1024 * 1024;

function trimArt(): void {
    const unused = Array.from(art.entries()).filter(([, a]) => a.frame && !a.users)
        .sort((a, b) => a[1].touched - b[1].touched);
    let bytes = unused.reduce((n, [, a]) => n + a.bytes, 0);
    for (const [key, item] of unused) {
        if (bytes <= spareBudget) break;
        bytes -= item.bytes;
        art.delete(key);
        item.frame!.decRef();
    }
}

async function loadSprite(bundle: string, key: string): Promise<SpriteFrame> {
    for (let attempt = 0; ; attempt++) {
        try {
            const source = await getBundle(bundle);
            return await new Promise<SpriteFrame>((resolve,reject) =>
                source.load(key + '/spriteFrame', SpriteFrame, (error,frame) => error ? reject(error) : resolve(frame)));
        } catch (error) {
            if (attempt >= 2) throw error;
            await new Promise<void>(resolve => setTimeout(resolve, attempt ? 600 : 180));
        }
    }
}

export function pic(parent: Node, name: string, bundle: string, key: string, x: number, y: number, w: number, h: number,
    crop?: readonly [number,number,number,number]): Node {
    const node = region(parent, name, x, y, w, h);
    const sprite = node.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.trim = false;
    const id = bundle + '/' + key;
    let item = art.get(id);
    if (!item) {
        const ready = loadSprite(bundle, key);
        item = { ready, users: 0, bytes: 0, touched: ++clock };
        const entry = item;
        art.set(id, entry);
        void ready.then(frame => {
            frame.addRef();
            entry.frame = frame;
            entry.bytes = frame.originalSize.width * frame.originalSize.height * 4;
            trimArt();
        }, error => {
            art.delete(id);
            console.error('读取界面素材失败', id, error);
        });
    }
    const lease = item;
    lease.users++;
    lease.touched = ++clock;
    const state: ArtReadiness = { ready: Promise.resolve(), settled: !!lease.frame };
    let section: SpriteFrame | undefined;
    const apply = (frame: SpriteFrame) => {
        if (node.isValid && sprite.isValid) {
            if (crop) {
                const rect=frame.rect;
                section=new SpriteFrame();
                section.texture=frame.texture;
                section.rect=new Rect(rect.x+crop[0]*rect.width,rect.y+crop[1]*rect.height,
                    crop[2]*rect.width,crop[3]*rect.height);
                section.originalSize=new Size(crop[2]*rect.width,crop[3]*rect.height);
                section.offset=new Vec2(0,0);
                section.packable=false;
            }
            sprite.spriteFrame = section || frame;
        }
        state.settled = true;
    };
    if (lease.frame) apply(lease.frame);
    else {
        state.ready = lease.ready.then(apply);
        // A page may be removed before it installs a guard. Keep failures handled;
        // the original rejected promise remains available to that page's guard.
        void state.ready.catch(() => {});
    }
    registerPageAsset(node, state.ready, state.settled);
    node.once(Node.EventType.NODE_DESTROYED, () => {
        section?.destroy();
        lease.users--;
        lease.touched = ++clock;
        trimArt();
    });
    return node;
}

export interface ScenePicOptions {
    height?: number;
    topCut?: number;
    bottomCut?: number;
    knots?: readonly (readonly [number,number])[] | (()=>readonly (readonly [number,number])[]);
}

/** Extend this page's own scenery. The central painted characters, typography
 * and route geometry stay at their original size; only decorative edge areas
 * take up additional height. All slices share one texture and one asset lease
 * system. This is runtime UI layout, not a second image painted behind the page. */
export function scenePic(parent: Node, name: string, bundle: string, key: string, options: ScenePicOptions = {}): Node {
    const root=group(parent,name);
    const height=options.height || 1920;
    const mapping=()=>{
        const v=viewportFor(parent);
        const custom=typeof options.knots==='function' ? options.knots() : options.knots;
        return custom || [[0,(320-v.top)*3],[options.topCut ?? 180,options.topCut ?? 180],
            [options.bottomCut ?? height-140,options.bottomCut ?? height-140],[height,(320-v.bottom)*3]] as const;
    };
    const initial=mapping();
    const sourceX=[0,64,1016,1080];
    const tiles: {node:Node;row:number;column:number}[]=[];
    for(let row=0;row<initial.length-1;row++)for(let column=0;column<3;column++){
        const x=sourceX[column],y=initial[row][0];
        const w=sourceX[column+1]-x,h=initial[row+1][0]-y;
        if(!(w>0&&h>0))throw new Error('场景延展区域必须按顺序排列');
        const node=pic(root,name+'-'+row+'-'+column,bundle,key,x,y,w,h,
            [x/1080,y/height,w/1080,h/height]);
        tiles.push({node,row,column});
    }
    watchViewport(root,()=>{
        const v=viewportFor(parent),points=mapping();
        const targetX=[(v.left+180)*3,64,1016,(v.right+180)*3];
        for(const tile of tiles){
            const x=targetX[tile.column],right=targetX[tile.column+1];
            const y=points[tile.row][1],bottom=points[tile.row+1][1];
            if(!(right>x&&bottom>y))throw new Error('当前屏幕无法容纳场景布局');
            tile.node.setPosition((x+right)/6-180,320-(y+bottom)/6);
            tile.node.getComponent(UITransform)!.setContentSize((right-x)/3,(bottom-y)/3);
        }
    });
    return root;
}

export interface PageAssetOptions {
    message?: string;
    timeoutMs?: number;
    noticeDelayMs?: number;
    onReady?: () => void;
    onFailure?: () => void;
    /** Optional error-state escape. Return false when a save guard prevents
     * navigation; the incomplete page stays shielded and the action can retry. */
    onExit?: () => boolean | void;
    exitLabel?: string;
}

/** Guard only artwork requested by this page; never load an entire bundle.
 * Returning/cancelling or destroying the page invalidates every late callback.
 */
export function guardPageAssets(root: Node, retry: () => void, options: PageAssetOptions = {}): () => void {
    pageGuards.get(root)?.();
    if (!root.isValid) return () => {};
    const pending = pendingPageAssets(root);
    if (!pending.length) {
        options.onReady?.();
        return () => {};
    }

    const overlay = group(root, 'PageAssets');
    fullScreenBounds(overlay);
    overlay.addComponent(BlockInputEvents);
    // Protect pending controls without replacing the whole screen on every
    // state update. The artwork remains visible while small requests settle.
    const notice = group(overlay, 'PageAssetNotice');notice.active=false;
    const shade = notice.addComponent(Graphics);
    const title = caption(notice, 'AssetStatus', options.message || '载入中',
        130, 825, 820, 100, 42, { color: '#2B4A24', bold: true });
    const detail = caption(notice, 'AssetDetail', '',
        100, 943, 880, 90, 31, { color: '#4D5939' });
    let active = true;
    let failed = false;
    let exiting = false;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let noticeDelay: ReturnType<typeof setTimeout> | undefined;
    const drawNotice=()=>{
        const v=viewportFor(notice),width=Math.min(v.width-24,failed?300:140);
        shade.clear();shade.fillColor=new Color(255,246,220,248);
        shade.roundRect(-width/2,failed?-100:11,width,failed?186:36,18);shade.fill();
    };
    watchViewport(notice,drawNotice);
    const dispose = () => {
        if (!active) return;
        active = false;
        clearTimeout(timeout);
        clearTimeout(noticeDelay);
        root.off(Node.EventType.NODE_DESTROYED, dispose);
        if (pageGuards.get(root) === dispose) pageGuards.delete(root);
        if (overlay.isValid) { overlay.removeFromParent(); overlay.destroy(); }
    };
    const fail = () => {
        if (!active || failed || !root.isValid) return;
        failed = true;
        clearTimeout(timeout);
        clearTimeout(noticeDelay);
        notice.active=true;drawNotice();
        title.string = '画面暂时没有准备好';
        detail.string = '请检查网络后重试，不会重复计算本次操作。';
        const hasExit = !!options.onExit;
        const retryX = hasExit ? 156 : 240, retryWidth = hasExit ? 348 : 600;
        const surface = group(notice, 'RetrySurface').addComponent(Graphics);
        surface.fillColor = new Color(220, 167, 75, 255);
        surface.roundRect(hasExit ? -128 : -100, -82, retryWidth / 3, 42, 8); surface.fill();
        caption(notice, 'RetryCaption', '重新加载', retryX, 1080, retryWidth, 126, hasExit ? 37 : 43,
            { color: '#3F381E', bold: true });
        hit(notice, 'RetryPageAssets', retryX, 1080, retryWidth, 126, () => {
            if (!active || exiting) return;
            dispose();
            retry();
        });
        if (hasExit) {
            const exitSurface = group(notice, 'ExitSurface').addComponent(Graphics);
            exitSurface.fillColor = new Color(232, 227, 201, 255);
            exitSurface.roundRect(12, -82, 116, 42, 8); exitSurface.fill();
            caption(notice, 'ExitCaption', options.exitLabel || '返回首页', 576, 1080, 348, 126, 37,
                { color: '#2B4A24', bold: true });
            hit(notice, 'ExitPageAssets', 576, 1080, 348, 126, () => {
                if (!active || !failed || exiting) return;
                exiting = true;
                try {
                    if (options.onExit?.() !== false) dispose();
                    else if (active && root.isValid) detail.string = '进度暂未保存，请稍后重试。';
                } finally { exiting = false; }
            });
        }
        options.onFailure?.();
    };
    root.once(Node.EventType.NODE_DESTROYED, dispose);
    pageGuards.set(root, dispose);
    timeout = setTimeout(fail, options.timeoutMs ?? 15000);
    noticeDelay=setTimeout(()=>{if(active&&!failed&&root.isValid)notice.active=true;},options.noticeDelayMs??400);
    void Promise.all(pending).then(() => {
        if (!active || failed || !root.isValid) return;
        dispose();
        options.onReady?.();
    }, fail);
    return dispose;
}

export interface CaptionOptions {
    color?: string;
    bold?: boolean;
    align?: 'left' | 'center' | 'right';
}

export function caption(parent: Node, name: string, value: string, x: number, y: number, w: number, h: number, size: number, options: CaptionOptions = {}): Label {
    const n = region(parent, name, x, y, w, h);
    n.getComponent(UITransform)!.setContentSize(w, h);
    n.setScale(1 / 3, 1 / 3, 1);
    const label = n.addComponent(Label);
    label.fontFamily = 'Microsoft YaHei, PingFang SC, sans-serif';
    label.string = value;
    label.fontSize = size;
    label.lineHeight = Math.ceil(size * 1.2);
    label.isBold = !!options.bold;
    label.color = new Color().fromHEX(options.color || '#3F381E');
    label.horizontalAlign = options.align === 'left' ? Label.HorizontalAlign.LEFT :
        options.align === 'right' ? Label.HorizontalAlign.RIGHT : Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.enableWrapText = false;
    label.overflow = Label.Overflow.SHRINK;
    return label;
}

export function hit(parent: Node, name: string, x: number, y: number, w: number, h: number, run: () => void): Node {
    const n = region(parent, name, x, y, w, h);
    const button = n.addComponent(Button);
    button.transition = Button.Transition.NONE;
    let shade: Graphics | undefined;
    n.on(Node.EventType.TOUCH_START, () => {
        if (!button.interactable) return;
        shade ||= n.addComponent(Graphics);
        shade.clear();
        shade.fillColor = new Color(48, 38, 17, 32);
        shade.roundRect(-w / 6, -h / 6, w / 3, h / 3, Math.min(8, w / 9, h / 9));
        shade.fill();
    });
    const release = () => shade?.clear();
    n.on(Node.EventType.TOUCH_CANCEL, release);
    n.on(Node.EventType.TOUCH_END, release);
    n.on(Button.EventType.CLICK, run);
    return n;
}

import { Director, director, game } from 'cc';

export interface GameShareCaptureOptions {
    mode: 'world' | 'challenge';
    level?: number;
    /** Canvas pixels, with (0, 0) at its upper-left corner. */
    region?: GameShareRegion;
    /** A caller that left its page must not receive or share the old image. */
    isCurrent?: () => boolean;
}
export interface GameShareRegion { x:number; y:number; width:number; height:number }
export type GameShareCapture = {
    status: 'captured'; source: 'game-canvas'; mode: 'world' | 'challenge'; level?: number;
    width: number; height: number; imageUrl?: string; blob?: Blob;
} | { status: 'unavailable' | 'failed' | 'cancelled'; reason: string };
type CaptureCanvas = {
    width: number; height: number;
    toTempFilePath?(options: { x: number; y: number; width: number; height: number; destWidth: number; destHeight: number;
        fileType: 'jpg'; quality: number; success(result: { tempFilePath: string }): void; fail(error: unknown): void }): void;
    toBlob?(done: (blob: Blob | null) => void, type: string, quality?: number): void;
};
let capturing = false;
function insideCanvas(region:GameShareRegion|undefined,canvas:CaptureCanvas):boolean{
    return !!region&&[region.x,region.y,region.width,region.height].every(Number.isFinite)
        &&region.x>=0&&region.y>=0&&region.width>0&&region.height>0
        &&region.x+region.width<=canvas.width&&region.y+region.height<=canvas.height;
}

/** Actual game pixels only. A screenshot is not evidence that a share completed.
 * Runs after a real Cocos draw so WebGL's default cleared back buffer is avoided.
 * A selected region copies actual pixels, including already-rendered frames.
 * No cosmetic composition, invented scores or storage writes. */
export function captureGameShare(options: GameShareCaptureOptions): Promise<GameShareCapture> {
    if (capturing) return Promise.resolve({ status: 'unavailable', reason: 'busy' });
    const canvas = game.canvas as unknown as CaptureCanvas | undefined;
    if (!canvas || !Number.isSafeInteger(canvas.width) || !Number.isSafeInteger(canvas.height)
        || canvas.width < 1 || canvas.height < 1 || canvas.width > 16384 || canvas.height > 16384
        || (!canvas.toTempFilePath && !canvas.toBlob)) return Promise.resolve({ status: 'unavailable', reason: 'canvas' });
    const region=options.region===undefined?undefined:options.region&&{...options.region};
    if(options.region!==undefined&&!insideCanvas(region,canvas))return Promise.resolve({status:'failed',reason:'invalid-region'});
    const current = () => { try { return options.isCurrent?.() !== false; } catch { return false; } };
    if (!current()) return Promise.resolve({ status: 'cancelled', reason: 'page-left' });
    capturing = true;
    return new Promise(resolve => {
        let finished = false;
        let releaseCrop:undefined|(()=>void);
        const finish = (result: GameShareCapture) => {
            if (finished) return;
            finished = true; capturing = false; clearTimeout(timer);
            director.off(Director.EVENT_AFTER_DRAW, afterDraw);
            releaseCrop?.();
            resolve(current() ? result : { status: 'cancelled', reason: 'page-left' });
        };
        const afterDraw = () => {
            if (finished) return;
            if (!current()) { finish({ status: 'cancelled', reason: 'page-left' }); return; }
            if(region&&!insideCanvas(region,canvas)){finish({status:'failed',reason:'invalid-region'});return;}
            const area=region||{x:0,y:0,width:canvas.width,height:canvas.height};
            const width = area.width, height = area.height;
            const base = { status: 'captured' as const, source: 'game-canvas' as const,
                mode: options.mode, width, height,
                ...(Number.isInteger(options.level) && options.level! >= 1 && options.level! <= 500 ? { level: options.level } : {}) };
            try {
                if (canvas.toTempFilePath) {
                    // Keep the requested actual scene and its aspect ratio. Limit only the
                    // export resolution; the actual game canvas is never resized.
                    const scale = Math.min(1, 1600 / Math.max(width, height));
                    const destWidth = Math.max(1, Math.round(width * scale)), destHeight = Math.max(1, Math.round(height * scale));
                    canvas.toTempFilePath({ x: area.x, y: area.y, width, height, destWidth, destHeight, fileType: 'jpg', quality: 0.9,
                        success(result) {
                            if (typeof result?.tempFilePath !== 'string' || !result.tempFilePath || /[\u0000\r\n]/.test(result.tempFilePath)) {
                                finish({ status: 'failed', reason: 'empty-path' }); return;
                            }
                            finish({ ...base, width: destWidth, height: destHeight, imageUrl: result.tempFilePath });
                        }, fail() { finish({ status: 'failed', reason: 'native-export' }); } });
                } else if(region){
                    // The diary card and selected decoration are already in the
                    // game canvas. Copy exactly that source rectangle after draw.
                    if(typeof document==='undefined'){finish({status:'unavailable',reason:'crop-canvas'});return;}
                    const cropped=document.createElement('canvas');
                    cropped.width=Math.max(1,Math.round(width));cropped.height=Math.max(1,Math.round(height));
                    releaseCrop=()=>{cropped.width=1;cropped.height=1;};
                    const context=cropped.getContext('2d');
                    if(!context||typeof cropped.toBlob!=='function'){finish({status:'unavailable',reason:'crop-canvas'});return;}
                    context.drawImage(canvas as unknown as CanvasImageSource,area.x,area.y,width,height,0,0,cropped.width,cropped.height);
                    const outputWidth=cropped.width,outputHeight=cropped.height;
                    cropped.toBlob(blob=>{
                        if(!blob||!blob.size||!/^image\//.test(blob.type))finish({status:'failed',reason:'empty-image'});
                        else finish({...base,width:outputWidth,height:outputHeight,blob});
                    },'image/png');
                } else canvas.toBlob!(blob => {
                    if (!blob || !blob.size || !/^image\//.test(blob.type)) finish({ status: 'failed', reason: 'empty-image' });
                    else finish({ ...base, blob });
                }, 'image/png');
            } catch { finish({ status: 'failed', reason: 'canvas-export' }); }
        };
        const timer = setTimeout(() => finish({ status: 'failed', reason: 'timeout' }), 8000);
        try { director.once(Director.EVENT_AFTER_DRAW, afterDraw); }
        catch { finish({ status: 'unavailable', reason: 'render-event' }); }
    });
}

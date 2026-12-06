import { assetManager, ImageAsset, SpriteFrame, Texture2D } from 'cc';
import type { GameShareCapture } from '../platform/CaptureGameShare';

export interface GameCapturePreview { frame:SpriteFrame; destroy():void; }

/** A short-lived preview of actual canvas pixels. It never enters a save slot. */
export function loadGameCapturePreview(capture:GameShareCapture,isCurrent:()=>boolean):Promise<GameCapturePreview|null>{
    if(capture.status!=='captured'||!isCurrent())return Promise.resolve(null);
    let url=capture.imageUrl,ownedUrl='';
    if(!url&&capture.blob&&typeof URL!=='undefined'&&typeof URL.createObjectURL==='function'){
        ownedUrl=URL.createObjectURL(capture.blob);url=ownedUrl;
    }
    if(!url)return Promise.resolve(null);
    return new Promise(resolve=>{
        let finished=false;
        const revoke=()=>{if(ownedUrl){URL.revokeObjectURL(ownedUrl);ownedUrl='';}};
        const timer=setTimeout(()=>{if(finished)return;finished=true;revoke();resolve(null);},8000);
        const done=(error:Error|null,image?:ImageAsset)=>{
            revoke();
            if(finished){if(image){image.addRef();image.decRef();}return;}
            finished=true;clearTimeout(timer);
            if(error||!image||!isCurrent()){
                if(image){image.addRef();image.decRef();}resolve(null);return;
            }
            image.addRef();
            let texture:Texture2D|undefined,frame:SpriteFrame|undefined;
            try{
                texture=new Texture2D();texture.image=image;
                frame=new SpriteFrame();frame.texture=texture;
                let disposed=false;
                const ownedTexture=texture,ownedFrame=frame;
                resolve({frame:ownedFrame,destroy(){if(disposed)return;disposed=true;ownedFrame.destroy();ownedTexture.destroy();image.decRef();}});
            }catch{frame?.destroy();texture?.destroy();image.decRef();resolve(null);}
        };
        try{assetManager.loadRemote<ImageAsset>(url,{ext:capture.blob?'.png':'.jpg'},done);}
        catch{done(new Error('Game capture preview unavailable'));}
    });
}

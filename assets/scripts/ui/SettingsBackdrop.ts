import { Camera, Color, director, Director, Graphics, Node, RenderTexture, Sprite, SpriteFrame, UITransform, Vec3 } from 'cc';
import { group } from './LockedUI';
import { viewportFor } from './Responsive';

/** 采样当前车站，缩小并线性放大产生锁稿里的轻微散焦。只在打开设置时绘制一次。 */
export function captureSettingsBackdrop(overlay:Node, page:Node, finish:()=>void):void {
    const cameraNode=new Node('SettingsCapture');
    page.addChild(cameraNode);
    let texture: RenderTexture|undefined, frame: SpriteFrame|undefined;
    let disposed=false;
    const cleanup=()=>{
        if(cameraNode.isValid){cameraNode.active=false;cameraNode.destroy();}
    };
    overlay.once(Node.EventType.NODE_DESTROYED,()=>{
        disposed=true;cleanup();
        frame?.destroy();texture?.destroy();
    });
    try {
        const screen=viewportFor(page);
        const centerX=(screen.left+screen.right)/2,centerY=(screen.top+screen.bottom)/2;
        const sampleScale=Math.min(.75,720/Math.max(screen.width,screen.height));
        texture=new RenderTexture();
        texture.reset({width:Math.max(1,Math.round(screen.width*sampleScale)),
            height:Math.max(1,Math.round(screen.height*sampleScale))});
        const transform=page.getComponent(UITransform)!;
        const pos=transform.convertToWorldSpaceAR(new Vec3(centerX,centerY,0));
        cameraNode.setWorldPosition(pos.x,pos.y,1000);
        const camera=cameraNode.addComponent(Camera);
        camera.projection=Camera.ProjectionType.ORTHO;
        camera.visibility=page.layer;
        camera.clearFlags=Camera.ClearFlag.SOLID_COLOR;
        camera.clearColor=new Color(43,60,41,255);
        camera.near=0.1;camera.far=2000;
        camera.targetTexture=texture;
        camera.orthoHeight=screen.height*Math.abs(page.worldScale.y)/2;
        director.once(Director.EVENT_AFTER_DRAW,()=>{
            cleanup();
            if(disposed||!overlay.isValid)return;
            frame=new SpriteFrame();frame.texture=texture!;
            for (const desaturate of [false,true]) {
                const n=group(overlay,desaturate?'SoftColour':'SoftStation');
                const sprite=n.addComponent(Sprite);
                sprite.sizeMode=Sprite.SizeMode.CUSTOM;
                sprite.spriteFrame=frame;
                sprite.grayscale=desaturate;
                sprite.color=new Color(153,153,153,desaturate?56:255);
                n.setPosition(centerX,centerY,0);
                n.getComponent(UITransform)!.setContentSize(screen.width,screen.height);
            }
            const shade=group(overlay,'ForestTint').addComponent(Graphics);
            shade.fillColor=new Color(21,45,36,71);
            shade.rect(screen.left,screen.bottom,screen.width,screen.height);shade.fill();
            finish();
        });
    } catch(cause) {
        cleanup();
        displaySettingsShade(overlay);
        finish();
        console.warn('当前图形设备使用实时背景遮罩',cause);
    }
}

function displaySettingsShade(overlay:Node):void {
    const screen=viewportFor(overlay);
    const paint=group(overlay,'ForestTint').addComponent(Graphics);
    paint.fillColor=new Color(11,24,20,145);
    paint.rect(screen.left,screen.bottom,screen.width,screen.height);paint.fill();
}

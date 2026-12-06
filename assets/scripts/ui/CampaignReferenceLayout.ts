import type { Viewport } from './Responsive';

/** Approved campaign boards use a 390 x 844 composition. Artwork always keeps
 * its aspect ratio; only the gaps/scroll windows respond to the safe height. */
export function campaignReferenceLayout(v: Viewport) {
    const width=Math.min(390,Math.max(280,v.safeRight-v.safeLeft-16));
    const x=(v.safeLeft+v.safeRight)/2,top=v.safeTop-8,bottom=v.safeBottom+8;
    const height=top-bottom,unit=width/390;
    return {x,width,top,bottom,height,unit,
        y:(referenceY:number)=>top-referenceY*height/844,
        xAt:(referenceX:number)=>x+(referenceX-195)*unit,
        size:(referenceSize:number)=>referenceSize*unit};
}

/** Same reservations drive the scene and HUD: title/status, then the animal
 * queue; the scene ends above the capacity cards and tutorial/tool tray. */
export function puzzleReferenceInsets(tutorial:boolean):{top:number;bottom:number} {
    return {top:140,bottom:tutorial?206:158};
}

/** Original play-board aspect and queue/garage anchors. These are shared by
 * the live StationView geometry and the independently sliced HUD. */
export function puzzleReferenceCanvas(index:number,collapsed=false){
    if(index===260)return{board:'reference-31' as const,width:863,height:1823,queue:{x:39,y:295,width:785,height:177},cardsTop:1304};
    if(index<20&&collapsed)return{board:'reference-38' as const,width:934,height:1684,queue:{x:40,y:306,width:855,height:177},cardsTop:1234};
    if(index<20)return{board:'reference-37' as const,width:852,height:1846,queue:{x:38,y:297,width:775,height:180},cardsTop:1341};
    return{board:'reference-19' as const,width:863,height:1822,queue:{x:39,y:295,width:785,height:177},cardsTop:1322};
}

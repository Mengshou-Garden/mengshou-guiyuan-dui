import { Node } from 'cc';
import { bookLayout } from './BookLayout';
import { group, hit, pic, scenePic } from '../ui/LockedUI';
import { anchorTop, viewportFor, watchViewport } from '../ui/Responsive';

type Bounds = readonly [number, number, number, number];
const box = bookLayout as unknown as Record<string, Bounds>;
const glyphs: Readonly<Record<string,{key:string;advance:number}>> = bookLayout.glyphs;
const species = ['rabbit','fox','monkey','penguin','otter','giraffe','elephant'];
// Approved 825 × 1907 outpainted remake, not a pixel-identical edit. The room,
// lettering, leaves and controls share one uniform scale; only outer decor is cropped.
const roomScale = 1080 / 825;
const roomHeight = 1907 * roomScale;
const roomSound: Bounds = [90 * roomScale, 1180 * roomScale, 700 * roomScale, 119 * roomScale];
const roomMusic: Bounds = [90 * roomScale, 1320 * roomScale, 700 * roomScale, 135 * roomScale];
const roomSoundSwitch: Bounds = [720 * roomScale - 90, 1225 * roomScale - 47, 180, 94];
const roomMusicSwitch: Bounds = [720 * roomScale - 90, 1380 * roomScale - 47, 180, 94];

function part(root: Node, key: string, rect: Bounds = box[key], name = key): Node {
    return pic(root,name,'uibook',key,...rect);
}

function returnHome(root: Node, back: () => void): void {
    const header = group(root, 'BookNavigation');
    part(header, 'back');
    hit(header, 'ReturnHome', 44, 42, 262, 123, back);
    anchorTop(header);
}

function roomArtwork(root: Node): Node {
    const artwork = group(root, 'SettingsArtwork');
    part(artwork, 'settings-room', [0, 0, 1080, roomHeight]);
    watchViewport(artwork, () => {
        const screen = viewportFor(root), height = roomHeight / 3;
        const scale = Math.max(screen.width / 360, screen.height / height);
        const desiredTop = screen.safeTop - 34 + 284 * roomScale / 3 * scale;
        const top = Math.min(screen.bottom + height * scale, Math.max(screen.top, desiredTop));
        artwork.setScale(scale, scale, 1);
        artwork.setPosition((screen.left + screen.right) / 2, top - 320 * scale, 0);
    });
    return artwork;
}

function lettering(root: Node, style: 'head'|'count', tokens: string[], x: number, y: number, centered = false): void {
    const run = tokens.map(token=>glyphs[style + token]);
    let left = centered ? x - run.reduce((sum,g)=>sum+g.advance,0)/2 : x;
    for (const glyph of run) {
        const [, ,w,h] = box[glyph.key];
        part(root,glyph.key,[left,y,w,h]);
        left += glyph.advance;
    }
}

export function drawGuide(root: Node, counts: Record<string,number>, back: ()=>void): void {
    scenePic(root, 'book-paper', 'uibook', 'book-paper', { topCut: 190, bottomCut: 1770 });
    const total = species.reduce((sum,id)=>sum+(counts[id] || 0),0);
    const discovered = species.filter(id=>counts[id]>0).length;
    lettering(root,'head',['已发现 ',String(discovered),' / 7 种　·　入园 ',...String(total).split(''),' 只'],bookLayout.header[0],bookLayout.header[1]);
    species.forEach((id, index)=>{
        const n=counts[id] || 0, row=group(root,'Species'+id);
        part(row,(n?'seen-':'unseen-')+id);
        const key=n?'badge-'+String(n).length:'unseen-badge';
        const [x,y,w,h]=box[key], top=y+171*index;
        part(row,key,[x,top,w,h],n?'入园 '+n:'待发现');
        if(n)lettering(row,'count',['入园 ',...String(n).split('')],x+w/2,top+(h-box['count-0'][3])/2,true);
    });
    returnHome(root, back);
}

export interface AudioSettingsActions {
    soundOn(): boolean;
    musicOn(): boolean;
    sound(): void;
    music(): void;
    back(): void;
}

export function drawAudioSettings(root: Node, actions: AudioSettingsActions, modal = false): void {
    let controls = root;
    if (modal) {
        part(root,'sound-dialog');
        part(root,'resume');
    } else {
        controls = roomArtwork(root);
        returnHome(root, actions.back);
    }
    function toggleRow(name: string,row: Bounds,rect: Bounds,read:()=>boolean,toggle:()=>void): void {
        // Request both states while the page guard is collecting its artwork.
        // Toggling never introduces a late, unguarded image request.
        const enabled=part(controls,'switch-on',rect);
        const disabled=part(controls,'switch-off',rect);
        const sync=()=>{const on=read();enabled.active=on;disabled.active=!on;};
        sync();
        hit(controls,name,...row,()=>{
            toggle();
            sync();
        });
    }
    toggleRow('ToggleSound',modal?bookLayout.modalSound:roomSound,modal?bookLayout.modalSoundSwitch:roomSoundSwitch,actions.soundOn,actions.sound);
    toggleRow('ToggleMusic',modal?bookLayout.modalMusic:roomMusic,modal?bookLayout.modalMusicSwitch:roomMusicSwitch,actions.musicOn,actions.music);
    if(modal)hit(root,'ResumeRescue',...bookLayout.resumeHit,actions.back);
}

import type {ReferenceRect} from '../../ui/UIReferenceAtlas';

const r=(x:number,y:number,width:number,height:number):ReferenceRect=>({x,y,width,height});

/** Measured on the new R5 references. This is the shared slicing contract for
 * production nodes, exported cutouts and the browser review surface. */
export const LIFE_R5_REFERENCE_PIXELS={
    dialogue:{width:830,height:1894,back:r(28,36,84,78),skip:r(124,40,122,65),scene:r(0,116,830,1021),
        sheet:r(8,1137,815,653),speaker:r(203,1170,430,105),copy:r(67,1298,704,158),
        primary:r(69,1493,693,127),secondary:r(87,1652,655,103)},
    inventory:{width:852,height:1846,body:r(9,592,834,1087),illustration:r(174,690,507,416),
        title:r(141,1138,570,84),reason:r(113,1234,626,69),primary:r(110,1344,632,140)},
    diary:{width:852,height:1846,photo:r(80,459,710,529),camera:r(260,627,327,167),
        status:r(213,810,436,67),paper:r(109,534,113,67),blankPaper:r(123,545,130,255),thumb0:r(72,1257,325,165),thumb1:r(462,1257,330,165)},
    history:{width:852,height:1846,back:r(29,90,86,84),heading:r(175,77,504,196),stamp:r(173,299,501,153),
        tabs:[r(53,470,248,87),r(310,470,243,87),r(558,466,254,92)],
        body:r(28,570,797,1066),card:r(38,577,778,478),cardTitle:r(212,614,477,63),cardDescription:r(166,687,529,51),
        rows:[r(147,761,626,68),r(147,853,626,68),r(147,945,626,68)],
        checks:[r(86,767,49,49),r(86,860,49,49),r(86,952,49,49)],resume:r(182,1653,490,100)},
} as const;

/** Sample a blank paper region with the destination's aspect ratio. Uniform
 * scaling preserves the paper fibres instead of stretching them into stripes. */
export function lifeBlankPaperSource(destination:ReferenceRect):ReferenceRect{
    const p=LIFE_R5_REFERENCE_PIXELS.diary.blankPaper,scale=Math.max(destination.width/p.width,destination.height/p.height);
    const width=destination.width/scale,height=destination.height/scale;
    return r(p.x+(p.width-width)/2,p.y+(p.height-height)/2,width,height);
}

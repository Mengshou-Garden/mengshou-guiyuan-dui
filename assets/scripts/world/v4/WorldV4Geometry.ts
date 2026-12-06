/** Original V4 mesh kit. Smooth normals, warm sunlight, cool reflected light; no image backdrops. */
export interface WorldV4GeometryData { positions:number[]; normals:number[]; uvs:number[]; colors:number[]; indices:number[] }
export interface XYZ {x:number;y:number;z:number}
type RGB = [number,number,number];

function rgb(hex:string):RGB {
    const n=parseInt(hex.replace('#',''),16);return [(n>>16&255)/255,(n>>8&255)/255,(n&255)/255];
}
function rotate(p:XYZ,yaw:number):XYZ {
    const c=Math.cos(yaw),s=Math.sin(yaw);return {x:p.x*c+p.z*s,y:p.y,z:-p.x*s+p.z*c};
}
function normal(x:number,y:number,z:number):XYZ {
    const l=Math.hypot(x,y,z)||1;return{x:x/l,y:y/l,z:z/l};
}

export class WorldV4Geometry {
    readonly data:WorldV4GeometryData;
    private atlasSlot=-1;
    private planarUV=false;
    private ambientFactor=1;
    constructor(data?:WorldV4GeometryData){this.data=data||{positions:[],normals:[],uvs:[],colors:[],indices:[]};}
    /** Atlas row zero is at the image top, OpenGL v grows upwards. Negative slot is pure vertex color. */
    surface(slot=-1):this{this.atlasSlot=slot;this.planarUV=false;return this;}
    /** Per-fragment world UV keeps dirt/water continuous across curved road fans and terrain chunks. */
    worldSurface(slot:number):this{this.atlasSlot=slot;this.planarUV=true;return this;}
    occlusion(factor=1):this{this.ambientFactor=Math.max(.35,Math.min(1,factor));return this;}
    private uv(u=0,v=0):[number,number]{const slot=this.atlasSlot;if(this.planarUV)return[-3,slot];if(slot<0)return[slot,slot];return[(slot%4+.05+.9*Math.max(0,Math.min(1,u)))/4,(3-Math.floor(slot/4)+.05+.9*Math.max(0,Math.min(1,v)))/4];}

    private vertex(p:XYZ,n:XYZ,color:RGB,shade=true,alpha=1,uv?:[number,number]):number {
        const i=this.data.positions.length/3;
        this.data.positions.push(p.x,p.y,p.z);this.data.normals.push(n.x,n.y,n.z);
        this.data.uvs.push(...this.uv(uv?.[0]??.5,uv?.[1]??.5));
        // Direct light/highlights are evaluated per pixel by ReferenceSurface, not baked into display RGB.
        // Textured materials carry only a subtle tint, so the atlas base color is not multiplied twice.
        const tint=this.atlasSlot<0?color:color.map(c=>.91+c*.09) as RGB;
        const ao=(shade ? .96+.04*Math.max(0,n.y) : 1)*this.ambientFactor;
        this.data.colors.push(tint[0]*ao,tint[1]*ao,tint[2]*ao,alpha);
        return i;
    }

    box(x:number,y:number,z:number,w:number,h:number,d:number,color:string,yaw=0,radius=0):this {
        const col=rgb(color),half=[w/2,h/2,d/2],r=Math.min(radius,...half),steps=r>0?2:1;
        const faces=[
            [[1,0,0],[0,0,-1],[0,1,0]], [[-1,0,0],[0,0,1],[0,1,0]],
            [[0,1,0],[1,0,0],[0,0,-1]], [[0,-1,0],[1,0,0],[0,0,1]],
            [[0,0,1],[1,0,0],[0,1,0]], [[0,0,-1],[-1,0,0],[0,1,0]],
        ];
        for(const [face,u,v] of faces){
            const base=this.data.positions.length/3;
            for(let j=0;j<=steps;j++)for(let i=0;i<=steps;i++){
                const pu=-1+2*i/steps,pv=-1+2*j/steps;
                const raw=half.map((q,k)=>q*(face[k]+u[k]*pu+v[k]*pv));
                let p=raw,n={x:face[0],y:face[1],z:face[2]};
                if(r>0){
                    const inner=raw.map((q,k)=>Math.max(-half[k]+r,Math.min(half[k]-r,q)));
                    n=normal(raw[0]-inner[0],raw[1]-inner[1],raw[2]-inner[2]);
                    p=[inner[0]+n.x*r,inner[1]+n.y*r,inner[2]+n.z*r];
                }
                const rp=rotate({x:p[0],y:p[1],z:p[2]},yaw),rn=rotate(n,yaw);
                this.vertex({x:x+rp.x,y:y+rp.y,z:z+rp.z},rn,col,true,1,[i/steps,j/steps]);
            }
            for(let j=0;j<steps;j++)for(let i=0;i<steps;i++){
                const a=base+j*(steps+1)+i,b=a+1,c=a+steps+1,dv=c+1;
                this.data.indices.push(a,b,c,b,dv,c);
            }
        }
        return this;
    }

    sphere(x:number,y:number,z:number,rx:number,ry:number,rz:number,color:string,yaw=0,segments=16,rings=10):this {
        const col=rgb(color),base=this.data.positions.length/3;
        for(let j=0;j<=rings;j++){
            const theta=j/rings*Math.PI;
            for(let i=0;i<=segments;i++){
                const phi=i/segments*Math.PI*2,sx=Math.sin(theta)*Math.cos(phi),sy=Math.cos(theta),sz=Math.sin(theta)*Math.sin(phi);
                const p=rotate({x:sx*rx,y:sy*ry,z:sz*rz},yaw),n=rotate(normal(sx/rx,sy/ry,sz/rz),yaw);
                this.vertex({x:x+p.x,y:y+p.y,z:z+p.z},n,col,true,1,[i/segments,1-j/rings]);
            }
        }
        for(let j=0;j<rings;j++)for(let i=0;i<segments;i++){
            const a=base+j*(segments+1)+i,b=a+segments+1;
            this.data.indices.push(a,a+1,b,a+1,b+1,b);
        }
        return this;
    }

    cylinder(x:number,y:number,z:number,bottom:number,top:number,height:number,color:string,segments=12):this {
        return this.pipe({x,y:y-height/2,z},{x,y:y+height/2,z},bottom,color,segments,top);
    }

    pipe(a:XYZ,b:XYZ,radius:number,color:string,segments=10,endRadius=radius):this {
        const col=rgb(color),axis=normal(b.x-a.x,b.y-a.y,b.z-a.z);
        const u=Math.abs(axis.y)<0.9?normal(-axis.z,0,axis.x):normal(axis.y,-axis.x,0);
        const v={x:axis.y*u.z-axis.z*u.y,y:axis.z*u.x-axis.x*u.z,z:axis.x*u.y-axis.y*u.x};
        const base=this.data.positions.length/3,length=Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)||1;
        for(let j=0;j<=1;j++)for(let i=0;i<=segments;i++){
            const t=i/segments*Math.PI*2,c=Math.cos(t),s=Math.sin(t),r=j?endRadius:radius,p=j?b:a;
            const n=normal(u.x*c+v.x*s+axis.x*(radius-endRadius)/length,u.y*c+v.y*s+axis.y*(radius-endRadius)/length,u.z*c+v.z*s+axis.z*(radius-endRadius)/length);
            this.vertex({x:p.x+(u.x*c+v.x*s)*r,y:p.y+(u.y*c+v.y*s)*r,z:p.z+(u.z*c+v.z*s)*r},n,col,true,1,[i/segments,j]);
        }
        for(let i=0;i<segments;i++){const p=base+i,q=p+segments+1;this.data.indices.push(p,p+1,q,p+1,q+1,q);}
        for(let j=0;j<=1;j++){
            const p=j?b:a,r=j?endRadius:radius,n=j?axis:{x:-axis.x,y:-axis.y,z:-axis.z};
            const center=this.vertex(p,n,col),edge=this.data.positions.length/3;
            for(let i=0;i<=segments;i++){
                const t=i/segments*Math.PI*2;
                this.vertex({x:p.x+(u.x*Math.cos(t)+v.x*Math.sin(t))*r,y:p.y+(u.y*Math.cos(t)+v.y*Math.sin(t))*r,z:p.z+(u.z*Math.cos(t)+v.z*Math.sin(t))*r},n,col,true,1,[(Math.cos(t)+1)*.5,(Math.sin(t)+1)*.5]);
            }
            for(let i=0;i<segments;i++)this.data.indices.push(center,j?edge+i:edge+i+1,j?edge+i+1:edge+i);
        }
        return this;
    }

    triangle(a:XYZ,b:XYZ,c:XYZ,color:string,uvs?:[[number,number],[number,number],[number,number]]):this {
        const ab={x:b.x-a.x,y:b.y-a.y,z:b.z-a.z},ac={x:c.x-a.x,y:c.y-a.y,z:c.z-a.z};
        const n=normal(ab.y*ac.z-ab.z*ac.y,ab.z*ac.x-ab.x*ac.z,ab.x*ac.y-ab.y*ac.x),col=rgb(color);
        const i=this.vertex(a,n,col,true,1,uvs?.[0]||[0,0]);this.vertex(b,n,col,true,1,uvs?.[1]||[1,0]);this.vertex(c,n,col,true,1,uvs?.[2]||[0,1]);this.data.indices.push(i,i+1,i+2);return this;
    }

    roof(x:number,y:number,z:number,w:number,h:number,d:number,color:string):this {
        const a={x:x-w/2,y,z:z-d/2},b={x:x+w/2,y,z:z-d/2},c={x,y:y+h,z:z-d/2};
        const e={x:x-w/2,y,z:z+d/2},f={x:x+w/2,y,z:z+d/2},g={x,y:y+h,z:z+d/2};
        this.triangle(a,c,b,color).triangle(e,f,g,color);
        this.triangle(a,e,g,color).triangle(a,g,c,color).triangle(c,g,f,color).triangle(c,f,b,color);
        this.triangle(a,b,f,color).triangle(a,f,e,color);return this;
    }

    ring(x:number,y:number,z:number,radius:number,tube:number,color:string,segments=24):this {
        const col=rgb(color),base=this.data.positions.length/3,cross=6;
        for(let i=0;i<=segments;i++)for(let j=0;j<=cross;j++){
            const a=i/segments*Math.PI*2,b=j/cross*Math.PI*2;
            const n={x:Math.cos(a)*Math.cos(b),y:Math.sin(b),z:Math.sin(a)*Math.cos(b)};
            this.vertex({x:x+Math.cos(a)*(radius+tube*Math.cos(b)),y:y+tube*Math.sin(b),z:z+Math.sin(a)*(radius+tube*Math.cos(b))},n,col,false);
        }
        for(let i=0;i<segments;i++)for(let j=0;j<cross;j++){
            const a=base+i*(cross+1)+j,b=a+cross+1;
            this.data.indices.push(a,a+1,b,a+1,b+1,b);
        }
        return this;
    }

    /** Reuse original templates in a world chunk without creating one draw call per detail. */
    append(source:WorldV4Geometry,translation:XYZ={x:0,y:0,z:0},yaw=0,scale=1):this {
        const base=this.data.positions.length/3,d=source.data;
        for(let i=0;i<d.positions.length;i+=3){
            const p=rotate({x:d.positions[i]*scale,y:d.positions[i+1]*scale,z:d.positions[i+2]*scale},yaw);
            const n=rotate({x:d.normals[i],y:d.normals[i+1],z:d.normals[i+2]},yaw);
            this.data.positions.push(p.x+translation.x,p.y+translation.y,p.z+translation.z);
            this.data.normals.push(n.x,n.y,n.z);
        }
        this.data.colors.push(...d.colors);
        if(d.uvs)this.data.uvs.push(...d.uvs);else for(let i=0;i<d.positions.length/3;i++)this.data.uvs.push(-1,-1);
        for(const i of d.indices)this.data.indices.push(base+i);
        return this;
    }

    /** Soft alpha-contact ellipse. Real horizontal mesh, never a camera-facing sprite. */
    shadow(x:number,y:number,z:number,rx:number,rz:number,opacity=.25,yaw=0):this {
        const col=rgb('#243c29'),segments=24,rings=4,base=this.data.positions.length/3;
        for(let r=0;r<=rings;r++)for(let i=0;i<=segments;i++){
            const t=i/segments*Math.PI*2,k=r/rings;
            const p=rotate({x:Math.cos(t)*rx*k,y:0,z:Math.sin(t)*rz*k},yaw);
            this.vertex({x:x+p.x,y,z:z+p.z},{x:0,y:1,z:0},col,false,opacity*Math.pow(1-k*k*k*k,1.6));
        }
        for(let r=0;r<rings;r++)for(let i=0;i<segments;i++){
            const a=base+r*(segments+1)+i,b=a+segments+1;
            this.data.indices.push(a,a+1,b,a+1,b+1,b);
        }
        return this;
    }

    disc(x:number,y:number,z:number,rx:number,rz:number,color:string,yaw=0,segments=24):this {
        const col=rgb(color),center=this.vertex({x,y,z},{x:0,y:1,z:0},col),base=this.data.positions.length/3;
        for(let i=0;i<=segments;i++){
            const t=i/segments*Math.PI*2,p=rotate({x:Math.cos(t)*rx,y:0,z:Math.sin(t)*rz},yaw);
            this.vertex({x:x+p.x,y,z:z+p.z},{x:0,y:1,z:0},col,true,1,[(Math.cos(t)+1)*.5,(Math.sin(t)+1)*.5]);
        }
        for(let i=0;i<segments;i++)this.data.indices.push(center,base+i+1,base+i);
        return this;
    }

    /** Terrain patch conforms to a shared analytic height field. */
    terrain(x0:number,z0:number,w:number,d:number,step:number,height:(x:number,z:number)=>number,
        colorAt:(x:number,z:number)=>string):this {
        const nx=Math.ceil(w/step),nz=Math.ceil(d/step);
        for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
            const base=this.data.positions.length/3;
            for(const [u,v]of [[0,0],[1,0],[0,1],[1,1]]){const x=x0+(i+u)*w/nx,z=z0+(j+v)*d/nz,y=height(x,z),e=.15,n=normal(height(x-e,z)-height(x+e,z),2*e,height(x,z-e)-height(x,z+e));this.vertex({x,y,z},n,rgb(colorAt(x,z)),true,1,[u,v]);}
            this.data.indices.push(base,base+2,base+1,base+1,base+2,base+3);
        }
        return this;
    }

    /** Rounded leaf with real thickness and a folded middle for a readable botanical silhouette. */
    leaf(x:number,y:number,z:number,length:number,width:number,color:string,yaw=0,pitch=.25):this {
        const c=Math.cos(yaw),s=Math.sin(yaw),dy=Math.sin(pitch)*length,col=rgb(color);
        const samples:[[number,number],[number,number],[number,number],[number,number],[number,number],[number,number],[number,number],[number,number]]=[[0,0],[.18,-1],[.49,-1],[.79,-1],[1,0],[.79,1],[.49,1],[.18,1]];
        const at=(t:number,side:number):XYZ=>{const w=Math.pow(Math.sin(t*Math.PI),.55)*width*.5*side;return{x:x+s*t*length+c*w,y:y+dy*t+Math.sin(Math.PI*t)*width*.16-Math.abs(w)*.11,z:z+c*t*length-s*w};};
        // Shared outline vertices replace forty-eight isolated triangle vertices per leaf.
        for(const sign of [1,-1]){const middle=at(.50,0);middle.y+=width*.10-(sign<0?.014:0);const center=this.vertex(middle,normal(-s*Math.sin(pitch)*sign,sign,-c*Math.sin(pitch)*sign),col,true,1,[.5,.5]),edge=this.data.positions.length/3;
            for(const [t,side]of samples){const p=at(t,side);if(sign<0)p.y-=.014;const n=normal((-s*Math.sin(pitch)-c*side*.22)*sign,sign,(-c*Math.sin(pitch)+s*side*.22)*sign);this.vertex(p,n,col,true,1,[.5+side*Math.pow(Math.sin(t*Math.PI),.55)*.48,t]);}
            for(let i=0;i<8;i++){const a=edge+i,b=edge+(i+1)%8;this.data.indices.push(center,sign>0?a:b,sign>0?b:a);}
        }return this;
    }

    /** Extruded arched panel: curved cottage gable, doors and window infills. */
    archPanel(x:number,y:number,z:number,w:number,straight:number,rise:number,depth:number,color:string,segments=16):this{
        const contour:XYZ[]=[{x:x-w/2,y,z},{x:x+w/2,y,z}];for(let i=0;i<=segments;i++){const a=i/segments*Math.PI;contour.push({x:x+Math.cos(a)*w/2,y:y+straight+Math.sin(a)*rise,z});}
        const center={x,y:y+straight*.5,z},front=z+depth*.5,back=z-depth*.5;
        for(let i=0;i<contour.length;i++){const a=contour[i],b=contour[(i+1)%contour.length],uv=(p:XYZ):[number,number]=>[(p.x-x)/w+.5,(p.y-y)/(straight+rise)];this.triangle({...center,z:front},{...a,z:front},{...b,z:front},color,[uv(center),uv(a),uv(b)]).triangle({...center,z:back},{...b,z:back},{...a,z:back},color,[uv(center),uv(b),uv(a)]).triangle({...a,z:back},{...b,z:back},{...b,z:front},color).triangle({...a,z:back},{...b,z:front},{...a,z:front},color);}
        return this;
    }

    /** A genuine open arch ring with depth; it does not fill the garage entrance. */
    archBand(x:number,y:number,z:number,w:number,straight:number,rise:number,band:number,depth:number,color:string,segments=18):this{
        const inner:XYZ[]=[{x:x-w/2,y,z}],outer:XYZ[]=[{x:x-w/2-band,y,z}];
        for(let i=0;i<=segments;i++){const a=Math.PI-i/segments*Math.PI;inner.push({x:x+Math.cos(a)*w/2,y:y+straight+Math.sin(a)*rise,z});outer.push({x:x+Math.cos(a)*(w/2+band),y:y+straight+Math.sin(a)*(rise+band),z});}inner.push({x:x+w/2,y,z});outer.push({x:x+w/2+band,y,z});
        for(let i=1;i<inner.length;i++){const a=inner[i-1],b=inner[i],c=outer[i],d=outer[i-1],front=z+depth*.5,back=z-depth*.5;this.triangle({...a,z:front},{...b,z:front},{...c,z:front},color).triangle({...a,z:front},{...c,z:front},{...d,z:front},color).triangle({...a,z:back},{...c,z:back},{...b,z:back},color).triangle({...a,z:back},{...d,z:back},{...c,z:back},color).triangle({...a,z:back},{...b,z:back},{...b,z:front},color).triangle({...a,z:back},{...b,z:front},{...a,z:front},color).triangle({...d,z:front},{...c,z:front},{...c,z:back},color).triangle({...d,z:front},{...c,z:back},{...d,z:back},color);}
        return this;
    }

    /** Smooth arc tube for tails, handles, smiling mouths, suspension cables and roof ridges. */
    curve(points:XYZ[],radius:number,color:string,segments=8):this {
        for(let i=1;i<points.length;i++)this.pipe(points[i-1],points[i],radius,color,segments);
        return this;
    }
}

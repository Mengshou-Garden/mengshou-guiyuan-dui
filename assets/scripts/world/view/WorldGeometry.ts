/** Small deterministic mesh kit. Geometry is original and generated locally. */
export interface WorldGeometryData { positions:number[]; normals:number[]; colors:number[]; indices:number[] }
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

export class WorldGeometry {
    readonly data:WorldGeometryData={positions:[],normals:[],colors:[],indices:[]};

    private vertex(p:XYZ,n:XYZ,color:RGB,shade=true):number {
        const i=this.data.positions.length/3;
        this.data.positions.push(p.x,p.y,p.z);this.data.normals.push(n.x,n.y,n.z);
        // Soft directional vertex lighting is deterministic and does not require shadow maps.
        const light=shade?Math.min(1.08,0.74+0.24*Math.max(0,n.x*-0.45+n.y*0.78+n.z*0.44)+0.07*n.y):1;
        this.data.colors.push(Math.min(1,color[0]*light),Math.min(1,color[1]*light),Math.min(1,color[2]*light),1);
        return i;
    }

    box(x:number,y:number,z:number,w:number,h:number,d:number,color:string,yaw=0,radius=0):this {
        const col=rgb(color),half=[w/2,h/2,d/2],r=Math.min(radius,...half),steps=r>0?4:1;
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
                this.vertex({x:x+rp.x,y:y+rp.y,z:z+rp.z},rn,col);
            }
            for(let j=0;j<steps;j++)for(let i=0;i<steps;i++){
                const a=base+j*(steps+1)+i,b=a+1,c=a+steps+1,dv=c+1;
                this.data.indices.push(a,b,c,b,dv,c);
            }
        }
        return this;
    }

    sphere(x:number,y:number,z:number,rx:number,ry:number,rz:number,color:string,yaw=0,segments=12,rings=8):this {
        const col=rgb(color),base=this.data.positions.length/3;
        for(let j=0;j<=rings;j++){
            const theta=j/rings*Math.PI;
            for(let i=0;i<=segments;i++){
                const phi=i/segments*Math.PI*2,sx=Math.sin(theta)*Math.cos(phi),sy=Math.cos(theta),sz=Math.sin(theta)*Math.sin(phi);
                const p=rotate({x:sx*rx,y:sy*ry,z:sz*rz},yaw),n=rotate(normal(sx/rx,sy/ry,sz/rz),yaw);
                this.vertex({x:x+p.x,y:y+p.y,z:z+p.z},n,col);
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
            this.vertex({x:p.x+(u.x*c+v.x*s)*r,y:p.y+(u.y*c+v.y*s)*r,z:p.z+(u.z*c+v.z*s)*r},n,col);
        }
        for(let i=0;i<segments;i++){const p=base+i,q=p+segments+1;this.data.indices.push(p,p+1,q,p+1,q+1,q);}
        for(let j=0;j<=1;j++){
            const p=j?b:a,r=j?endRadius:radius,n=j?axis:{x:-axis.x,y:-axis.y,z:-axis.z};
            const center=this.vertex(p,n,col),edge=this.data.positions.length/3;
            for(let i=0;i<=segments;i++){
                const t=i/segments*Math.PI*2;
                this.vertex({x:p.x+(u.x*Math.cos(t)+v.x*Math.sin(t))*r,y:p.y+(u.y*Math.cos(t)+v.y*Math.sin(t))*r,z:p.z+(u.z*Math.cos(t)+v.z*Math.sin(t))*r},n,col);
            }
            for(let i=0;i<segments;i++)this.data.indices.push(center,j?edge+i:edge+i+1,j?edge+i+1:edge+i);
        }
        return this;
    }

    triangle(a:XYZ,b:XYZ,c:XYZ,color:string):this {
        const ab={x:b.x-a.x,y:b.y-a.y,z:b.z-a.z},ac={x:c.x-a.x,y:c.y-a.y,z:c.z-a.z};
        const n=normal(ab.y*ac.z-ab.z*ac.y,ab.z*ac.x-ab.x*ac.z,ab.x*ac.y-ab.y*ac.x),col=rgb(color);
        const i=this.vertex(a,n,col);this.vertex(b,n,col);this.vertex(c,n,col);this.data.indices.push(i,i+1,i+2);return this;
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
}

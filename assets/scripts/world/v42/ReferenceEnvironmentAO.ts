/** Baked geometric visibility applied to the same runtime vertices, never an offline-only light. */
export const REFERENCE_AO_PROTOTYPES=['cottage','garage','treehouse','pool','tree','near-tree-0','near-tree-1','near-tree-2','near-tree-3','far-tree'] as const;
export interface ReferenceAOPrototype {hash:string;vertices:number;ao:string}
export interface ReferenceEnvironmentAOData {version:1;encoding:'base64-u8';prototypes:Record<string,ReferenceAOPrototype>}
interface Geometry {positions:readonly number[];normals:readonly number[];indices:readonly number[];colors:number[]}
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/',decoded=new WeakMap<ReferenceAOPrototype,Uint8Array>();
export function isReferenceEnvironmentAO(value:unknown):value is ReferenceEnvironmentAOData{
 const data=value as ReferenceEnvironmentAOData;if(!data||data.version!==1||data.encoding!=='base64-u8'||!data.prototypes||typeof data.prototypes!=='object'||Object.keys(data.prototypes).length!==REFERENCE_AO_PROTOTYPES.length)return false;
 return REFERENCE_AO_PROTOTYPES.every(id=>{const p=data.prototypes[id];return !!p&&/^fnv1a32:[0-9a-f]{8}$/.test(p.hash)&&Number.isInteger(p.vertices)&&p.vertices>0&&p.vertices<=200000&&typeof p.ao==='string'&&p.ao.length===Math.ceil(p.vertices/3)*4&&/^[A-Za-z0-9+/]*={0,2}$/.test(p.ao)&&p.ao.length-p.ao.replace(/=*$/,'').length===(3-p.vertices%3)%3;});
}
/** Quantized geometry and vertex order form one portable, deterministic signature. */
export function referenceGeometryHash(data:Pick<Geometry,'positions'|'normals'|'indices'>):string{
 let hash=2166136261;const add=(n:number)=>{let v=n|0;for(let i=0;i<4;i++){hash=Math.imul(hash^(v&255),16777619);v>>>=8;}};
 add(data.positions.length);add(data.normals.length);add(data.indices.length);
 for(const array of [data.positions,data.normals])for(const n of array){if(!Number.isFinite(n))throw new Error('Environment AO: mesh contains non-finite geometry');add(Math.round(n*100000));}
 for(const n of data.indices)add(n);return 'fnv1a32:'+(hash>>>0).toString(16).padStart(8,'0');
}
function bytes(p:ReferenceAOPrototype):Uint8Array{
 const cached=decoded.get(p);if(cached)return cached;const output=new Uint8Array(p.vertices);let cursor=0;
 for(let i=0;i<p.ao.length;i+=4){const a=alphabet.indexOf(p.ao[i]),b=alphabet.indexOf(p.ao[i+1]),c=p.ao[i+2]==='='?0:alphabet.indexOf(p.ao[i+2]),d=p.ao[i+3]==='='?0:alphabet.indexOf(p.ao[i+3]);if(a<0||b<0||c<0||d<0)throw new Error('Environment AO: invalid byte encoding');const n=(a<<18)|(b<<12)|(c<<6)|d;for(const shift of [16,8,0])if(cursor<output.length)output[cursor++]=(n>>>shift)&255;}
 if(cursor!==p.vertices)throw new Error('Environment AO: decoded byte count differs');decoded.set(p,output);return output;
}
export function applyReferenceEnvironmentAO(data:Geometry,library:ReferenceEnvironmentAOData,id:string):void{
 const entry=library.prototypes[id],count=data.positions.length/3;if(!entry||entry.vertices!==count||data.colors.length!==count*4||entry.hash!==referenceGeometryHash(data))throw new Error(`Environment AO geometry mismatch: ${id}; rebuild environment-ao.json from the current meshes`);
 const visibility=bytes(entry);for(let i=0;i<count;i++){// Cocos 3.8.8 gamma.chunk uses c*c and sqrt(c).
  const factor=Math.sqrt(visibility[i]/255);for(let k=0;k<3;k++)data.colors[i*4+k]*=factor;
 }
}

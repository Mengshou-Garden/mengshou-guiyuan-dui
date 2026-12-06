import {Color,EffectAsset,Material,Texture2D,Vec3} from 'cc';

/** The same fixed-sun equation is used by the runtime shader and offline inspection. */
export const REFERENCE_LIGHTING = Object.freeze({
 sunDirection:[-.48,.78,.40] as const,
 sunColor:[1.02,.90,.69] as const,
 ambientTop:[.40,.49,.42] as const,
 ambientGround:[.18,.23,.15] as const,
 sunStrength:.82,wrap:.16,specularScale:.45,
 fogColor:[.69,.79,.74] as const,fogStart:55,fogRange:110,fogStrength:.70,
});
export const REFERENCE_SURFACES:Record<string,{roughness:number;specular:number;alpha:number}>={
 matte:{roughness:.86,specular:.12,alpha:1},terrain:{roughness:.98,specular:.025,alpha:1},ground:{roughness:.95,specular:.05,alpha:1},fur:{roughness:.94,specular:.10,alpha:1},
 skin:{roughness:.72,specular:.22,alpha:1},cloth:{roughness:.95,specular:.07,alpha:1},
 enamel:{roughness:.32,specular:.72,alpha:1},glass:{roughness:.12,specular:.88,alpha:1},
 rubber:{roughness:.92,specular:.12,alpha:1},metal:{roughness:.24,specular:.88,alpha:1},
 light:{roughness:-1,specular:0,alpha:1},water:{roughness:.16,specular:.75,alpha:1},
 leaves:{roughness:.76,specular:.24,alpha:1},shadow:{roughness:-2,specular:0,alpha:1},
};
const clone=<T>(value:T):T=>JSON.parse(JSON.stringify(value)) as T;
const vector=(v:readonly number[])=>`vec3(${v.map(n=>Number(n).toFixed(4)).join(',')})`;

/**
 * Reuses the actual imported 3.8.8 binding layouts, then replaces the surface
 * calculation with world-normal lighting and view-dependent highlights.
 * This never assumes a missing builtin-standard asset is present.
 */
export function referenceEffectSpec(base:{techniques:EffectAsset.ITechniqueInfo[];shaders:EffectAsset.IShaderInfo[]},name:string){
 const techniques=clone(base.techniques),shaders=clone(base.shaders),programs=new Map<string,string>();
 for(const shader of shaders){
  const oldName=shader.name;shader.name=name+'|'+oldName;programs.set(oldName,shader.name);
  if(!oldName.includes('unlit-vs'))continue;
  for(const version of ['glsl1','glsl3','glsl4'] as const){
   const code=shader[version];if(!code?.vert||!code.frag)continue;
   const vout=version==='glsl1'?'varying':'out',fin=version==='glsl1'?'varying':'in';
   const declarations=`${vout} highp vec3 v_referenceNormal;\n${vout} highp vec3 v_referenceWorld;\n`;
   if(!code.vert.includes('vec4 vert ()'))throw new Error('ReferenceSurface: imported vertex entry differs from Cocos 3.8.8');
   code.vert=code.vert.replace('vec4 vert ()',declarations+'vec4 vert ()');
   const transform='CCGetWorldMatrix(matWorld);';
   if(!code.vert.includes(transform))throw new Error('ReferenceSurface: world matrix binding unavailable');
   // Column compensation is the inverse transpose for the rigid/orthogonal TRS models in this project.
   code.vert=code.vert.replace(transform,`${transform}\n  vec3 bx=matWorld[0].xyz,by=matWorld[1].xyz,bz=matWorld[2].xyz;\n  v_referenceNormal=normalize(bx*a_normal.x/max(dot(bx,bx),0.00001)+by*a_normal.y/max(dot(by,by),0.00001)+bz*a_normal.z/max(dot(bz,bz),0.00001));\n  v_referenceWorld=(matWorld*position).xyz;`);
   code.frag=code.frag.replace('vec4 frag ()',`${fin} highp vec3 v_referenceNormal;\n${fin} highp vec3 v_referenceWorld;\nvec4 frag ()`);
   code.frag=code.frag.replace('o.rgb *= colorScaleAndCutoff.xyz;','// colorScale stores roughness, specular and reserved surface parameters.');
   // Negative UV is the explicit, shared contract for pure-color eyes, skin, clothes and trim.
   const lookup=`vec2 referenceUV=v_uv;\n    bool grassSurface=colorScaleAndCutoff.z>0.5;\n    bool projected=v_uv.x < -2.5 && v_uv.x > -3.5;\n    if(projected){float slot=floor(v_uv.y+0.5);float density=abs(slot-6.0)<0.1?0.22:0.65;referenceUV=(vec2(mod(slot,4.0),3.0-floor(slot/4.0))+vec2(0.05)+fract(v_referenceWorld.xz*density)*0.90)/4.0;}\n    if(grassSurface){referenceUV=fract(v_referenceWorld.xz*0.35);o.rgb=vec3(0.86)+o.rgb*0.14;}\n    vec4 texColor = `;
   code.frag=code.frag.replace(/vec4 texColor = (texture2D|texture)\(mainTexture, v_uv\);/,(_,fn)=>lookup+fn+'(mainTexture, referenceUV);');
   code.frag=code.frag.replace('o *= texColor;','if (grassSurface || projected || (v_uv.x >= 0.0 && v_uv.y >= 0.0)) o *= texColor;');
   const lighting=`
  float roughness=colorScaleAndCutoff.x;
  bool glowing=false;
  #if USE_TEXTURE
  glowing=v_uv.x < -1.5 && v_uv.x > -2.5;
  #endif
  if(roughness>=0.0&&!glowing){
    vec3 N=normalize(v_referenceNormal),V=normalize(cc_cameraPos.xyz-v_referenceWorld);
    vec3 L=normalize(${vector(REFERENCE_LIGHTING.sunDirection)});
    float ndl=dot(N,L),diffuse=max(ndl,0.0);
    float wrapped=clamp((ndl+${REFERENCE_LIGHTING.wrap.toFixed(4)})/${(1+REFERENCE_LIGHTING.wrap).toFixed(4)},0.0,1.0);
    vec3 hemi=mix(${vector(REFERENCE_LIGHTING.ambientGround)},${vector(REFERENCE_LIGHTING.ambientTop)},clamp(N.y*0.5+0.5,0.0,1.0));
    vec3 light=hemi+${vector(REFERENCE_LIGHTING.sunColor)}*wrapped*${REFERENCE_LIGHTING.sunStrength.toFixed(4)};
    float shine=pow(max(dot(N,normalize(L+V)),0.0),mix(10.0,112.0,1.0-clamp(roughness,0.0,1.0)));
    vec3 highlight=vec3(1.0,0.93,0.78)*shine*colorScaleAndCutoff.y*${REFERENCE_LIGHTING.specularScale.toFixed(4)}*diffuse;
    o.rgb=o.rgb*light+highlight;
    float distanceFog=clamp((length(cc_cameraPos.xyz-v_referenceWorld)-${REFERENCE_LIGHTING.fogStart.toFixed(1)})/${REFERENCE_LIGHTING.fogRange.toFixed(1)},0.0,${REFERENCE_LIGHTING.fogStrength.toFixed(2)});
    o.rgb=mix(o.rgb,SRGBToLinear(${vector(REFERENCE_LIGHTING.fogColor)}),distanceFog);
  }else if(roughness>-1.5||glowing){o.rgb*=1.2;}
`;
   if(!code.frag.includes('CC_APPLY_FOG(o);'))throw new Error('ReferenceSurface: imported fragment entry differs from Cocos 3.8.8');
   code.frag=code.frag.replace('CC_APPLY_FOG(o);',lighting+'\n  CC_APPLY_FOG(o);');
  }
  let hash=2166136261;const text=shader.glsl1.vert+shader.glsl1.frag;for(let i=0;i<text.length;i++){hash^=text.charCodeAt(i);hash=Math.imul(hash,16777619);}shader.hash=hash>>>0;
 }
 for(const technique of techniques)for(const pass of technique.passes){const replacement=programs.get(pass.program);if(replacement)pass.program=replacement;}
 return{techniques,shaders};
}

/** One scene owns its effect/materials. The caller owns the injected textures. */
export class ReferenceSurface {
 private readonly effect:EffectAsset;private readonly materials=new Map<string,Material>();
 private atlas:Texture2D|null=null;private destroyed=false;
 constructor(atlas:Texture2D|null=null,private readonly grass:Texture2D|null=null){
  const base=EffectAsset.get('builtin-unlit');if(!base)throw new Error('缺少Cocos 3.8.8基础shader，无法建立真实3D光照材质');
  this.effect=new EffectAsset('reference-surface-v42');
  try{const spec=referenceEffectSpec(base,this.effect.name);this.effect.techniques=spec.techniques;this.effect.shaders=spec.shaders;this.effect.onLoaded();this.atlas=atlas;}
  catch(error){EffectAsset.remove(this.effect);this.effect.destroy();throw error;}
 }
 material(family='matte',transparent=false):Material{
  const key=family+':'+transparent;const previous=this.materials.get(key);if(previous)return previous;
  if(family==='terrain'&&!this.grass)throw new Error('缺少已登记的真实草地纹理');
  const texture=family==='terrain'?this.grass:this.atlas,surface=REFERENCE_SURFACES[family]||REFERENCE_SURFACES.matte,mat=new Material();this.materials.set(key,mat);
  mat.initialize({effectAsset:this.effect,technique:transparent||family==='glass'||surface.alpha<1?1:0,defines:{USE_VERTEX_COLOR:true,USE_TEXTURE:!!texture,USE_INSTANCING:family==='leaves'&&!transparent}});
  mat.setProperty('mainColor',new Color(255,255,255,Math.round(surface.alpha*255)));
  mat.setProperty('colorScale',new Vec3(surface.roughness,surface.specular,family==='terrain'?1:0));
  if(texture)mat.setProperty('mainTexture',texture);
  return mat;
 }
 setAtlas(texture:Texture2D):void{this.atlas=texture;for(const [key,mat]of this.materials){if(key.startsWith('terrain:'))continue;mat.recompileShaders({USE_TEXTURE:true});mat.setProperty('mainTexture',texture);}}
 destroy():void{if(this.destroyed)return;this.destroyed=true;for(const material of this.materials.values())material.destroy();this.materials.clear();EffectAsset.remove(this.effect);this.effect.destroy();}
}

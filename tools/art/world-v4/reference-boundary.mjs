/** Real 3.8.8 imported shader metadata and production packed meshes; only GPU objects are boundaries. */
import {readFileSync,existsSync} from 'node:fs';
const builtin=JSON.parse(readFileSync(new URL('./cocos-3.8.8-unlit-fixture.json',import.meta.url),'utf8'));
const heroes=()=>JSON.parse(readFileSync(new URL('../../../assets/resources/world-v42/heroes.json',import.meta.url),'utf8'));
export function referenceBoundary(Asset){
 const effects=new Map([['builtin-unlit',builtin]]);
 class EffectAsset extends Asset{
  constructor(name=''){super();this.name=name;}
  static get(name){return effects.get(name);}
  static remove(effect){effects.delete(typeof effect==='string'?effect:effect.name);}
  onLoaded(){effects.set(this.name,this);}
 }
 class Texture2D{constructor(name='surface-atlas'){this.name=name;this.path=new URL('../../../assets/resources/world-v42/'+name+'.jpg',import.meta.url).pathname;}}
 const atlas=new Texture2D(),grass=new Texture2D('grass-ground');
 return {EffectAsset,Texture2D,resources:{getReferenceTexture:(name='surface-atlas')=>name==='grass-ground'?grass:atlas,getReferenceHeroData:heroes,getReferenceEnvironmentAO:()=>{const file=new URL('../../../assets/resources/world-v42/environment-ao.json',import.meta.url);return process.env.RESCUE_BAKE_SOURCE==='1'?null:JSON.parse(readFileSync(file,'utf8'));}},builtin};
}

import { WORLD_V4_RULES_VERSION, createV4State, cloneV4State, isV4State, advanceV4Time, recoverV4MissingSpatial, migrateV3ToV4, type V4State } from './WorldV4Core';
import { createLifeState, migrateLifeV1ToV2 } from '../life/LifeCore';
import { isWorldState } from '../core/WorldCore';
import { compatibleStoragePort } from '../../platform/StoragePort';
import { trackEvent } from '../../platform/LocalAnalytics';
export const WORLD_V4_STORAGE_KEY = 'mengshou.world.v6.1.v2';
export const WORLD_V4_LEGACY_KEY = 'mengshou.world.v4';
export const WORLD_V4_V3_KEY = 'mengshou.world.v1';
export const WORLD_V4_PARK_KEY = 'mengshou.park.v1';
export const WORLD_V4_BACKUP_V3_KEY = 'mengshou.world.v4.backup.v3';
export const WORLD_V4_BACKUP_PARK_KEY = 'mengshou.world.v4.backup.park';
export type V4StorageStatus = 'ready' | 'write-failed' | 'read-failed' | 'unsupported' | 'corrupt' | 'conflict' | 'invalid-state' | 'migration-blocked';
export interface V4StoragePort { getItem(key:string):string|null;setItem(key:string,value:string):void }
export interface V4LoadResult { state:V4State;status:V4StorageStatus;message:string;migrated:boolean }
export interface V4WriteResult { ok:boolean;status:V4StorageStatus;message:string }
function parseV4(raw:string):{state?:V4State;status:V4StorageStatus}{
    let value:unknown;try{value=JSON.parse(raw);}catch{return {status:'corrupt'};}
    if(value&&typeof value==='object'&&!Array.isArray(value)){
        const v=value as {version?:unknown;rulesVersion?:unknown};
        if(typeof v.version==='number'&&v.version!==4)return {status:'unsupported'};
        if(v.version===4&&typeof v.rulesVersion==='string'&&v.rulesVersion!==WORLD_V4_RULES_VERSION)return {status:'unsupported'};
    }
    return isV4State(value)?{state:cloneV4State(value),status:'ready'}:{status:'corrupt'};
}
function migrate(state:V4State):V4State|null{
    const life=state.life?migrateLifeV1ToV2(state.life):createLifeState();
    if(!life)return null;
    const result={...state,life};return isV4State(result)?result:null;
}
/** V6.1 writes an independent slot; source slots remain byte-for-byte intact.
 * A write is successful only after exact read-back and schema validation. */
export class WorldV4Storage{
    private io:V4StoragePort;private storageStatus:V4StorageStatus='ready';
    private loaded=false;private baseline:string|null=null;private uncertain=false;
    private pendingWrite:string|undefined;private migrationSources=new Map<string,string|null>();
    constructor(io:V4StoragePort){this.io=compatibleStoragePort(io);}
    get status():V4StorageStatus{return this.storageStatus;}
    getStatus():V4StorageStatus{return this.storageStatus;}
    notice():string{
        const messages:Partial<Record<V4StorageStatus,string>>={
            'write-failed':'本次进度尚未安全保存，请保留页面并重试。',
            'read-failed':'暂时无法读取存档，原档已保留；本次进度尚未保存。',
            unsupported:'发现暂不支持的存档版本，原档已保留。',corrupt:'存档校验未通过，原文已保留，本次不会覆盖原档。',
            conflict:'检测到另一处更新了存档，已保留原档与本次进度。',
            'invalid-state':'本次进度校验未通过，原档已保留，请勿关闭。',
            'migration-blocked':'旧存档暂时无法安全迁移，全部原文已保留。'};
        return messages[this.storageStatus]||'';
    }
    load(nowMs=Date.now()):V4LoadResult{
        this.loaded=true;this.migrationSources.clear();this.pendingWrite=undefined;
        const result=(state:V4State,migrated=false,message=''):V4LoadResult=>({state,status:this.storageStatus,message:this.notice()||message,migrated});
        let raw:string|null;
        try{raw=this.io.getItem(WORLD_V4_STORAGE_KEY);}catch{this.storageStatus='read-failed';this.uncertain=true;return result(createV4State(nowMs));}
        this.baseline=raw;this.uncertain=false;
        let state:V4State;let migrated=false;
        if(raw!==null){
            const parsed=parseV4(raw);this.storageStatus=parsed.status;
            if(!parsed.state)return result(createV4State(nowMs));state=parsed.state;
        }else{
            let legacy:string|null,v3:string|null;
            try{
                legacy=this.io.getItem(WORLD_V4_LEGACY_KEY);v3=this.io.getItem(WORLD_V4_V3_KEY);
                this.migrationSources.set(WORLD_V4_LEGACY_KEY,legacy);this.migrationSources.set(WORLD_V4_V3_KEY,v3);
            }catch{this.storageStatus='read-failed';this.uncertain=true;return result(createV4State(nowMs));}
            if(legacy!==null){const parsed=parseV4(legacy);this.storageStatus=parsed.status;if(!parsed.state)return result(createV4State(nowMs));state=parsed.state;migrated=true;}
            else if(v3!==null){
                let old:unknown;try{old=JSON.parse(v3);}catch{this.storageStatus='migration-blocked';return result(createV4State(nowMs));}
                if(!isWorldState(old)){this.storageStatus='migration-blocked';return result(createV4State(nowMs));}
                state=migrateV3ToV4(old,nowMs);migrated=true;
            }else state=createV4State(nowMs);
        }
        const upgraded=migrate(state);
        if(!upgraded){this.storageStatus='migration-blocked';return result(state);}
        const recoveredRope=upgraded.spatial==null&&upgraded.rope.state!=='unattached';
        state=recoverV4MissingSpatial(advanceV4Time(upgraded,nowMs).state);
        if(state.spatial===undefined)state.spatial=null;
        for(const request of state.ads.requests)if(request.status==='pending')request.status='cancelled';
        this.storageStatus='ready';
        // Migration is deliberately committed now, before gameplay can mutate it.
        // Failed writes leave legacy bytes intact and keep the migrated state in memory.
        if(raw===null&&migrated){const saved=this.save(state);if(!saved.ok)return result(state,false);}
        return result(state,migrated,recoveredRope?'已回到挂绳检查点，原有奖励与物资已保留。':migrated?'已验证旧存档迁移，原始记录完整保留。':'');
    }
    save(state:V4State):V4WriteResult{
        const result=(ok:boolean):V4WriteResult=>{trackEvent('save_result',{mode:'world',result:ok?'verified':this.storageStatus});return {ok,status:this.storageStatus,message:this.notice()};};
        if(['unsupported','corrupt','conflict','migration-blocked'].includes(this.storageStatus))return result(false);
        if(!isV4State(state)){this.storageStatus='invalid-state';return result(false);}
        let existing:string|null;
        try{existing=this.io.getItem(WORLD_V4_STORAGE_KEY);}catch{this.storageStatus='read-failed';return result(false);}
        if(this.pendingWrite!==undefined&&existing===this.pendingWrite&&parseV4(existing).state){this.baseline=existing;this.pendingWrite=undefined;}
        if(!this.loaded||this.uncertain){
            try{if(existing!==null||this.io.getItem(WORLD_V4_LEGACY_KEY)!==null||this.io.getItem(WORLD_V4_V3_KEY)!==null){this.storageStatus='conflict';return result(false);}}
            catch{this.storageStatus='read-failed';return result(false);}
            this.baseline=null;this.loaded=true;this.uncertain=false;
        }
        if(existing!==this.baseline){this.storageStatus='conflict';return result(false);}
        try{for(const [key,value]of this.migrationSources)if(this.io.getItem(key)!==value){this.storageStatus='conflict';return result(false);}}
        catch{this.storageStatus='read-failed';return result(false);}
        let raw:string;try{raw=JSON.stringify(state);}catch{this.storageStatus='invalid-state';return result(false);}
        this.pendingWrite=raw;
        try{
            this.io.setItem(WORLD_V4_STORAGE_KEY,raw);
            const check=this.io.getItem(WORLD_V4_STORAGE_KEY);
            if(check!==raw||!parseV4(check).state){this.storageStatus='write-failed';return result(false);}
        }catch{this.storageStatus='write-failed';return result(false);}
        this.baseline=raw;this.pendingWrite=undefined;this.storageStatus='ready';this.migrationSources.clear();return result(true);
    }
}

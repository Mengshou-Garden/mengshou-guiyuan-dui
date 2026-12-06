/** Deterministic accounting through production progression, wallet and shop code.
 * This models awards and fixed-price affordability, never advertising revenue. */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
const scripts = new URL('../../assets/scripts/', import.meta.url).href;
const storageKey = Symbol.for('mengshou.economy-v61-storage');
const hook = registerHooks({ resolve(specifier, context, next) {
    if (specifier === 'cc') return { url:'data:text/javascript,export const sys={get localStorage(){return globalThis[Symbol.for("mengshou.economy-v61-storage")];}};',shortCircuit:true };
    if (context.parentURL?.startsWith(scripts) && specifier.startsWith('.') && !/\.[a-z]+$/.test(specifier)) return next(specifier+'.ts',context);
    return next(specifier,context);
} });
const { CAMPAIGN_ENTRIES: catalog, CAMPAIGN_CONTENT_HASH } = await import(scripts+'gameplay/core/CampaignManifest.ts');
const { completeMission } = await import(scripts+'gameplay/core/progression.ts');
const { loadPark, storePark, wallet, gardenSpend, purchaseParkCosmetic, equipParkCosmetic } = await import(scripts+'app/ParkSave.ts');
const { COSMETIC_ITEMS, COSMETIC_PRICE_POOL, cosmeticSpend } = await import(scripts+'gameplay/core/CosmeticShopCore.ts');
hook.deregister();
const quartet = ['forest-postman','starlight-platform','park-anniversary-cheer','homecoming-frame'];
function prepare(claimFraction) {
    const records = new Map();
    globalThis[storageKey] = { getItem:key=>records.get(key)??null,setItem:(key,value)=>records.set(key,value) };
    const save=loadPark(catalog), milestones=[];
    for (const entry of catalog) {
        save.progress=completeMission(save.progress,entry,entry.optimalSteps);
        if (claimFraction===1 || claimFraction===.3 && entry.index%10<3) save.bonusClaims.push(entry.id);
        if ((entry.index+1)%20===0) milestones.push({cleared:entry.index+1,starCoins:save.progress.coins,bonusClaims:save.bonusClaims.length,gross:wallet(save)});
    }
    save.gardens=[3,3,3,3];assert.equal(gardenSpend(save),52);assert.equal(storePark(save),true);
    return {save,milestones};
}
const scenarios=[];
for (const [name,fraction,expected] of [['free',0,1500],['thirty-percent-optional-bonus',.3,1800],['all-optional-bonus',1,2500]]) {
    const {save,milestones}=prepare(fraction);
    assert.equal(save.progress.coins,1500);assert.equal(wallet(save)+52,expected);
    const purchases=[];
    for (const item of COSMETIC_ITEMS) {
        const result=purchaseParkCosmetic(save,item.id);
        if (result.ok) {assert.equal(result.saved,true);purchases.push(item.id);}
        else assert.equal(result.reason,'insufficient-coins');
    }
    const after=wallet(save);assert.equal(after,expected-52-cosmeticSpend(save.cosmetics));
    const reloaded=loadPark(catalog);assert.equal(wallet(reloaded),after);assert.deepEqual(reloaded.cosmetics,save.cosmetics);
    const target=prepare(fraction).save;
    for (const id of quartet) {assert.equal(purchaseParkCosmetic(target,id).ok,true);assert.equal(equipParkCosmetic(target,id).ok,true);}
    scenarios.push({name,completed:500,baseStarCoins:1500,bonusClaims:save.bonusClaims.length,bonusCoins:save.bonusClaims.length*2,
        gross:expected,legacyGardenSpend:52,ascendingPriceStrategy:{owned:purchases,ownedCount:purchases.length,cosmeticSpend:cosmeticSpend(save.cosmetics),remaining:after},
        fourCategoryOutfit:{ids:quartet,cosmeticSpend:1120,remaining:wallet(target),equipped:target.cosmetics.equippedByCategory},milestones});
}
assert.equal(COSMETIC_PRICE_POOL,2400);assert.equal(COSMETIC_ITEMS[0].id,'forest-postman');assert.equal(COSMETIC_ITEMS[0].price,40);
const report={version:1,campaignHash:CAMPAIGN_CONTENT_HASH,method:'实际completeMission + ParkSave v2 + 固定价购买/装备/重新读档的确定性模拟',
    goods:COSMETIC_ITEMS.map(({id,title,category,price,unlockAt})=>({id,title,category,price,unlockAt})),pricePool:COSMETIC_PRICE_POOL,
    currenciesSeparated:true,cosmeticsChangeRules:false,scenarios,
    limits:['500关均为最优三星完成的收入上界；并非一般玩家完成进度预测。','补领比例是模型输入，不是已测广告观看率。','未预测eCPM、广告填充、收入、留存或真人游玩时长。']};
const path=new URL('../../levels/economy-500-report.json',import.meta.url);
if(process.argv.includes('--write'))writeFileSync(path,JSON.stringify(report,null,2)+'\n');
else assert.deepEqual(JSON.parse(readFileSync(path,'utf8')),report,'经济报告需重新生成');
console.log(JSON.stringify({campaignHash:CAMPAIGN_CONTENT_HASH,goods:COSMETIC_ITEMS.length,pricePool:COSMETIC_PRICE_POOL,
    scenarios:scenarios.map(({name,gross,ascendingPriceStrategy,fourCategoryOutfit})=>({name,gross,ascendingPriceStrategy,fourCategoryOutfit}))},null,2));
delete globalThis[storageKey];

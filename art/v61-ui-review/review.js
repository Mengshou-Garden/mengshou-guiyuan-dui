'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const ns = 'http://www.w3.org/2000/svg';
  let manifest, current, mode='side', generation=0;
  const cache = new Map();
  const typeNames = {Sprite:'独立图块',Label:'实时文字',Button:'按钮',TouchTarget:'触控区域',Graphics:'原生绘制',MaskGraphics:'遮罩形状',ScrollView:'滚动区域'};
  function showError(error) { $('error').textContent='对照资料暂时未读取完成，请刷新重试。'+(error?.message?' '+error.message:'');$('error').hidden=false; }
  function svgCrop(c) {
    const svg=document.createElementNS(ns,'svg');
    const r=c.sourceRect;
    svg.setAttribute('viewBox',[r.x,r.y,r.width,r.height].join(' '));
    svg.setAttribute('preserveAspectRatio','xMidYMid meet');
    const image=document.createElementNS(ns,'image');
    image.setAttribute('href',c.image);image.setAttribute('width',c.imageSize[0]);image.setAttribute('height',c.imageSize[1]);
    svg.append(image);return svg;
  }
  function drawParts() {
    const fragment=document.createDocumentFragment();
    const search=$('search').value.trim().toLowerCase(), type=$('type').value;
    for (const c of current.components) {
      if (search && !(c.name+' '+(c.text||'')).toLowerCase().includes(search)) continue;
      if (type!=='all' && c.type!==type && !(type==='Button'&&c.type==='TouchTarget') && !(type==='Graphics'&&['MaskGraphics','ScrollView'].includes(c.type))) continue;
      const card=document.createElement('article');card.className='part';
      const art=document.createElement('div');art.className='part-art';
      if(c.type==='Sprite'&&c.image&&c.sourceRect&&c.imageSize)art.append(svgCrop(c));
      else {const sample=document.createElement('p');sample.textContent=c.type==='Label'?c.text:(typeNames[c.type]||c.type);art.append(sample);}
      const info=document.createElement('div');info.className='part-info';
      const heading=document.createElement('strong');heading.textContent=c.name;info.append(heading);
      const rows=[typeNames[c.type]||c.type,c.spriteType==='nine-slice'?'九宫格伸缩':'',c.masked?'应用生产遮罩':'',
        c.rect?'位置 '+c.rect.x.toFixed(1)+', '+c.rect.y.toFixed(1)+' · '+c.rect.width.toFixed(1)+' × '+c.rect.height.toFixed(1):'',
        c.originalRect?'原图 '+Object.values(c.originalRect).map(n=>Number(n).toFixed(1)).join(' / '):''];
      for(const value of rows.filter(Boolean)){const p=document.createElement('p');p.textContent=value;info.append(p);}
      card.append(art,info);fragment.append(card);
    }
    $('parts').replaceChildren(fragment);
  }
  function drawHotspots() {
    for(const id of ['reference-hotspots','actual-hotspots']) {
      const layer=$(id);layer.replaceChildren();
      for(const c of current.components.filter(c=>['Button','TouchTarget'].includes(c.type)&&c.rect)) {
        const r=c.visibleBoundingRect||c.rect;if(r.width<=0||r.height<=0||r.x+r.width<=0||r.y+r.height<=0||r.x>=390||r.y>=844)continue;
        const spot=document.createElement('span');spot.className='hotspot'+(c.interactable===false?' disabled':'');
        spot.style.cssText=`left:${r.x/390*100}%;top:${r.y/844*100}%;width:${r.width/390*100}%;height:${r.height/844*100}%`;
        spot.title=c.name;layer.append(spot);
      }
    }
  }
  function switchMode(value) {
    mode=value;
    $('comparison').hidden=mode!=='side';$('overlay-panel').hidden=mode!=='overlay';$('parts-panel').hidden=mode!=='parts';
    document.querySelectorAll('[data-mode]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.mode===mode)));
    if(mode==='parts'&&current)drawParts();
  }
  async function selectPage(id) {
    const ticket=++generation;
    $('error').hidden=true;
    try {
      if(!cache.has(id)) {
        const response=await fetch('pages/'+id+'.json');if(!response.ok)throw Error('页面 '+id+' 暂不可用');
        cache.set(id,await response.json());
      }
      if(ticket!==generation)return;
      current=cache.get(id);$('page').value=id;
      const index=manifest.pages.findIndex(page=>page.id===id);
      $('previous').disabled=index===0;$('next').disabled=index===manifest.pages.length-1;
      $('category').textContent=Number(id)>38?'补充状态 · '+id:'最新基准 · '+id;
      $('heading').textContent=current.title;$('page-note').textContent=current.notes;
      $('counts').textContent=current.counts.sprites+' 个图块 · '+current.counts.labels+' 段文字 · '+current.counts.buttons+' 个控件';
      for(const name of ['reference','overlay-reference'])$(name).src=current.reference;
      for(const name of ['actual','overlay-actual'])$(name).src=current.actual;
      $('page-data').href='pages/'+id+'.json';$('browser-proof').hidden=id!=='01'||!manifest.browserHomepage;
      history.replaceState(null,'','#'+id);
      drawHotspots();if(mode==='parts')drawParts();
    }catch(error){showError(error);}
  }
  function step(direction) {
    if(!current||!manifest)return;
    const index=manifest.pages.findIndex(page=>page.id===current.referenceId)+direction;
    if(manifest.pages[index])selectPage(manifest.pages[index].id);
  }
  $('previous').onclick=()=>step(-1);$('next').onclick=()=>step(1);$('page').onchange=event=>selectPage(event.target.value);
  $('hotspots').onchange=event=>document.body.classList.toggle('show-hotspots',event.target.checked);
  $('opacity').oninput=event=>{$('overlay-actual').style.opacity=event.target.value/100;$('opacity-value').textContent=event.target.value+'%';};
  $('search').oninput=$('type').onchange=()=>{if(current)drawParts();};
  document.querySelectorAll('[data-mode]').forEach(button=>button.onclick=()=>switchMode(button.dataset.mode));
  document.addEventListener('keydown',event=>{if(/INPUT|SELECT|TEXTAREA/.test(event.target.tagName))return;if(event.key==='ArrowLeft')step(-1);if(event.key==='ArrowRight')step(1);});
  window.addEventListener('hashchange',()=>{const id=location.hash.slice(1);if(manifest?.pages.some(page=>page.id===id))selectPage(id);});
  fetch('manifest.json').then(response=>{if(!response.ok)throw Error('清单暂不可用');return response.json();}).then(value=>{
    manifest=value;for(const page of manifest.pages){const option=document.createElement('option');option.value=page.id;option.textContent=page.id+' · '+page.title;$('page').append(option);}
    const requested=location.hash.slice(1);selectPage(manifest.pages.some(page=>page.id===requested)?requested:'01');
  }).catch(showError);
})();

# ART-02｜扩充动物、车辆与横向栖息地

负责人 WINDOW-05 · V01 · 2026-11-19 · 待总控集成验收

沿用已获用户认可、经总控实装切片验收的 [ART-01 资产](ART-01_正式运行时资产.md)。本批使用内置 ImageGen 逐件绘制，参考图只使用项目已批准的兔、猴、企鹅、普通巴士、冷藏车与草地花园。未使用第三方素材库、字样或角色。生成源以文件标识追溯，用于项目归档与上线审核。

|资产 ID|资源路径|名称|导出尺寸|字节|视觉特征与锚点参考|生成源|
|---|---|---|---:|---:|---|---|
| CHR_FOX | [art/fox](../resources/art/fox.png) | 狐狸 | 512 × 476 | 219,091 | 尖耳、深色四爪和白尖蓬尾，脚底取四足支撑区中心。 | `exec-31c0399f-6bb2-4bb3-846b-21ea18e3ad0a.png` |
| CHR_GIRAFFE | [art/giraffe](../resources/art/giraffe.png) | 长颈鹿 | 266 × 512 | 112,738 | 长颈、短角、棕斑和四蹄，脚底取四蹄支撑区中心。 | `exec-cffeccba-e9a5-4222-b44a-ab9551c47687.png` |
| CHR_ELEPHANT | [art/elephant](../resources/art/elephant.png) | 大象 | 512 × 469 | 227,301 | 宽耳、上卷鼻尖和粗足，脚底取四足支撑区中心。 | `exec-796a485d-1709-4246-9a96-b50773ee284c.png` |
| CHR_OTTER | [art/otter](../resources/art/otter.png) | 水獭 | 512 × 332 | 124,815 | 短圆耳、奶油色喉斑、蹼足与低位直尾，脚底取身体下方撑地的爪子中心。 | `exec-a3726345-5b67-449d-b6fa-c39f262791d7.png` |
| VEH_TALL | [art/tall](../resources/art/tall.png) | 高顶运输车 | 512 × 366 | 195,254 | 加高箱体、窄高窗和带铰链侧门，地面落点取前后可见轮子的接地线中点，装载参照取侧门下沿。 | `exec-fea428d2-6696-47a8-be64-6e7721220f80.png` |
| VEH_WATER | [art/water](../resources/art/water.png) | 水槽运输车 | 512 × 287 | 174,984 | 外露水槽、水线与循环管，地面落点取前后可见轮子的接地线中点，侧面踏步是设施接入参照。 | `exec-17d077a0-087a-4ead-9a9b-6e37a735817b.png` |
| ENV_WOOD | [art/wood](../resources/art/wood.jpg) | 树冠森林 | 1200 × 800 | 274,738 | 树冠、木栈道和蕨类在周边，中央草地供动物和设施叠加。居中。 | `exec-67f5e373-af79-4c10-a22e-1328fa37849d.png` |
| ENV_COAST | [art/coast](../resources/art/coast.jpg) | 冷凉海湾 | 1200 × 800 | 227,402 | 企鹅与水獭可共用的温和冷凉海湾，浅水在右上，宽缓浅色干岸留给动物和设施。居中。 | `exec-2d29049e-cdff-4a10-8125-afc8a8565a2a.png` |
| ENV_SAVANNA | [art/savanna](../resources/art/savanna.jpg) | 稀树草原 | 1200 × 800 | 225,493 | 两侧伞形树、暖金草色和远处台地，中央留大面积平缓旱草地。居中。 | `exec-b3cd049a-92c7-4be0-9d40-2fecc2df403a.png` |

## 导出与接入

- 六件单体为带抗锯齿透明边缘的 RGBA PNG，最长边 512 像素。独立生成后用 Lanczos 缩放，清理极低透明度像素，四边至少留 8 像素透明区，PNG 无损压缩。预设保持全画幅，SpriteFrame 枢轴为画布中心，场景落点按上表设置。本批为静态单帧。
- 三张底图均从 1536 × 1024 原图等比缩至 1200 × 800，采用不透明 RGB JPEG、质量 90、全色度采样。与重采样源图相比，森林、海湾、草原的 RGB 平均通道 RMS 分别为 2.66、2.16、2.18。三张底图均留有连续可用地面，动态设施和动物从上层叠加。九件运行图像共 1,781,816 字节。
- 在 Creator 3.8.8 中用 `resources.load('art/<key>/spriteFrame', SpriteFrame, callback)` 载入，栖息地卡片按 3:2 等比绘制。角色和车辆保持自身宽高比。静态贴图不含文字、游戏界面或设施状态。

## 验证

- 用浅米白与深绿底目检透明边缘。灰度缩图仍能区分狐尾、长颈、象鼻和水獭低垂的长尾，并可凭加高箱体和外露水槽区分两辆车。长颈鹿首稿雾边经重生成后复核，在两种测试底色上均未见雾边。
- 在隔离工程完成 Cocos Creator 3.8.8 Web Mobile 构建。在 Chrome 360 × 640 临时画面逐件加载并渲染九个 SpriteFrame，SpriteFrame、Texture2D 和源图尺寸一致。另在 3:2 卡片上叠加动物，验证栖息地底图留白。
- 正式关卡与园区页的布局、设施遮挡、装载动画、微信开发者工具及真机效果待总控验证。

## 生成提示词

<details>
<summary>狐狸</summary>

One independent, ready-to-export sprite for the original Chinese mobile game 萌兽归园队. Given files are approved style references ONLY. Render only the new requested subject, exactly one complete object, carefully centered with abundant empty padding surrounding it, on truly transparent RGBA with transparent negative spaces. No ground, shadow cast on a floor, scenery, frame, sticker border, checker pattern, writing, numbers, brand marks, additional objects, or other characters. Match references' sculpted matte 2.5D cartoon volume, warm upper-left studio light, subtle texture, clear silhouettes and readability at tiny size. Full-body neutral idle, elevated front three-quarter game view facing image-left, expressive dark eyes, clear individual feet and natural species anatomy simplified to read on a mobile screen. No outfit or props. A single friendly small red fox, warm rusty copper red fur, cream cheeks and chest, pointed triangular ears with dark tips, small dark paws, narrow short fox muzzle with dark nose, very large full bushy tail swept to image-right with a distinct ivory tip and some transparent clearance between tail and legs. Standing on four paws. Distinct from a rabbit and monkey; stylized and approachable, with a little smile.

</details>

<details>
<summary>长颈鹿</summary>

One independent, ready-to-export sprite for the original Chinese mobile game 萌兽归园队. Given files are approved style references ONLY. Render only the new requested subject, exactly one complete object, carefully centered with abundant empty padding surrounding it, on truly transparent RGBA with transparent negative spaces. No ground, shadow cast on a floor, scenery, frame, sticker border, checker pattern, writing, numbers, brand marks, additional objects, or other characters. Match references' sculpted matte 2.5D cartoon volume, warm upper-left studio light, subtle texture, clear silhouettes and readability at tiny size. Full-body neutral idle, elevated front three-quarter game view facing image-left, expressive dark eyes, clear individual feet and natural species anatomy simplified to read on a mobile screen. No outfit or props. A single friendly young giraffe, vertically elongated but compact enough for a game sprite. Easy-to-read long elegant neck with clear gap above shoulders, small head with round ossicones and two ears, simplified warm honey and chestnut patches with no dense repeats, four shortish clear hooved legs and slender tufted tail. Keep all of the top and feet fully within the frame. Portrait 2:3 image composition.

首稿 `exec-0d780b67-b084-4d5d-82e3-21cc8c4357b1.png` 有头顶雾边。保留造型并清理透明背景的修正版提示词如下。

Edit the supplied original giraffe sprite for an actual game asset. Preserve this exact one individual, its position, cream and honey colors, anatomy, reassuring face, raised ossicones, all hooves, left-facing three-quarter pose, softly sculpted style, and entire silhouette. Make all surrounding pixels completely transparent: the current semitransparent whitish haze visible behind the top of its head and little horns must disappear completely. Remove any luminous aura, ambient fog, soft square, gray background, floor or cast shadow in the whole frame. Keep existing sharp silhouette antialiasing only, fur edge no glow. Real clean RGBA alpha. Uncropped whole single animal, clear transparent space above the horns, no text or marks.

</details>

<details>
<summary>大象</summary>

One independent, ready-to-export sprite for the original Chinese mobile game 萌兽归园队. Given files are approved style references ONLY. Render only the new requested subject, exactly one complete object, carefully centered with abundant empty padding surrounding it, on truly transparent RGBA with transparent negative spaces. No ground, shadow cast on a floor, scenery, frame, sticker border, checker pattern, writing, numbers, brand marks, additional objects, or other characters. Match references' sculpted matte 2.5D cartoon volume, warm upper-left studio light, subtle texture, clear silhouettes and readability at tiny size. Full-body neutral idle, elevated front three-quarter game view facing image-left, expressive dark eyes, clear individual feet and natural species anatomy simplified to read on a mobile screen. No outfit or props. A single gentle small elephant with a low, weighty round body, cool muted slate-gray matte skin, oversized broad ears with warm gray mauve interior, softly S-curved short trunk raised slightly towards image-left with visible tip, tiny rounded tusk nubs or no tusks, four solid feet, gentle face. Simple ear edges and trunk silhouette, warm highlights, no wrinkly realism.

</details>

<details>
<summary>水獭</summary>

One independent, ready-to-export sprite for the original Chinese mobile game 萌兽归园队. Given files are approved style references ONLY. Render only the new requested subject, exactly one complete object, carefully centered with abundant empty padding surrounding it, on truly transparent RGBA with transparent negative spaces. No ground, shadow cast on a floor, scenery, frame, sticker border, checker pattern, writing, numbers, brand marks, additional objects, or other characters. Match references' sculpted matte 2.5D cartoon volume, warm upper-left studio light, subtle texture, clear silhouettes and readability at tiny size. Full-body neutral idle, elevated front three-quarter game view facing image-left, expressive dark eyes, clear individual feet and natural species anatomy simplified to read on a mobile screen. No outfit or props. A single friendly river otter, rounded stretched seal-like body seated low, dark cocoa-brown fur, cream otter muzzle, cheeks and throat patch, tiny rounded ears close to skull, three subtle whisker dots, low broad webbed paws and a long thick straight tapering tail trailing to image-right close to the ground. Clear open space under outer tail if possible, avoid curling tail. Warm whisker details, no accessories, no fish.

</details>

<details>
<summary>高顶运输车</summary>

One independent, ready-to-export sprite for the original Chinese mobile game 萌兽归园队. Given files are approved style references ONLY. Render only the new requested subject, exactly one complete object, carefully centered with abundant empty padding surrounding it, on truly transparent RGBA with transparent negative spaces. No ground, shadow cast on a floor, scenery, frame, sticker border, checker pattern, writing, numbers, brand marks, additional objects, or other characters. Match references' sculpted matte 2.5D cartoon volume, warm upper-left studio light, subtle texture, clear silhouettes and readability at tiny size. Horizontal landscape composition and whole vehicle facing image-left, moderately elevated three-quarter camera showing long visible side and front. Match vehicle references' paint, scale of wheels and chassis, windshield material, panel seams, and warm highlight. No passengers. Facility visible in silhouette and structure, not dependent on color; make wheels and loading threshold distinct. One tall-roof animal rescue vehicle for a giraffe. Sculpt an unmistakable two-height roof silhouette: compact normal-height rounded cab followed by an extra-tall insulated light cream and soft sage-green passenger box with a high curved roof, two tall vertical dark glass ventilation windows, visible large tall side loading door outlined with warm bronze hinges and lowered inset threshold. No snowflake, no refrigeration equipment, no water. Slightly taller box than an ordinary rescue bus, wheels stay in the same family.

</details>

<details>
<summary>水槽运输车</summary>

One independent, ready-to-export sprite for the original Chinese mobile game 萌兽归园队. Given files are approved style references ONLY. Render only the new requested subject, exactly one complete object, carefully centered with abundant empty padding surrounding it, on truly transparent RGBA with transparent negative spaces. No ground, shadow cast on a floor, scenery, frame, sticker border, checker pattern, writing, numbers, brand marks, additional objects, or other characters. Match references' sculpted matte 2.5D cartoon volume, warm upper-left studio light, subtle texture, clear silhouettes and readability at tiny size. Horizontal landscape composition and whole vehicle facing image-left, moderately elevated three-quarter camera showing long visible side and front. Match vehicle references' paint, scale of wheels and chassis, windshield material, panel seams, and warm highlight. No passengers. Facility visible in silhouette and structure, not dependent on color; make wheels and loading threshold distinct. One otter water transport truck. A compact jade teal cab at the front and a distinct accessible wide oval open-top tank directly behind it with rounded pale cream support rails, near wall with broad clear transparent inspection panel containing visible clean lake-blue water and one broad waterline, simple external recirculation pipe and pump silhouette. Include a visible side service hatch seam and cream step on the chassis. Show actual contained water; do not make a sealed box truck or tanker cylinder. No snowflake or ice. No loose water outside the tank.

</details>

<details>
<summary>树冠森林</summary>

Create one finished original 3:2 horizontal full-bleed environment background for the animal habitat growth screen in 萌兽归园队. The approved Grass Garden art provided is a STYLE reference only. Match softly sculpted premium matte 2.5D cartoon environments, crisp high three-quarter game view, gentle upper-left light, rounded silhouettes and restrained leaf textures. Adapt the frame to a new, evocative natural habitat. Calm atmospheric distance in the top quarter, detailed visual bookends at outer edges, and a genuinely broad and mostly level open area from x=14%–86%, y=36%–86% for placing dynamic animals and growth facilities. Clear the central area of built props and distracting bright spots, use quiet ground colors with little texture behind UI. No animals, people, text, numbers, iconography, frames, logos, overlays, UI or other game content. No deep perspective or viewport mockup. A complete widescreen background asset, exact 3:2 landscape composition. Habitat: Canopy Woods. A cozy temperate woodland glade with tall rounded deciduous crowns, rich green edge foliage, layered view into a mixed canopy behind, mossy roots and pale warm broken morning light. At the far left margin only, subtle rustic timber walkway on short supports under a large tree; at the right margin a low mossy boulder and ferns. Let a broad, clear low grass-and-earth glade stretch seamlessly across the center and foreground, preserving usable open surface. No central tree trunk, constructed platforms or shadows bisect the glade.

</details>

<details>
<summary>冷凉海湾</summary>

Create one finished original 3:2 horizontal full-bleed environment background for the animal habitat growth screen in 萌兽归园队. The approved Grass Garden art provided is a STYLE reference only. Match softly sculpted premium matte 2.5D cartoon environments, crisp high three-quarter game view, gentle upper-left light, rounded silhouettes and restrained leaf textures. Adapt the frame to a new, evocative natural habitat. Calm atmospheric distance in the top quarter, detailed visual bookends at outer edges, and a genuinely broad and mostly level open area from x=14%–86%, y=36%–86% for placing dynamic animals and growth facilities. Clear the central area of built props and distracting bright spots, use quiet ground colors with little texture behind UI. No animals, people, text, numbers, iconography, frames, logos, overlays, UI or other game content. No deep perspective or viewport mockup. A complete widescreen background asset, exact 3:2 landscape composition. Habitat: Coolwater Cove, a mild cool coastal habitat suitable for both penguin and otter. On the far top and right, calm shallow clear muted teal-blue bay with simple ripples, low rounded slate rocks near outer right bank, distant sea stacks and muted evergreen shoreline; touches of pale cool mist under soft cool daylight with warm highlights on stone, a few tufts of coastal grass. A wide continuous gently sloping pale gray warm-sand and slate shore terrace occupies the central and lower area and is visibly dry for placing land facilities. Keep shoreline gentle and mostly behind that terrace; one shallow quiet sliver on the right can hold water interactions. No snow, icebergs, tropical palms, waves breaking across the center or dangerous cliff.

</details>

<details>
<summary>稀树草原</summary>

Create one finished original 3:2 horizontal full-bleed environment background for the animal habitat growth screen in 萌兽归园队. The approved Grass Garden art provided is a STYLE reference only. Match softly sculpted premium matte 2.5D cartoon environments, crisp high three-quarter game view, gentle upper-left light, rounded silhouettes and restrained leaf textures. Adapt the frame to a new, evocative natural habitat. Calm atmospheric distance in the top quarter, detailed visual bookends at outer edges, and a genuinely broad and mostly level open area from x=14%–86%, y=36%–86% for placing dynamic animals and growth facilities. Clear the central area of built props and distracting bright spots, use quiet ground colors with little texture behind UI. No animals, people, text, numbers, iconography, frames, logos, overlays, UI or other game content. No deep perspective or viewport mockup. A complete widescreen background asset, exact 3:2 landscape composition. Habitat: Sunlit Savanna, wide dry golden-green grassland, low warm ochre plateau silhouettes and pale blue sky in the distance, two distinct umbrella acacias toward far left and far right, small natural stone group and sparse tufts at edges only. Soft morning sun with gentle shadow. Open central gently sloped grass and dusty plain with warm quiet colors, broad enough for giraffe and elephant and growth facilities. No inner trees or streams, no strong diagonal shadows blocking the activity area, no built objects.

</details>

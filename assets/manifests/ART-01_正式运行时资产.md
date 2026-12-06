# ART-01｜首批正式运行时美术

负责人 WINDOW-05 · V01 · 2026-11-19 · 资产已通过本地导入和渲染检查，待总控集成验收。

本批沿用用户已确认的[首版原创风格板](P0-ART-01_STYLE_BOARD_V01.png)。外部参考图只用于本地判断信息层级与画面密度。七件素材各用一次内置 ImageGen 独立成图，生成时只输入项目自有风格板。下表记录生成源文件标识，便于项目归档和上线审核。未使用第三方素材库资源。

|资产 ID|资源路径|尺寸|字节|用途及锚点参考|生成源|
|---|---|---:|---:|---|---|
| ENV_TRANSFER_STATION | [art/station](../resources/art/station.jpg) | 1080 × 1920 | 364,775 | 转运站底图，中央留连续硬地。居中锚定。 | `exec-e85a2b86-fa71-4bbd-a21a-4e088633138c.png` |
| ENV_GRASS_GARDEN | [art/meadow](../resources/art/meadow.jpg) | 1080 × 1920 | 412,915 | 草地栖息地底图，树荫、饮水点、园门和开放活动面。居中锚定。 | `exec-8c6ccb76-0bc9-46b8-8e9f-fb50f6f4510e.png` |
| CHR_RABBIT | [art/rabbit](../resources/art/rabbit.png) | 299 × 512 | 142,057 | 奶油色长耳兔，待机单体。落点取两只后脚的底边中心。 | `exec-dbc83543-c80b-45c7-a8ad-0d573f7b2466.png` |
| CHR_MONKEY | [art/monkey](../resources/art/monkey.png) | 512 × 453 | 207,988 | 栗色卷尾猴，待机单体。落点取四足支撑区中心，忽略右侧卷尾。 | `exec-18505d18-76ff-4cb4-833a-282f1e940b73.png` |
| CHR_PENGUIN | [art/penguin](../resources/art/penguin.png) | 472 × 512 | 216,854 | 炭灰短翅企鹅，待机单体。落点取两只橙色脚掌底边中心。 | `exec-444fd62c-d190-444a-bd82-dbd4105cae9b.png` |
| VEH_BUS_NORMAL | [art/bus](../resources/art/bus.png) | 512 × 270 | 148,026 | 奶油绿普通巴士，朝左。车身落点取前后可见轮接地线的中点，黄框侧门底沿为装载参考。 | `exec-a4b600be-705a-4520-b29e-dcfe3b13ced5.png` |
| VEH_TRUCK_COLD | [art/cold](../resources/art/cold.png) | 512 × 335 | 186,473 | 冰蓝冷藏车，朝左。车身落点取轮胎接地线的中点，带雪花的侧门底沿为装载参考，旁侧可见门锁及铰链。 | `exec-4cf81947-59f8-43da-b4f4-13654b208cef.png` |

## 接入

两张底图为 RGB JPEG。五件单体为 RGBA PNG，均独立出图及导出，透明边缘保留至少 8 像素，最长边为 512 像素。各静态 SpriteFrame 保留原图画幅并以画布中心为枢轴，装载位置和落地锚点由场景节点按上表参照设置。动画帧率对本批静态图不适用。

Creator 3.8.8 下用 `resources.load('art/station/spriteFrame', SpriteFrame, callback)` 载入 SpriteFrame。以 9:16 等比绘制底图，动态道路、车位、车辆、动物和界面从上层叠加。转运站站亭、远山与围栏位于画面上部，25%–89% 的纵向区间为连续低纹理硬地。草地花园的活动面位于视觉中央，门、饮水点、树和围栏位于周边。

两张底图源文件均为 941 × 1672，导出时等比重采样到 1080 × 1920，JPEG 质量 90、全色度采样。以重采样源图为比较基准，JPEG 的 RGB 平均通道 RMS 误差均为 1.68。单体以 Lanczos 缩放，清理极低透明度像素，保留抗锯齿边缘并以 PNG 无损压缩导出。七件实际图像共 1,679,088 字节。

## 验证

- 在浅米白和深绿底上检查透明边缘，并在单体高度约 30–54 像素的样本检查剪影。三种动物可凭长耳、卷尾和短翅区分，车辆在缩小后也可用长窗客车与方箱货车的轮廓区分。冷藏门锁及铰链在近看时更容易辨认。
- Creator 3.8.8 使用隔离工程完成 Web Mobile 构建。Chrome 以 360 × 640 竖屏从实际构建包载入七个 `art/*/spriteFrame`。SpriteFrame、Texture2D 与源图尺寸一致，浏览器未报告脚本异常或资源请求失败。在临时渲染画面叠加两辆车、泊位、箭头和三种动物，复核两张底图及实际纹理边缘。
- 正式关卡与 HUD 遮挡、实际落点、完整上下车动画、微信开发者工具、真机内存和包体仍待总控联调验证。

## 生成提示词

<details>
<summary>转运站</summary>

Create one original game environment background plate, vertical portrait 9:16 framing, 1080x1920 intent, for the Chinese animal rescue puzzle 萌兽归园队. The supplied approved board is a STYLE reference only: carry over the third row station's matte molded 2.5D cartoon, warm pale stone, forest green painted roof, timber fence, and soft golden light. Paint a new uninterrupted full-bleed view from an elevated 3/4 game camera, welcoming rescue depot at the foot of distant layered blue-green hills, naturally arranged trees and a small crafted cream stone station shelter with sage green roof at the upper left or behind the play area. Early sunny morning light from upper left. Keep all details that would act like foreground obstructions, including the shelter, shrubs, timber fence and flowers, in the outermost edges and the top quarter only. From 29% to 85% down, clear the central 90% of image width for dynamic gameplay: one broad continuous muted warm gray compacted paved apron, very low-contrast surface grain, no seams that resemble routes or grid lines. The apron transitions to a similarly quiet edge in the bottom 15% for overlay controls. Make the transition into the distant scenery natural and softly atmospheric. No dramatic shadows on the central apron. Rich but clean around the perimeter, with distinct distant mountain silhouette and layered foliage. Original premium high-detail handcrafted cartoon game background with matte materials and readable large shapes. No animals, vehicles, signs with characters, writing, numbers, UI, logos, weapons, parking markings, lane arrows, painted lines, paths through the apron, fences through the middle, board layouts, borders, or graphic frames. It must read as one complete animated-film-style world, an open empty transfer station with a generous smooth gameplay surface.

</details>

<details>
<summary>草地花园</summary>

Create one original 9:16 vertical full-bleed 2.5D cartoon mobile game background for 萌兽归园队, with no text or UI. The supplied board is style and habitat reference. Realize a new full environment called Grass Garden, with richly layered rounded deciduous foliage, soft golden upper-left morning light, distant rounded ridges, sunlit grassy meadow framed by timber fencing near the far margins, a clear small garden gate at one side, one large shady tree and a shallow blue stone drinking basin to the side. Leave a wide inviting open green activity area in the central 75% with little texture and no obstructions. Grass tapers to a quiet foreground for overlays. High three-quarter game camera, softly sculpted matte materials, restrained highlights, legible broad shapes and slightly stylized color. No animals, people, signs, stickers, floating props, text, numbers, gameplay markings, UI, or borders. Single complete animated-film style image.

</details>

<details>
<summary>兔子</summary>

Create one independent original game sprite for 萌兽归园队. The supplied board is the approved character and material design reference. Render a new image of ONLY the requested object, fully visible, centered, a single view with clear margin everywhere. Real transparent alpha around the silhouette and in holes. No floor, ground plane, cast shadow, backdrop, text, logo, frame, panels, or any other object. Soft lighting from upper left; softly sculpted matte 2.5D material, restrained texture and big readable shapes. Mobile-size clarity. Elevated front-facing three-quarter view showing a little of the top of the head, gently facing image-left, relaxed cheerful neutral idle, clear grounded feet and expressive features. Render the reference board's cream rabbit: two very long upright ears slightly spread with warm pink insides, rounded cream head, visible separated front paws, tiny pink triangular nose, large dark warm eyes, little round tail. Keep bare fur, no clothing or accessories. No other animals.

</details>

<details>
<summary>猴子</summary>

Create one independent original game sprite for 萌兽归园队. The supplied board is the approved character and material design reference. Render a new image of ONLY the requested object, fully visible, centered, a single view with clear margin everywhere. Real transparent alpha around the silhouette and in holes. No floor, ground plane, cast shadow, backdrop, text, logo, frame, panels, or any other object. Soft lighting from upper left; softly sculpted matte 2.5D material, restrained texture and big readable shapes. Mobile-size clarity. Elevated front-facing three-quarter view showing a little of the top of the head, gently facing image-left, relaxed cheerful neutral idle, clear grounded feet and expressive features. Render the reference board's chestnut monkey: warm tan muzzle and inner ears, rounded ears, three small forehead tufts, four clear paws in stable crouch, ONE long outward curled tail with a large well-defined transparent negative space beside the body. No clothing or accessories. No other animals.

</details>

<details>
<summary>企鹅</summary>

Create one independent original game sprite for 萌兽归园队. The supplied board is the approved character and material design reference. Render a new image of ONLY the requested object, fully visible, centered, a single view with clear margin everywhere. Real transparent alpha around the silhouette and in holes. No floor, ground plane, cast shadow, backdrop, text, logo, frame, panels, or any other object. Soft lighting from upper left; softly sculpted matte 2.5D material, restrained texture and big readable shapes. Mobile-size clarity. Elevated front-facing three-quarter view showing a little of the top of the head, gently facing image-left, relaxed cheerful neutral idle, clear grounded feet and expressive features. Render the reference board's plump charcoal and cream penguin: bright warm orange compact beak and two orange webbed feet, dark rounded head with warm ivory face bib and belly, two short flippers visibly separate from body silhouette in a relaxed lowered position. No clothing or accessories. No other animals.

</details>

<details>
<summary>普通救援巴士</summary>

Create one independent original game sprite for 萌兽归园队. The supplied board is the approved character and material design reference. Render a new image of ONLY the requested object, fully visible, centered, a single view with clear margin everywhere. Real transparent alpha around the silhouette and in holes. No floor, ground plane, cast shadow, backdrop, text, logo, frame, panels, or any other object. Soft lighting from upper left; softly sculpted matte 2.5D material, restrained texture and big readable shapes. Mobile-size clarity. Landscape frame; show the vehicle long side and front, facing left, with the same modestly elevated camera and clear wheel contact points. Emphasize the horizontal length. Render the board's normal rescue bus: forest-green lower half, warm cream roof and stripe, two visible dark wheels with beige hubcaps, clean blue-gray glass, continuous row of side windows with subdued seats, clear single pair of passenger doors with visible yellow edge and step on the visible side. No markings, letters, passengers or special equipment; a friendly compact silhouette.

</details>

<details>
<summary>冷藏运输车</summary>

Create one independent original game sprite for 萌兽归园队. The supplied board is the approved character and material design reference. Render a new image of ONLY the requested object, fully visible, centered, a single view with clear margin everywhere. Real transparent alpha around the silhouette and in holes. No floor, ground plane, cast shadow, backdrop, text, logo, frame, panels, or any other object. Soft lighting from upper left; softly sculpted matte 2.5D material, restrained texture and big readable shapes. Mobile-size clarity. Landscape frame; show the vehicle long side and front, facing left, with the same modestly elevated camera and clear wheel contact points. Emphasize the horizontal length. Render the board's refrigerated transport truck: ice-blue cab, pale blue squared insulated box, roof-mounted cream cooling unit with bold grille, dark tires with cream hubs, large simple blue six-point snowflake on the visible side. Integrate a visibly delineated closed insulated side loading door with real hinges, latch and a small threshold step, place the snowflake on that door panel. Clear safe opening outline. No text, people, snow effects or cargo.

</details>

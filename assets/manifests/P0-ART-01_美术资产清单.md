# P0-ART-01｜切片美术风格预览与首批资产清单

[查看完整风格板](P0-ART-01_STYLE_BOARD_V01.png) · PNG，1024 × 1536，RGB，2,280,718 字节

**2026-11-19 用户已确认方向。** 后续美术沿用首版风格板的视觉方向。实际关卡按 9:16 的 1080 × 1920 设计参照重新排布，风格板画幅为 2:3。正式资产须按下方清单独立导出并登记，风格板没有接入场景、图集或任何运行时资源引用。

## 已确认的视觉方向

- **造型与材质。** 三种动物共用圆润的大形、清楚的五官和柔和哑光材质。兔子用直立长耳，猴子用留有负空间的外卷长尾，企鹅用圆身体、短翅和楔形喙。车辆用哑光漆与少量玻璃高光，场景减少可操作区域附近的花草和纹理。
- **镜头与比例。** 关卡采用高位轻斜三分之四视角和同向柔光。板上动物的展示视角比场景低，车辆与动物也分栏放大。定稿前在同一关卡镜头下核对脚底、轮轴、车门、站位与地面尺度，确认上车路径及遮挡关系。
- **颜色与符号。** 森林绿和奶油白对应普通巴士，冰蓝配合雪花、方形箱体及车顶冷机对应冷藏车。车辆选中用描边与选中标记，拒载用禁止形符号和短原因，装载确认用对勾与容量格变化。颜色、符号、文字组合以 UI 集成后的实测为准。
- **场景层次。** 转运站用低饱和路面、泊位轮廓、连续脚印和出口箭头引导视线。草地花园把树与饮水点放在侧边，留出开阔活动面。风格板的两处泊位和三个脚印只用于演示布局，实际数量和连接关系读取关卡数据。

## 可读性检查

用 Pillow 解码并校验原文件，将整张板以 Lanczos 缩至 **360 × 540 彩色与灰度**，再查看 **240 × 360 灰度**压力样本。以下为桌面逐图目检，灰度用于去除色相线索。

|检查对象|结果与定稿要求|
|---|---|
|兔子、猴子、企鹅|两档灰度仍能凭长耳、卷尾、圆身短翅与喙区分。兔子浅色外缘在浅底上变弱，正式透明图需放到实际候车地面上复核。|
|普通巴士、冷藏车|两档灰度仍能分辨连续车窗与独立方箱，雪花和车顶冷机仍可见。普通车侧门边框在 360 宽仍清楚。样板未给冷藏箱画出明确装载门，定基准时需补出装载门和门槛锚点。|
|转运站|360 宽可读出两个泊位、车道、脚印队列和出口箭头。240 宽仍可分辨泊位和箭头，脚印与任务牌细节变弱。定稿应把出口箭头与地图出口节点接通，并复核车门前的通行空间。|
|草地花园|360 宽能看出树、饮水点、入口和开阔活动面。240 宽灰度下，饮水点仍有浅边，活动点边界较弱。需要在真实画面为可互动点加明确轮廓或符号。|

本轮未在 9:16 关卡、Cocos 场景、微信开发者工具或手机上验证。正式资产需要检查缩放、色觉可辨性、UI 遮挡、触控、安全区、透明边缘、锚点、碰撞边界、动画及内存。桌面缩图结果只用于方向评审。

## 首批独立资产计划

表中 ID 为美术清单固定前缀，供评审及后续登记使用。斜线分隔的视图、状态和部件各自导出为独立文件，角色表情也是独立参考。角色及车辆的正式动作从获批基准派生。命名沿用类别、对象、动作或部件、视角、版本、尺寸，例如 `CHR_RABBIT_IDLE_3Q_V01_512.png`。尺寸为起始试制规格，按实际画面占用和内存测量确认。

|资产 ID 前缀 / 计划归档|须独立交付的内容及用途|导出、透明通道与锚点约定|
|---|---|---|
| `CHR_RABBIT` · `assets/characters/rabbit/` |正面／侧面／背面／三分之四基准，剪影，中性／开心／担心／困倦／安心表情；待机／排队／移动／上车／运输坐姿／下车／入园互动。|单体透明 PNG，起试 512 档；脚底接地中心。兔子表现动作候选为竖耳，规则效果待 P0-01 确认。|
| `CHR_MONKEY` · `assets/characters/monkey/` |同样四个基准视图、剪影、五种表情和七种核心状态；跳位为特性动作候选。|单体透明 PNG，起试 512 档；脚底接地中心，画布预留尾巴运动范围。|
| `CHR_PENGUIN` · `assets/characters/penguin/` |同样四个基准视图、剪影、五种表情和七种核心状态；跟随为特性动作候选。|单体透明 PNG，起试 512 档；脚底接地中心，保留喙和短翅轮廓。|
| `VEH_BUS_NORMAL` · `assets/vehicles/bus_normal/` |普通救援巴士；侧视／三分之四／游戏视角基准，进站／开门／装载／关门／出发／抵达／卸载，普通设施标识。|单体透明 PNG，车体起试 1024 档、图标 128 档；车体地面中心、前后轮轴和车门门槛分别登记。|
| `VEH_TRUCK_COLD` · `assets/vehicles/truck_cold/` |冷藏运输车；同样三个基准视图和七种车辆状态，独立雪花设施标识。|单体透明 PNG，车体起试 1024 档、图标 128 档；地面中心、前后轮轴和冷藏箱装载门门槛分别登记。|
| `ENV_TRANSFER_STATION` · `assets/environments/transfer_station/` |底地／路段／泊位标线／候车区脚印／站亭／围栏／闸门／出口箭头／任务牌／装饰，支持布局、导向和前后遮挡。|底地不透明，结构和标记透明 PNG；底地最长边起试 2048，部件 256–1024；路段与泊位用网格中心和连接点，设施用地面接触边。|
| `ENV_GRASS_GARDEN` · `assets/environments/grass_garden/` |草地底地／树／饮水点／围栏段／入口闸门／互动点标记／装饰，用于入园反馈和栖息地。|底地不透明，覆盖物透明 PNG；底地最长边起试 2048，部件 256–1024；设施以接地中心为锚，互动点标记对齐可交互位置。|
| `UI_` · `assets/ui/{component}/` |任务条／兔头像／猴头像／企鹅头像／车辆卡底板／容量空格／容量已占格／选中标记／拒载标记／装载成功标记／结算面板。容量图标由两车共用。|独立透明 PNG，图标起试 128 档，界面底板尺寸和九宫格切分按最终布局确认；图标中心对齐。|
| `VFX_` · `assets/vfx/{effect_id}/` |路径提示／装载确认／入园庆祝／星级反馈。|透明 PNG 或 Cocos 原生节点，起试 128–256 档；对齐路径节点、车门、互动点或结算星中心。|
| `SFX_` · `assets/audio/sfx/` |选中／上车／车门／出发／成功／拒载／三星。|每个提示保留独立 WAV 母版，运行格式和压缩待微信构建实测；无透明通道或图像锚点。|

正式角色和车辆基准仍待验收。本轮仅记录方向决议，暂不扩产。制作负责人为 WINDOW-05，正式源文件、实际规格、版本、来源及许可、验收结果随每项实际产出登记。动画在单个动物上下车样板完成后再确定制作形式及帧率。序列帧试制可先以 12 fps 查看动作节奏，评审结合可读性、包体和内存确定具体规格。动画只消费已确认的游戏事件，测试时以真实车门和接地锚点校准。

## 风格板来源与生成记录

`REF_P0_ART_01_STYLE_BOARD` · V01 · WINDOW-05 · 2026-11-19 · 方向评审用。使用内置 ImageGen 按项目美术圣经生成，未提供第三方参考图或现成游戏资产。项目预览保留生成原图，图像不透明，动画帧率与运行时锚点不适用。正式资产在单件登记时补录其实际来源和许可。

<details>
<summary>查看本次出图提示词原文</summary>

Use case: stylized-concept. Create one portrait (approx 9:16) original art-direction board for a mobile animal rescue transport puzzle named 萌兽归园队. Text-free visual review board, not a marketing poster or a sprite sheet. Use a warm ivory paper background, generous gutters and clear visual hierarchy. Top third: exactly three large separated full-body characters on an ivory backdrop, each legible by silhouette: a warm cream rabbit with two long upright ears and small paws; a chestnut monkey with round ears, a tan face and one fully visible long curling tail clear of its body; a plump charcoal and cream penguin with short flippers and a distinct orange beak. Middle: two separated vehicles with same headings and scale of presentation: forest-green and cream rescue bus with a visibly outlined passenger door and long row of windows; ice-blue refrigerated box truck with separate cab, bold simple snowflake badge and a chunky roof-mounted cooling unit with grille. Bottom approximately half: two clearly delineated environment vignette panels stacked, first slightly larger. TRANSFER STATION: high-angle three-quarter playable diorama with a low-detail slate-paved through-road, two visibly outlined bays beside it, a bounded animal queue with three open footprints, a low fence and gate, a pictogram sign and an unobstructed exit marked with one broad arrow. GRASS HABITAT: lush short meadow diorama with one shade tree, shallow blue drinking basin, low fence with an unobstructed gate, and a generous open animal activity patch. Make gameplay roads, bay lines and thresholds much easier to read than the decorations. Consistent slightly elevated 3/4 orthographic game view with fronts facing lower left, soft directional lighting from upper left, matte molded clay and painted metal with restrained highlights, crisp simplified edges, warm sophisticated palette, soft gold accents. Distinct scale and shape cues should still read at reduced mobile size and in grayscale. Premium original 2.5D casual game concept, fresh, welcoming and quietly adventurous. No logos, lettering, captions, watermarks, interface text, extra animals, extra vehicle types, toy packaging or dense patterns. Keep silhouettes unoccluded with breathing room.

</details>

# V4.2 可动画 3D 角色与救援巴士

本目录是《萌兽归园队》的原创几何生产源、检验脚本和美术工作文件。运行时资源只有 `assets/resources/world-v42/heroes.json`，构建器为 `assets/scripts/world/v42/ReferenceHeroes.ts`。GLB、Blender 工程及审图不加入微信运行包。

## 已完成

- 兔子：连续的面颊口鼻形体、奶油绒毛身体、独立长耳和粉色内耳、贴面黑眼白高光、张嘴笑、脚趾与尾巴。
- 猴子：连续头身、沿头部曲面贴合的桃色心形脸、内耳、眼眉和张嘴笑、软手脚、头顶发束、连续卷尾。
- 企鹅：完整梨形身体，白腹与双瓣面部连续贴合，橙色小开口喙、眼睛高光、独立翅膀与脚。
- 少年园长：草帽与编织帽檐、栗色头发、五官、衬衫领口/卷袖、背带与口袋缝线、腰带和靴子、背包与卷毯。
- 救援巴士：圆角奶油车顶、绿色车身、真实轮拱和中空车厢、前后和侧面玻璃、车门铰链、车内座椅/仪表/方向盘、雨刷与后视镜、恰好两轴四轮、低位绞盘/绕绳/挂钩、独立升级组件。
- 所有模型均可从前后左右观察，不使用面向相机的角色广告牌。
- 已修复初次审图发现的猴子面罩和企鹅白腹局部穿插。贴面曲面现在按主体解析曲面采样，不用跨度过大的平面扇形。

## 运行时接口

```ts
new ReferenceHeroes(host, getReferenceHeroData())
```

`host.group(parent, name)` 建立节点；`host.meshData(parent, name, data, family)` 建立并登记网格。所有资源释放由现有 Factory 管理。

`animal(parent, species, name)`、`ranger(parent)` 返回 `node/body/limbs/ears/animate`；`vehicle(parent)` 返回 `node/wheels/frontWheels/door/modules/animate`。不修改游戏规则、任务完成判定或存档。模型动画仅消费时间/移动/转向/开门状态。

车辆模块键保持 `rack`、`cooler`、`tools`、`winchGuard`、`tyres`、`careKit`、`ramp`。门绕真实铰链开启，轮胎绕各自车轴滚动，前轮单独转向。伙伴的耳、手脚、尾与园长的头帽/背包保持独立层级。

## 数据和材质约定

JSON 格式版本为 `2`，编码 `delta-planes-lz128`。位置为每个网格的有符号 16 位量化，法线为有符号 8 位，UV 为有符号 16 位，颜色 RGBA 为 8 位，索引为无符号 16 位；字节平面差分和 LZ 压缩均无损还原量化结果。解码器不依赖 `atob`、浏览器解压 API、Node Buffer、网络或动态代码执行。

模型库大小见 `output/manifest.json`；当前约 667 KiB。模型数据留在资源包，未作为 TypeScript 常量嵌入主包。

使用场景的 `fur/skin/cloth/enamel/glass/rubber/metal/light` 材质族。贴图格使用图集内部 90%，OpenGL V 向上，图集第 0 行位于 V 的上侧。UV `(-1,-1)` 表示纯顶点底色。使用图集的顶点为白色乘轻微遮蔽，避免底色相乘导致过暗。玻璃透明度存入顶点 alpha；材质主 alpha 应为 1，并使用透明 technique。

原 Factory 包装负责地面接触阴影。离线 Cycles 图用于形体、遮挡与比例审查；实际 Cocos 光照/图集/长屏环境由集成游戏另行验证，二者不互相代替。

## 可复现生产

需要 Blender 4.3 系列，构建命令在项目根目录执行：

```sh
blender -b -t 4 --python tools/art/world-v42/heroes/build_heroes.py -- --no-render
```

生成资源 JSON、量化编码清单、独立 GLB 和带关节层级的 `reference-heroes-production.blend`。生成器关闭 `.blend1` 自动备份，避免将可重复的备份文件打包。

快速查看单个真实模型：

```sh
blender -b -t 4 --python tools/art/world-v42/heroes/render_production.py -- --hero rabbit
```

更高采样的前、三分之四、后视图：

```sh
blender -b -t 4 --python tools/art/world-v42/heroes/render_production.py -- --quality --views
```

## 无图形环境的验证

需要支持 TypeScript transform 的 Node.js 24。以下命令不启动 Blender、Cocos、浏览器或图形窗口：

```sh
node --experimental-transform-types --test tools/art/world-v42/heroes/test_models.mjs
```

该命令执行五项有效检查：

1. 全部生产网格解码：顶点/法线/UV/颜色长度完整、法线接近单位长度、三角形索引有效、图集 UV 范围正确、整个资源库小于 1.2 MB。
2. 错误版本、无效关节父级、损坏的二进制数据必须拒绝，不能生成残缺模型。
3. 三种伙伴的独立肢体/耳节点以及移动、庆祝动画保留根节点位置和绑定位置。
4. 园长的帽子跟随头部，背包跟随躯干，左右腿交替动作。
5. 巴士恰好两轴四轮、独立前轮转向、真实车门铰链与独立升级节点，开关门正确控制坡道。

## 来源与边界

几何由本目录脚本原创生成，造型以用户批准的营地、伙伴及车库三张美术参考为方向。没有引入第三方模型或外部角色 IP。源码保留完整生产步骤以便继续调整比例、表情、细节和网格预算。

当前几何细节先用于完成视觉目标；大量角色同时显示时仍需结合世界距离裁剪、真机帧耗与内存结果决定显示数量。运行性能必须在整合版本评估，不能从离线渲染速度推断。


## 两个真实 3D 展示页面

`assets/scripts/world/v42/ReferenceShowcases.ts` 创建独立、按需加载的车库和伙伴近景。页面实例位于独立展示区域，不改变游戏里的车辆、角色、伙伴位置或存档；创建后默认不激活，由 View 统一切换和销毁。

- 车库：同一生产巴士、真实门铰链/坡道和当前等级升级件、园长、工具台、车库建筑、树木花草。镜头 FOV 40°，设计让车辆主要落在竖屏的 31%–56% 高度，给顶部导航和下方升级卡留出位置。
- 伙伴：实际木墩、三只独立动物、溪流与弯桥、树屋/兔屋/池塘；所选伙伴站在中间，其他两只在侧边。镜头 FOV 38°，长屏通过相机距离调整，不挤压模型。

页面验证命令：

```sh
node --experimental-transform-types --test tools/art/world-v42/heroes/test_showcases.mjs
```

三项检查覆盖：预览升级件与实际世界互相隔离；三种伙伴切换到中央木墩；长屏相机及全部构建缓冲有效。前两项把实际解码后的角色/车辆顶点投影到 390×844 画面，检查它们保留在指定展示范围。

## 同材质证据驱动的修正

后续真实运行网格与 `ReferenceSurface` 光照公式检查发现，原轮胎圆环面序朝内，双面 Cycles 造型图没有暴露该问题。现已修为朝外面序，并在模型测试中检查四只外轮胎的径向法线。车窗 alpha 已按同材质画面从过透值提高到主挡风 0.58、侧/后窗 0.56、车门 0.50，增加稳定蓝灰反射感；轮毂增加真实凸面盖。弯曲管线使用连续截面框架，修复卷尾和发束在切线跨轴处出现的翻转裂缝。

营地整合审图后进一步收紧了两处轮廓：车顶冷藏升级箱的主体厚度降至 0.32 米，包含独立保温盖的总高度为 0.38 米，最高点从 3.88 米降至 3.61 米；基础车顶的两个奶油色通风盖保留。园长的上臂改为从衬衫肩部连续收至卷袖的放样曲面，前臂在袖口内部完整衔接，避免封闭胶囊端点产生浮起的球节和缝隙。关节、动作及车辆升级模块键保持不变；巴士基础外框不变，园长外框宽度略缩小至 1.11 米。

实际 AABB 与旧版几何对照在 `output/bounds.json`。旧版测量基线独立保存在 `output/bounds-v41-baseline.json`，因此以后提交代码不会改变历史基线。可离线重新计算当前数据：

```sh
node --experimental-transform-types tools/art/world-v42/heroes/measure_bounds.mjs
```

模型库最终 SHA-256 以 `output/manifest.json` 为准。预览图片用于说明对应检查阶段；最终运行材质和页面合成仍以整合 Cocos 版本的实际验证为准。

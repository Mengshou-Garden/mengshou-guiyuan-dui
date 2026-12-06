# V4.2 真实三维场景生产与离线对照

本目录的工具直接执行生产 `WorldV4View`、`WorldV4Models`、`WorldV4Geometry`，导出真实顶点、法线、UV、顶点色、透明度、节点层级和镜头。输出是实际游戏资产的离线检验，不能称为 Cocos 截图、微信运行或手机性能验收。

## 实际资源

- 建筑、树木、植被、路径、溪流和任务物件：本工程原创三维几何。
- 兔子、猴子、企鹅、园长和巴士：`ReferenceHeroes.ts` 解码 `resources/world-v42/heroes.json`。生产 Blender、GLB、量化导出与模型回归位于 `tools/art/world-v42/heroes/`。
- 表面与 UI 纹理：本轮 GPT 内置绘图生产的独立素材，按 `tools/world/reference-art.mjs` 精确登记；没有把批准效果图作为可走动世界的背景或角色立板。
- 环境遮蔽：十套实际原型经 BVH 半球射线烘焙，结果写入 `environment-ao.json`。每项验证顶点数和 FNV1a32 几何签名，整文件另有 SHA256。签名不符会明确报错。
- 草地使用独立 `grass-ground.jpg`；木材、屋瓦、石、水与动物表面使用原 4×4 atlas。道路与水使用每片元世界坐标 UV，避免三角扇和图集跨格拉伸。

## 运行材质和阴影

`ReferenceSurface.ts` 复制真正导入的 Cocos 3.8.8 `builtin-unlit` Effect 绑定，在原绑定上加入世界法线的固定日光、半球环境光、材质粗糙度高光和距离雾。官方 GLSL1 与网页 GLSL3 合同分别由真实载体检查。树叶材质请求官方实例合批；硬件不支持时沿用引擎回退，未假设所有设备均支持。

顶点和 JPEG 颜色遵循该引擎的 `SRGBToLinear(c)=c*c`、`LinearToSRGB(c)=sqrt(c)`。环境 AO 以平方根作用于显示顶点色，使 GPU 转线性后恰好得到烘焙可见度。玻璃使用真实透明 pass 与模型自身 alpha，不重复乘透明度。

地面接触影与近景树冠淡投影是实际透明网格。近树影沿固定太阳反方向偏移，全部顶点投到实际地表；人物、动物和车轮使用同一地表高度并让接触面顺地形倾斜。道路核心为不透明几何，边缘才单独羽化透明，因此接触影不会被整条透明道路的排序覆盖。没有运行时全场景实时阴影贴图，也没有将 Blender 专属灯光或 AO 放进证据图。

## 地图、镜头与界面

- 连通地图活动范围约 144×195 单位，20×20 单位地块按距离加载、释放近景细节；远树复用共享低细节网格。
- 建筑位置、树位、倒木和桥梁由 `WorldV4Navigation` 与 `WorldV4Content` 同源。营地车库比例读取公共 `V4_CAMP_GARAGE_SCALE=.83`，碰撞占地已同步；车库专用展示页保留原尺寸。
- 首营地镜头为垂直 FOV46°、俯角25°、距离30，视点约 `(0,.85,31.4)`；正常跟随平滑过渡到距离34.4、俯角35°。可以旋转到侧后方并缩放。
- 设置、车库和伙伴使用按需构建的真实独立三维空间。页面切换只换镜头和场景显示，不改主世界人物、车辆、任务或存档位置。
- 住区猴子和企鹅沿实际梯台、岸石回到合法导航点后跟随；停止同行后按导航回家。居家造型不修改任务奖励或核心空间验证。
- 长屏审图必须同时包含真实 HUD。同一屏幕尺寸先给运行夹具注入 `cc.view.getVisibleSize` 再生成舞台镜头，不能只在 Blender 中改变宽高比后裁切。

## 重生实际网格审图

在工程根目录运行：

```bash
WORLD_RENDER_WIDTH=390 WORLD_RENDER_HEIGHT=844 node tools/art/world-v4/export-meshes.mjs ../world-v42-evidence/visual-final/390x844 pages
blender -b -t 6 -P tools/art/world-v4/render_actual_meshes.py -- ../world-v42-evidence/visual-final/390x844/actual-v42-meshes.json ../world-v42-evidence/visual-final/390x844
blender -b -t 6 -P tools/art/world-v4/render_actual_meshes.py -- ../world-v42-evidence/visual-final/390x844/actual-v42-meshes-garage.json ../world-v42-evidence/visual-final/390x844
blender -b -t 6 -P tools/art/world-v4/render_actual_meshes.py -- ../world-v42-evidence/visual-final/390x844/actual-v42-meshes-pets.json ../world-v42-evidence/visual-final/390x844
blender -b -t 6 -P tools/art/world-v4/render_actual_meshes.py -- ../world-v42-evidence/visual-final/390x844/actual-v42-meshes-settings.json ../world-v42-evidence/visual-final/390x844
```

`pages` 输出四个实际页面。`camp` 只输出营地。省略模式会额外输出真实 Core 初始状态、L4 升级状态、离线资产检模台和三个任务区域。

每个 JSON 记录完整 `inspectionProgress`、`inspectionSpatial`、`presentation`、`viewport` 和生产文件 `sourceIdentity`。每张 PNG 的同名 `.receipt.json` 记录输入 JSON 与 PNG 哈希、尺寸、相机和渲染脚本身份。较小的 `.state.json` 不包含网格缓冲，适合随审图归档。

主对标图使用“基础 L1 巴士 + 已解锁居民”的明确受控美术状态；它不是玩家刚注册的真实存档。车库页为 L4/winch，伙伴页为 L4/monkey。单独的 `new-player` 图才来自 `createV4State()`。不得拿检模台或解锁态冒充首次游玩。

离线渲染器使用真实 shader 的同一日光、雾、atlas、grass、顶点 AO 和平方/开方色彩公式，输出 Blender Raw。对于恰好共面的反向三角对，按当前镜头逐对象剔除背面，避免 Cycles 先穿过背面透明后漏掉共面的正面；这对应 Cocos 光栅化的背面剔除，不修改运行几何。普通单面三角也保留背面剔除，不能用双面材质掩盖错误面序。

## 几何改动与 AO

```bash
node tools/art/world-v42/export-environment-ao.mjs
blender -b -t 4 -P tools/art/world-v42/bake-environment-ao.py -- ../world-v42-evidence/environment-ao-source.json assets/resources/world-v42/environment-ao.json tools/art/world-v42/environment-ao-manifest.json
```

只在该源几何导出过程中允许明确的 `RESCUE_BAKE_SOURCE=1` 无 AO 边界。生产加载要求全部十套原型完整。变更原型位置、法线、索引或顶点顺序后必须重烘、更新登记、重新构建和审图；不能关闭校验。

## 测量与验收边界

`meshStats.buffers` 按唯一 GPU 网格统计，重复英雄与树木只分配一次共享 buffer，最后一个引用释放才销毁。实例三角形数另列，不能将二者混用。当前约24MB几何 buffer 的估算仅包含 positions/normals/UV/RGBA 与16位索引，不含 JS 数组、Cocos 内部副本、纹理、引擎和 UI。最终数值以冻结后的 `mesh-inventory.json` 为准。

导出器的相机 AABB 视锥估计会保守计入整个相交 mesh，且未实测实例合批，故不能称为真实 draw call 或帧率。真实 GPU 编译可能由引擎延迟触发；API、绑定字符串、生命周期测试通过也不能代替 GPU 成功。

本轮概念图是对照目标，不等于已经逐像素 1:1 通过。真实 Cocos/微信 GPU、手机性能、纹理缩小过滤、透明排序和最终交互仍需相应运行环境验证。离线图和组合 HUD 审图均保留这些边界。

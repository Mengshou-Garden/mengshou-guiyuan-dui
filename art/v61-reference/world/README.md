# V6.1 生活页面独立插画源

这些图片以批准的 UI 效果图为参考，使用内置 imagegen 生成。它们只承担插画或道具层，不包含文字、按钮、数量、进度或点击区域；所有交互和存档事实由原生 Cocos 节点显示。

| 源文件 | 参考效果图 | 场景/切片 | 运行资源键 |
| --- | --- | --- | --- |
| pharmacy-scenery.png | 10 药房采购 | 唐掌柜、米粒、猴子、企鹅与药房柜台；4:3 辅助场景。本轮药房完整页面改用 approved/reference-pharmacy.png 原图切片 | pharmacy-scenery |
| clinic-scenery.png | 07 NPC 剧情对话 | 林医生、园长、米粒与诊疗床；3:4 场景 | clinic-scenery |
| bell-choice-vignettes.png | 34 剧情选择与场景后果 | 2 列 1 行透明图集；左门廊挂铃，右纪念柜 | bell-choice-vignettes |
| visitor-scenery.png | 15 游客导览经营 | 小岚带领来访家庭；3:2 场景 | visitor-scenery |
| care-scenery.png | 09 动物照护记录 | 仅林医生与米粒，抚头复查；4:3 场景 | care-scenery |
| bell-story-scenery.png | 34 剧情选择与场景后果 | 周伯手持铃铛、园长、空挂钩与纪念柜；4:3 场景 | bell-story-scenery |
| park-map-scenery.png | 25 园区导航地图 | 按真实七区拓扑构图的透视岛屿，无文字、定位点或角色；3:4 场景 | park-map-scenery |

原始输出不做 UI 覆盖或修图。运行资源由统一资产管线按预算缩小/编码，注册尺寸以 `UIV61Assets.ts` 与 `art/v61-ui-sources/asset-manifest.json` 为准。应用时按源图比例裁剪，不拉伸场景；铃铛选择图集按 2×1 等格读取。

这些源图和参考效果图不能替代实际 Cocos 渲染或真机验收。

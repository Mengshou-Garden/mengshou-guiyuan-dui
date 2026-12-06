# 批准效果图原图与运行切片

这四张 PNG 是用户本轮指定的原图，复制后不修改原始像素。运行时按同名 JPEG atlas 的原始尺寸读取 SpriteFrame.rect，按钮、滚动、实时数据及确认仍是独立原生组件。

| 原图 | 用户附件 | 尺寸 | 实现 |
| --- | --- | --- | --- |
| reference-pharmacy.png | 已生成图像 1(1).png | 852 × 1846 | LifeReferencePanels 的药房 |
| reference-harvest.png | 已生成图像 15.png | 852 × 1846 | LifeReferencePanels / LifeHarvestPins |
| reference-chapters.png | 已生成图像 16.png | 898 × 1752 | CampaignPages 章节目录 |
| reference-collection.png | 已生成图像 33.png | 852 × 1846 | CampaignPages 挑战收藏 |

JPEG 仅为原尺寸 Q94、4:4:4 的运行编码，非重绘；原始 PNG 与其 SHA-256 在资产清单登记。源坐标与画面比例保持，JPEG 编码不应声称逐字节/逐像素无损。

收菜 UI 的边界取自原图，生产多边形在 LifeReferenceMasks.ts；不将原图的 3D 场景铺成游戏世界。原图中示例金币、星数、关号、发现数、分配数量只能在实际状态与示例相符时直接显示，否则必须替换为真实值。

所有 38 张参考图已找齐。本轮四页之外的审计坐标保存在仓库 evidence/v6.1-r3/ui_slice_audit.json，不能把“已找齐/已测量”当成“全部已改完”。

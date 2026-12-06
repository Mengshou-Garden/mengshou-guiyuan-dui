# 萌兽归园队

兔子排在企鹅前面，站里只剩一辆冷藏车。你会让兔子先上车吗？

《萌兽归园队》是一款竖屏动物园经营与运输解谜游戏。在车站给动物安排座位、设施和出发顺序，在 3D 园区里救援伙伴、照护动物、建造住处，跟着园长的日记推进故事。本仓库收录 R12 微信版的可编辑工程、500 关数据与回放、3D 园区和剧情、随游戏运行的美术与声音，以及微信分包扩展。

![萌兽归园队](build-templates/wechatgame/brand-title.png)

## 在电脑上玩

1. 用 Cocos Creator **3.8.8** 打开仓库根目录（含 `package.json`）。
2. 等待资源导入，在资源管理器中打开 `assets/scenes/Rescue.scene`。
3. 点击编辑器上方的预览按钮，选择浏览器预览。首页可进入园区或运输挑战。

## 从一关开始读

- 想改规则，可以从 `assets/scripts/gameplay/core/rules.ts` 看车辆怎样装载、哪些道路受阻，再对照 `tests/core/rules.test.mjs`。
- 想看第 3 关怎样给企鹅留下冷藏车，可以读 `levels/P0-06.md`。完整关卡与解法在 `levels/campaign-500.json` 和 `levels/solutions-500.json`。
- 想改园区生活，可以从 `assets/scripts/world/life/` 打开任务、照护和地图逻辑。美术源文件和工具在 `art/` 和 `tools/art/`。

## 微信小游戏构建

在 Creator 扩展管理器启用「萌兽微信自动分包」。在构建发布面板选择「微信小游戏」，使用仓库内的 `wechat.example.json` 作为构建配置参考。示例使用游客 AppID。用自己的小游戏调试或上传时，把示例复制为 `wechat.local.json`，再填写自己的 AppID。保持竖屏，关闭 MD5 Cache，启动场景选择 Rescue。

构建完成后，把 `build/wechatgame` 作为小游戏导入微信开发者工具。正式广告位默认为空，激励视频和插屏支持本地构建注入；自定义广告默认关闭。需要验证广告时，请配置自己的广告位并在微信客户端测试。

## 验证关卡和分包

使用 Node.js 22.17.1 和 npm，在工程根目录执行：

```sh
npm ci
npm test
npm run check:levels
```

测试包括 500 关回放、提示、存档兼容和园区逻辑。`check:levels` 单独验证早期 120 关数据。构建微信包后可运行 `node tools/wechat/check-subpackages.mjs build/wechatgame` 检查实际导出文件。

## 许可与署名

项目自有代码与关卡数据使用 [MIT 许可证](LICENSE)。随附的自有美术和音频可随本项目及其修改版复制、修改、运行和再分发；游戏名称与标识用于标明作品来源。第三方组件和音效遵循各自许可，详见[声音来源](docs/AUDIO_CREDITS.md)、[构建工具许可](docs/V5_3_6_BUILD_TOOL_LICENSES.md)及 [WebP 解码器目录](tools/wechat/mobile-texture-runtime)。编辑器和引擎由 Cocos 提供。

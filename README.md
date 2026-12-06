# 萌兽归园队

**[微信扫码试玩](#wechat-play)** · [看第 3 关示例](#看一关--企鹅的冷藏车) · [在电脑上运行源码](#在电脑上玩)

<img src="build-templates/wechatgame/brand-title.png" alt="萌兽归园队" width="360">

欢迎来当园长。在车站，你要把排队的动物一只只接回园；回到园区，还得想想它们各自喜欢住在哪儿。小兔米粒在雨棚下等你，猴子栗子喜欢能爬上去的树屋，企鹅豆包要找一处合适的水岸。

<p><img src="assets/resources/world-v42/ui/portrait-rabbit.png" alt="小兔米粒" width="86"> <img src="assets/resources/world-v42/ui/portrait-monkey.png" alt="猴子栗子" width="86"> <img src="assets/resources/world-v42/ui/portrait-penguin.png" alt="企鹅豆包" width="86"></p>

## 看一关 · 企鹅的冷藏车

这是游戏里的第 3 关。在这一页就能猜第一步，点开选项看结果。

**队首是兔子，接着是企鹅，最后是猴子。** 兔子坐哪辆车都行，企鹅必须坐冷藏车，猴子一只就要占两个座位。站里只有一个停靠位。你先叫哪辆车？

<details>
<summary>A · 叫一座普通车</summary>

兔子上车，刚好坐满，车开走了。现在叫 B 接企鹅，再叫 C 接猴子，三只动物都能入园。

</details>

<details>
<summary>B · 叫一座冷藏车</summary>

兔子排在最前面，先上了冷藏车。车一满就开走了。轮到企鹅时，两辆普通车都有空座，可哪辆都没有冷藏设施。

</details>

<details>
<summary>C · 叫两座普通车</summary>

兔子上车后还空着一座，车留在唯一的停靠位。下一只企鹅需要冷藏设施，上不了这辆车，冷藏车也进不来。

</details>

<a name="wechat-play"></a>

### 微信扫码试玩

用微信「扫一扫」扫描下方的小游戏码，就能打开《萌兽归园队》，亲自给小动物安排第一辆车。

![萌兽归园队微信小游戏码](docs/wechat-minigame-code.jpg)

正在手机上看？可以先[打开并保存小游戏码原图](docs/wechat-minigame-code.jpg?raw=true)，再从微信「扫一扫」的相册中选取。

**还有别的出车难题吗？** 这里可以[看前五关的车站布局](levels/P0-06-layout.png)，也可以[在电脑上打开游戏](#在电脑上玩)。完整工程里有 500 个运输关卡和一座可以走进去的 3D 园区。

## 关注归园队

想下次回来找米粒、栗子和豆包，可以给仓库点 **Star** 收藏。想收到新版本通知，在仓库右上角选 **Watch → Custom → Releases**。

如果由你来出下一关，你会让哪只动物先上车？欢迎[留下你的关卡点子](https://github.com/Mengshou-Garden/mengshou-guiyuan-dui/issues/new)。写下动物的排队顺序和可用车辆，其他园长也能试着解。

## 在电脑上玩

1. 用 Cocos Creator **3.8.8** 打开仓库根目录（含 `package.json`）。
2. 等待资源导入，在资源管理器中打开 `assets/scenes/Rescue.scene`。
3. 点击编辑器上方的预览按钮，选择浏览器预览。首页可进入园区或运输挑战。

## 从一关开始读

- 想改规则，可以从[车辆装载和道路规则](assets/scripts/gameplay/core/rules.ts)读起，再对照[规则测试](tests/core/rules.test.mjs)。
- 想看第 3 关怎样给企鹅留下冷藏车，可以读[前五关设计说明](levels/P0-06.md)。工程里提供了 [500 关的完整数据](levels/campaign-500.json)和[逐关解法](levels/solutions-500.json)。
- 想改园区生活，可以从[园区任务、照护和地图逻辑](assets/scripts/world/life/)读起。还有[美术源文件](art/)和[美术制作工具](tools/art/)可供参考。

## 微信小游戏构建

在 Creator 扩展管理器启用[萌兽微信自动分包](extensions/mengshou-wechat-export/README.md)。在构建发布面板选择「微信小游戏」，使用仓库内的[微信构建配置示例](wechat.example.json)。示例使用游客 AppID。用自己的小游戏调试或上传时，把示例复制为 `wechat.local.json`，再填写自己的 AppID。保持竖屏，关闭 MD5 Cache，启动场景选择 Rescue。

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

项目自有代码与关卡数据使用 [MIT 许可证](LICENSE)。随附的自有美术和音频可随本项目及其修改版复制、修改、运行和再分发；游戏名称与标识用于标明作品来源。第三方组件和音效遵循各自许可，详见[声音来源](docs/AUDIO_CREDITS.md)、[构建工具许可](docs/V5_3_6_BUILD_TOOL_LICENSES.md)及 [WebP 解码器目录](tools/wechat/mobile-texture-runtime)。编辑器和引擎由 Cocos 提供，仓库保留了 [Cocos 引擎的版权声明](docs/COCOS_ENGINE_LICENSE.md)。

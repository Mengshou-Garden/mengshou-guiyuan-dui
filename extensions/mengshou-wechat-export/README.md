# 萌兽微信自动分包

该扩展随项目源码交付，在 Cocos Creator 3.8.8 的微信小游戏构建完成后，调用项目内的 `tools/wechat/prepare-export.cjs`。它使用 Creator 自带的 Node 环境，文件已经是可执行的 CommonJS JavaScript，无需安装 Python、Node、npm 包或编译 TypeScript。

## 首次启用

1. 用 Cocos Creator 3.8.8 打开完整工程。
2. 打开 **扩展 → 扩展管理器 → 项目**，点击刷新，启用 **萌兽微信自动分包**。
3. 回到微信小游戏构建任务，重新构建。以后启用状态下的微信构建都会运行此扩展。

更新工程后，如果扩展已在运行，请在扩展管理器中重新加载，并刷新构建面板。仅复制 `assets` 文件夹不会安装此扩展；需要保留完整工程中的 `extensions` 和 `tools` 文件夹。

## 工作范围与失败行为

- 入口仅注册 `wechatgame` 平台；其他平台构建不会调用后处理。
- 通过 `onAfterBuild(options, result)` 使用本次构建的 `result.dest`，不寻找旧输出、不使用工作目录猜路径。
- 等待 `prepareExport({ buildDir, projectDir })` 完成，返回它的报告。分包规则、预算和项目身份校验统一由该模块维护。
- `throwError = true`。后处理的包体或身份错误原样向 Creator 传播，使本次构建失败；出现错误时不会打印成功信息。
- 如果 Creator 没有提供有效的绝对输出路径，或后处理没有返回报告，扩展会报错，不会假装已经处理成功。

## 钩子时机与模板

Cocos 3.8 官方文档将 `onAfterBuild` 定义为构建完成后调用，并明确说明异步钩子会被 `await`。本扩展不改 `options` 副本，也不增加未被文档定义的优先级字段。项目的品牌启动画面继续由 `build-templates/wechatgame` 提供；分包处理不依赖用模板硬编码 `game.json` 或整份 `src/settings.json`。

不要另外加入覆盖分包清单的构建模板，或在本扩展之后用其他插件覆盖分包目录/配置。若后续增加这种扩展，必须重新核验最终输出。

## 验证边界

`tests/tools/wechat-build-hook.test.mjs` 检查真实入口文件的接口：平台隔离、当前输出路径、Windows 中文路径、等待异步后处理、错误传播、报告返回和失败时不输出成功信息。该测试通过 Node 运行钩子合约，**不代表已经在真实 Creator 窗口触发构建、微信开发者工具预览上传或手机运行**。实际导出物还需由完整后处理和运行验收报告确认。

## 官方接口依据

- [Cocos Creator 3.8：自定义构建流程](https://docs.cocos.com/creator/3.8/manual/zh/editor/publish/custom-build-plugin.html)：项目扩展目录、`contributions.builder`、平台 `configs`、`hooks`、`onAfterBuild`、`throwError` 和异步等待规则。
- [Cocos Creator 3.8：扩展定义](https://docs.cocos.com/creator/3.8/manual/en/editor/extension/define.html)：`package_version`、扩展名称与目录对应、版本约束及入口字段。
- [Cocos 官方类型包 @cocos/creator-types](https://www.npmjs.com/package/@cocos/creator-types)：已核对其 **3.8.8** 版本 `editor/packages/builder/@types/public/build-result.d.ts` 的 `IBuildResult.dest: string`，以及 `public/build-plugin.d.ts` 的 `BuildPlugin.Configs`、`hooks`、`BuildHook.throwError` 与 `onAfterBuild`。

这些接口也可在 Creator 的 **开发者 → 导出 .d.ts** 中查看。扩展运行时仍检查 `result.dest`，类型或版本不匹配时停止处理。

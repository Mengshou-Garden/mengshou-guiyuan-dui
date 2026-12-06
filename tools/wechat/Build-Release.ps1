# 用固定工程配置构建游客导入包，验收后更新交付 ZIP。
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$project = (Get-Item (Join-Path $PSScriptRoot '../..')).FullName
$editor = Join-Path $env:ProgramData 'cocos/editors/Creator/3.8.8/CocosCreator.exe'
Push-Location $project
try {
    $build = Join-Path $project 'build'
    $null = New-Item -ItemType Directory -Force -Path $build
    $version = [guid]::NewGuid().ToString('N')
    $rawName = 'wechatgame-raw-' + $version
    $config = Get-Content -Raw -Encoding utf8 (Join-Path $project 'build-notes/wechatgame.json') | ConvertFrom-Json
    $config.outputName = $rawName
    $configPath = Join-Path $build ($rawName + '.json')
    [IO.File]::WriteAllText($configPath, ($config | ConvertTo-Json -Depth 12), [Text.UTF8Encoding]::new($false))
    $argsLine = '--project "' + $project + '" --build "configPath=' + $configPath + '"'
    $process = Start-Process $editor -ArgumentList $argsLine -PassThru -Wait -WindowStyle Hidden -RedirectStandardOutput "$build/$rawName.log" -RedirectStandardError "$build/$rawName.err"
    if ($process.ExitCode -notin @(0,36)) { throw "Creator 构建失败，退出码 $($process.ExitCode)" }
    $packed = Join-Path $build ('wechatgame-' + $version)
    node tests/integration/wechat-package.mjs --source (Join-Path $build $rawName) --out $packed
    if ($LASTEXITCODE) { throw '引擎资源分包失败' }
    node tools/wechat/prepare-export.cjs --build $packed --project $project --report (Join-Path $build ($rawName + '-package-report.json'))
    if ($LASTEXITCODE) { throw '八分包及无损压缩预算检查失败；原输出保留' }
    python -X utf8 tools/wechat/pack_release.py $packed 'build/delivery/萌兽归园队_微信小游戏导入包.zip' --audit 'build/wechat-release-audit.json' --local-limit-mib 30
    if ($LASTEXITCODE) { throw '构建包归档失败' }
    Get-Content (Join-Path $build 'wechat-release-audit.json') -Encoding UTF8 -Raw
} finally { Pop-Location }

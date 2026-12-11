# 用 CDP 实时运行 tests/user-journey.test.html，并导出报告 JSON。
# 说明：旧实现使用 Edge --dump-dom + 180s 虚拟时间预算，旅程超过 180s 后
# 会在页面仍 RUNNING 时导出半成品 DOM，导致 CI 误判。改为复用通用 CDP 运行器。
$ErrorActionPreference='Stop'
$root=Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $root
node tests/run-test-cdp.mjs --file user-journey.test.html --name user-journey --timeout 1800000 --report .devin/user-journey-report.json
exit $LASTEXITCODE

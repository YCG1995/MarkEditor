# 用 Edge headless 运行 tests/session-restore.test.html（加载主应用并刷新 iframe），验证 v2.0 会话恢复。
# 用法：powershell -NoProfile -ExecutionPolicy Bypass -File tests/run-session-restore.ps1
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[System.Text.Encoding]::UTF8
$root=Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$edge=@("C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe","C:\Program Files\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if(-not $edge){ Write-Error "未找到 msedge.exe"; exit 2 }
$tmp=Join-Path $root ".devin"
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
$profile=Join-Path $tmp "edge-session-profile"
Remove-Item -Recurse -Force $profile -ErrorAction SilentlyContinue
$out=Join-Path $tmp "session-dump.html"; $err=Join-Path $tmp "session-edge.err"
$url="file:///"+(($root -replace '\\','/') | ForEach-Object { [uri]::EscapeUriString($_) })+"/tests/session-restore.test.html"
$args=@("--headless=new","--disable-gpu","--no-first-run","--no-default-browser-check","--allow-file-access-from-files",
  "--user-data-dir=$profile","--virtual-time-budget=30000","--dump-dom",$url)
$p=Start-Process -FilePath $edge -ArgumentList $args -RedirectStandardOutput $out -RedirectStandardError $err -PassThru -Wait -NoNewWindow
$html=Get-Content -Raw -Encoding UTF8 $out
$m=[regex]::Match($html,'<div id="result">(.*?)</div>',[System.Text.RegularExpressions.RegexOptions]::Singleline)
$result= if($m.Success){ [System.Net.WebUtility]::HtmlDecode($m.Groups[1].Value) } else { 'NO RESULT' }
Write-Output ($result -replace "`r",'')
if($result -like '*PASS*'){ exit 0 } else { exit 1 }

# 通用 Edge headless HTML 测试运行器。
# 用法：powershell -NoProfile -ExecutionPolicy Bypass -File tests/run-test-html.ps1 -TestFile io-failure.test.html -Name io-failure -TimeoutMs 30000
param(
  [Parameter(Mandatory=$true)][string]$TestFile,
  [string]$Name='test',
  [int]$TimeoutMs=30000
)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[System.Text.Encoding]::UTF8
$root=Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$edge=@("C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe","C:\Program Files\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if(-not $edge){ Write-Error "未找到 msedge.exe"; exit 2 }
$tmp=Join-Path $root ".devin"
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
$profile=Join-Path $tmp "edge-$Name-profile"
Remove-Item -Recurse -Force $profile -ErrorAction SilentlyContinue
$out=Join-Path $tmp "$Name-dump.html"; $err=Join-Path $tmp "$Name-edge.err"
$url="file:///"+(($root -replace '\\','/') | ForEach-Object { [uri]::EscapeUriString($_) })+"/tests/$TestFile"
$args=@("--headless=new","--disable-gpu","--no-first-run","--no-default-browser-check","--allow-file-access-from-files",
  "--user-data-dir=$profile","--virtual-time-budget=$TimeoutMs","--dump-dom",$url)
$p=Start-Process -FilePath $edge -ArgumentList $args -RedirectStandardOutput $out -RedirectStandardError $err -PassThru -Wait -NoNewWindow
$html=Get-Content -Raw -Encoding UTF8 $out
$m=[regex]::Match($html,'<div id="result">(.*?)</div>',[System.Text.RegularExpressions.RegexOptions]::Singleline)
$result= if($m.Success){ [System.Net.WebUtility]::HtmlDecode($m.Groups[1].Value) } else { 'NO RESULT' }
Write-Output ($result -replace "`r",'')
if($result -like 'PASS*'){ exit 0 } else { exit 1 }

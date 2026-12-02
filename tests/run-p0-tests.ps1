# 用 Edge headless 运行 Phase 1 P0 回归。
# 用法：powershell -NoProfile -File tests/run-p0-tests.ps1
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[System.Text.Encoding]::UTF8
$root=Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$edge=@("C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe","C:\Program Files\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if(-not $edge){ Write-Error "未找到 msedge.exe"; exit 2 }
$tmp=Join-Path $root ".devin"
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
$out=Join-Path $tmp "p0-dump.html"; $err=Join-Path $tmp "p0-edge.err"
$url="file:///"+(($root -replace '\\','/') | ForEach-Object { [uri]::EscapeUriString($_) })+"/tests/p0.test.html"
$args=@("--headless=new","--disable-gpu","--no-first-run","--no-default-browser-check","--allow-file-access-from-files",
  "--user-data-dir=$(Join-Path $tmp 'edge-p0-profile')","--virtual-time-budget=20000","--dump-dom",$url)
$p=Start-Process -FilePath $edge -ArgumentList $args -RedirectStandardOutput $out -RedirectStandardError $err -PassThru -Wait -NoNewWindow
$html=Get-Content -Raw -Encoding UTF8 $out
$m=[regex]::Match($html,'<div id="result">(.*?)</div>',[System.Text.RegularExpressions.RegexOptions]::Singleline)
$result= if($m.Success){ [System.Net.WebUtility]::HtmlDecode($m.Groups[1].Value) } else { 'NO RESULT' }
Write-Output ($result -replace "`r",'')
$lm=[regex]::Match($html,'<ul id="log">(.*?)</ul>',[System.Text.RegularExpressions.RegexOptions]::Singleline)
if($lm.Success){
  foreach($li in [regex]::Matches($lm.Groups[1].Value,'<li class="fail">(.*?)</li>',[System.Text.RegularExpressions.RegexOptions]::Singleline)){
    Write-Output ("  " + [System.Net.WebUtility]::HtmlDecode($li.Groups[1].Value))
  }
}
if($result -like 'PASS*'){ exit 0 } else { exit 1 }

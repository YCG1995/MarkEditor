# 用 Edge headless 运行 tests/blank-lines.test.html，验证空行精确往返与边界行为。
# 用法：powershell -NoProfile -File tests/run-blank-lines.ps1
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[System.Text.Encoding]::UTF8
$root=Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$edge=@("C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe","C:\Program Files\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if(-not $edge){ Write-Error "未找到 msedge.exe"; exit 2 }
$tmp=Join-Path $root ".devin"
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
$out=Join-Path $tmp "blank-dump.html"; $err=Join-Path $tmp "blank-edge.err"
$url="file:///"+(($root -replace '\\','/') | ForEach-Object { [uri]::EscapeUriString($_) })+"/tests/blank-lines.test.html"
$args=@("--headless=new","--disable-gpu","--no-first-run","--no-default-browser-check","--allow-file-access-from-files",
  "--user-data-dir=$(Join-Path $tmp 'edge-blank-profile')","--virtual-time-budget=20000","--dump-dom",$url)
$p=Start-Process -FilePath $edge -ArgumentList $args -RedirectStandardOutput $out -RedirectStandardError $err -PassThru -Wait -NoNewWindow
$html=Get-Content -Raw -Encoding UTF8 $out
$m=[regex]::Match($html,'<div id="result">(.*?)</div>',[System.Text.RegularExpressions.RegexOptions]::Singleline)
$result= if($m.Success){ [System.Net.WebUtility]::HtmlDecode($m.Groups[1].Value) } else { 'NO RESULT' }
Write-Output ($result -replace "`r",'')
foreach($li in [regex]::Matches($html,'<li class="fail">(.*?)</li>',[System.Text.RegularExpressions.RegexOptions]::Singleline)){
  Write-Output ("  " + [System.Net.WebUtility]::HtmlDecode($li.Groups[1].Value))
}
if($result -like 'PASS*'){ exit 0 } else { exit 1 }

# 用 Edge headless 运行 tests/compact-projection.test.html，验证大文档紧凑投影的结构、源码往返与编辑边界。
# 用法：powershell -NoProfile -File tests/run-compact.ps1
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[System.Text.Encoding]::UTF8
$root=Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$edge=@("C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe","C:\Program Files\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if(-not $edge){ Write-Error "未找到 msedge.exe"; exit 2 }
$tmp=Join-Path $root ".devin"
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
$out=Join-Path $tmp "compact-dump.html"; $err=Join-Path $tmp "compact-edge.err"
$url="file:///"+(($root -replace '\\','/') | ForEach-Object { [uri]::EscapeUriString($_) })+"/tests/compact-projection.test.html"
$args=@("--headless=new","--disable-gpu","--no-first-run","--no-default-browser-check","--allow-file-access-from-files",
  "--user-data-dir=$(Join-Path $tmp 'edge-compact-profile')","--virtual-time-budget=120000","--dump-dom",$url)
$p=Start-Process -FilePath $edge -ArgumentList $args -RedirectStandardOutput $out -RedirectStandardError $err -PassThru -Wait -NoNewWindow
$html=Get-Content -Raw -Encoding UTF8 $out
$m=[regex]::Match($html,'<div id="result">(.*?)</div>',[System.Text.RegularExpressions.RegexOptions]::Singleline)
$result= if($m.Success){ [System.Net.WebUtility]::HtmlDecode($m.Groups[1].Value) } else { 'NO RESULT' }
Write-Output ($result -replace "`r",'')
foreach($li in [regex]::Matches($html,'<li class="fail">(.*?)</li>',[System.Text.RegularExpressions.RegexOptions]::Singleline)){
  $s=[System.Net.WebUtility]::HtmlDecode($li.Groups[1].Value)
  if($s.Length -gt 600){ $s=$s.Substring(0,600)+' ...' }
  Write-Output ("  " + $s)
}
if($result -like 'PASS*'){ exit 0 } else { exit 1 }

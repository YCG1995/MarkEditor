# 用 Edge headless 运行 tests/mode-edit-matrix.test.html 并导出矩阵 JSON。
# 用法：powershell -NoProfile -File tests/run-mode-matrix.ps1
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[System.Text.Encoding]::UTF8
$root=Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$edge=@("C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe","C:\Program Files\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if(-not $edge){ Write-Error "未找到 msedge.exe"; exit 2 }
$tmp=Join-Path $root ".devin"
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
$out=Join-Path $tmp "mode-matrix-dump.html"; $err=Join-Path $tmp "mode-matrix-edge.err"
$jsonFile=Join-Path $tmp "mode-matrix-report.json"
$url="file:///"+(($root -replace '\\','/') | ForEach-Object { [uri]::EscapeUriString($_) })+"/tests/mode-edit-matrix.test.html"
$profile=Join-Path $tmp ('edge-profile-mode-matrix-'+[guid]::NewGuid().ToString('N').Substring(0,8))
$argLine='--headless=new --disable-gpu --disable-extensions --disable-sync --no-first-run --no-default-browser-check --allow-file-access-from-files '+
  '--window-size=1440,1000 --force-device-scale-factor=1 --user-data-dir="'+$profile+'" --virtual-time-budget=1800000 --timeout=600000 --dump-dom "'+$url+'"'
$p=Start-Process -FilePath $edge -ArgumentList $argLine -RedirectStandardOutput $out -RedirectStandardError $err -PassThru -Wait -NoNewWindow
$html=Get-Content -Raw -Encoding UTF8 $out
$m=[regex]::Match($html,'<div id="report-data">(.*?)</div>',[System.Text.RegularExpressions.RegexOptions]::Singleline)
if(-not $m.Success){ Write-Error "未找到 report-data"; exit 2 }
$data=[System.Net.WebUtility]::HtmlDecode($m.Groups[1].Value)
$data | Set-Content -LiteralPath $jsonFile -Encoding UTF8
$summary=[regex]::Match($html,'<div id="summary">(.*?)</div>').Groups[1].Value
Write-Output "SUMMARY: $([System.Net.WebUtility]::HtmlDecode($summary))"
foreach($li in [regex]::Matches($html,'<li class="fail">(.*?)</li>',[System.Text.RegularExpressions.RegexOptions]::Singleline)){
  Write-Output ("  " + [System.Net.WebUtility]::HtmlDecode($li.Groups[1].Value))
}
if($summary -like 'PASS*'){ exit 0 } else { exit 1 }



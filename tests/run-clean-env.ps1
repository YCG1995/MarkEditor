# Clean environment regression: no internal API injection; real menu/DOM paths only.
# Also generates a corrupt exported document fixture to verify startup robustness.
# Usage: powershell -NoProfile -File tests/run-clean-env.ps1
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[System.Text.Encoding]::UTF8
$root=Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$src=Join-Path $root 'offline-markdown-editor.html'
if(-not (Test-Path -LiteralPath $src)){ Write-Output "::error::build artifact missing: $src"; exit 2 }
$edge=@("C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe","C:\Program Files\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if(-not $edge){ Write-Output '::error::msedge.exe not found'; exit 2 }
$tmp=Join-Path $root '.devin'
New-Item -ItemType Directory -Force -Path $tmp | Out-Null

# Fixture: export marker + invalid JSON body + pre-boot error collector.
$fixture=Join-Path $tmp 'broken-export.html'
$html=Get-Content -Raw -Encoding UTF8 $src
$bodyTag=[regex]::Match($html,'<body[^>]*>')
if(-not $bodyTag.Success){ Write-Output '::error::build artifact has no body tag'; exit 2 }
$inject='<script>window.__errs=[];window.addEventListener("error",function(e){window.__errs.push(String(e.message||e.error))});</script>' +
        '<script type="application/json" id="me-export-doc">{oops</script>'
$html=$html.Insert($bodyTag.Index+$bodyTag.Length,$inject)
$headEnd=[regex]::Match($html,'</head>')
if(-not $headEnd.Success){ Write-Output '::error::build artifact has no head end'; exit 2 }
$html=$html.Insert($headEnd.Index,'<meta name="me-exported" content="1">')
Set-Content -LiteralPath $fixture -Value $html -Encoding UTF8 -NoNewline

$out=Join-Path $tmp 'clean-env-dump.html'; $err=Join-Path $tmp 'clean-env-edge.err'
$jsonFile=Join-Path $tmp 'clean-env-report.json'
$query='../.devin/broken-export.html'
$rootUrl=($root -replace '\\','/')
$url="file:///$rootUrl/tests/clean-env.test.html?broken=$query"
$args=@("--headless=new","--disable-gpu","--no-first-run","--no-default-browser-check","--allow-file-access-from-files",
  "--user-data-dir=$(Join-Path $tmp 'edge-profile-clean-env')","--virtual-time-budget=60000","--dump-dom",$url)
$p=Start-Process -FilePath $edge -ArgumentList $args -RedirectStandardOutput $out -RedirectStandardError $err -PassThru -Wait -NoNewWindow
if($p.ExitCode -ne 0){ Write-Output "::error::edge exit code $($p.ExitCode)"; if(Test-Path $err){ Get-Content $err -Tail 8 | ForEach-Object { Write-Output "::error::edge: $_" } } }
if(Test-Path $out){ Write-Output "DUMP bytes: $((Get-Item $out).Length)" } else { Write-Output '::error::dump file missing' }
$html=Get-Content -Raw -Encoding UTF8 $out
$m=[regex]::Match($html,'<div id="report-data">(.*?)</div>',[System.Text.RegularExpressions.RegexOptions]::Singleline)
if(-not $m.Success){ $sz=-1; if(Test-Path $out){ $sz=(Get-Item $out).Length }; Write-Output "::error::report-data not found (dump=$sz bytes)"; if(Test-Path $err){ Get-Content $err -Tail 8 | ForEach-Object { Write-Output "::error::edge: $_" } }; exit 2 }
$data=[System.Net.WebUtility]::HtmlDecode($m.Groups[1].Value)
$data | Set-Content -LiteralPath $jsonFile -Encoding UTF8
$report=$data | ConvertFrom-Json
Write-Output "SUMMARY: $($report.summary)"
foreach($c in @($report.checks)){
  if(-not $c.ok){ Write-Output ("  [FAIL] " + $c.category + " / " + $c.name + " - " + $c.detail) }
}
if($report.summary -like 'PASS*'){ exit 0 } else { exit 1 }
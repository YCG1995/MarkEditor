# Fresh-profile 启动回归：每次用全新 Edge profile，捕获启动期未处理错误并校验 API 分层。
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[System.Text.Encoding]::UTF8
$root=Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$edge=@("C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe","C:\Program Files\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if(-not $edge){ Write-Error "未找到 msedge.exe"; exit 2 }
$tmp=Join-Path $root ".devin\fresh-profile"
if(Test-Path $tmp){Remove-Item -Recurse -Force $tmp}
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
$src=Join-Path $root "offline-markdown-editor.html"
$page=Join-Path $tmp "fresh-check.html"
$html=[IO.File]::ReadAllText($src)
$probe='<script>window.__meErrors=[];window.addEventListener("error",e=>window.__meErrors.push((e.message||"")+" @"+(e.filename||"")+":"+(e.lineno||0)));window.addEventListener("unhandledrejection",e=>window.__meErrors.push("REJECTION: "+((e.reason&&e.reason.message)||e.reason)));</script>'
$bodyStart=$html.IndexOf('<body>'); if($bodyStart -lt 0){throw 'built html body not found'}
$html=$html.Insert($bodyStart,$probe)
$report='<script>window.addEventListener("load",()=>setTimeout(()=>{const b=document.body;b.dataset.freshErrors=JSON.stringify(window.__meErrors||[]);const undefinedKeys=ns=>Object.entries(ns||{}).filter(([,v])=>v===undefined).map(([k])=>k);b.dataset.meCount=String(Object.keys(window.ME||{}).length);b.dataset.meTestCount=String(Object.keys(window.ME_TEST||{}).length);b.dataset.meDebugCount=String(Object.keys(window.ME_DEBUG||{}).length);b.dataset.meUndefined=JSON.stringify(undefinedKeys(window.ME));b.dataset.meTestUndefined=JSON.stringify(undefinedKeys(window.ME_TEST));b.dataset.meDebugUndefined=JSON.stringify(undefinedKeys(window.ME_DEBUG));b.dataset.blockCount=String(document.querySelectorAll("#editor .md-block").length);},900));</script>'
$bodyEnd=$html.LastIndexOf('</body>'); if($bodyEnd -lt 0){throw 'built html body end not found'}
$html=$html.Insert($bodyEnd,$report)
[IO.File]::WriteAllText($page,$html,(New-Object Text.UTF8Encoding($false)))
$out=Join-Path $tmp "dump.html"; $err=Join-Path $tmp "edge.err"
$url="file:///"+(($page -replace '\\','/') | ForEach-Object { [uri]::EscapeUriString($_) })
$args=@("--headless=new","--disable-gpu","--no-first-run","--no-default-browser-check","--allow-file-access-from-files",
  "--user-data-dir=$tmp\profile","--virtual-time-budget=12000","--dump-dom",$url)
$p=Start-Process -FilePath $edge -ArgumentList $args -RedirectStandardOutput $out -RedirectStandardError $err -PassThru -Wait -NoNewWindow
$dom=Get-Content -Raw -Encoding UTF8 $out
function GetAttr([string]$name){
  $m=[regex]::Match($dom,'data-'+$name+'="([^"]*)"')
  if($m.Success){return [System.Net.WebUtility]::HtmlDecode($m.Groups[1].Value)}
  return ''
}
$errors=GetAttr 'fresh-errors'; $meCount=[int](GetAttr 'me-count'); $testCount=[int](GetAttr 'me-test-count'); $debugCount=[int](GetAttr 'me-debug-count'); $blockCount=[int](GetAttr 'block-count')
$meUndef=GetAttr 'me-undefined'; $testUndef=GetAttr 'me-test-undefined'; $debugUndef=GetAttr 'me-debug-undefined'
$fails=@()
if($errors -ne '[]'){$fails+="startup errors: $errors"}
if($meCount -le 0){$fails+="ME empty"}
if($meCount -ge $testCount){$fails+="ME not layered (me=$meCount test=$testCount)"}
if($testCount -le 0){$fails+="ME_TEST empty"}
if($debugCount -le 0){$fails+="ME_DEBUG empty"}
if($meUndef -ne '[]'){$fails+="ME undefined: $meUndef"}
if($testUndef -ne '[]'){$fails+="ME_TEST undefined: $testUndef"}
if($debugUndef -ne '[]'){$fails+="ME_DEBUG undefined: $debugUndef"}
if($blockCount -le 0){$fails+="editor not initialized"}
if($fails.Count){Write-Output ("RESULT: FAIL " + ($fails -join '; ')); exit 1}
Write-Output "RESULT: PASS errors=[] ME=$meCount ME_TEST=$testCount ME_DEBUG=$debugCount blocks=$blockCount"
Remove-Item -Recurse -Force $tmp

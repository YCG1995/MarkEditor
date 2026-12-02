# 用 Edge headless 生成真实 .docx，并用 python 校验 OOXML。
# 用法：powershell -NoProfile -ExecutionPolicy Bypass -File tests/run-docx-test.ps1
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[System.Text.Encoding]::UTF8
$root=Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$edge=@("C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe","C:\Program Files\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if(-not $edge){ Write-Error "未找到 msedge.exe"; exit 2 }
$tmp=Join-Path $root ".devin"
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
$out=Join-Path $tmp "docx-dump.html"; $err=Join-Path $tmp "docx-edge.err"
$url="file:///"+((($root -replace '\\','/') | ForEach-Object { [uri]::EscapeUriString($_) })+"/tests/docx.test.html")
$args=@("--headless=new","--disable-gpu","--no-first-run","--no-default-browser-check","--allow-file-access-from-files",
  "--user-data-dir=$(Join-Path $tmp 'edge-docx-profile')","--virtual-time-budget=30000","--dump-dom",$url)
$p=Start-Process -FilePath $edge -ArgumentList $args -RedirectStandardOutput $out -RedirectStandardError $err -PassThru -Wait -NoNewWindow
$html=Get-Content -Raw -Encoding UTF8 $out
$m=[regex]::Match($html,'<div id="result">(.*?)</div>',[System.Text.RegularExpressions.RegexOptions]::Singleline)
$result= if($m.Success){ [System.Net.WebUtility]::HtmlDecode($m.Groups[1].Value) } else { 'NO RESULT' }
Write-Output ($result -replace "`r",'')
if($result -notlike 'PASS*'){ exit 1 }

$pm=[regex]::Match($html,'<div id="payload">(.*?)</div>',[System.Text.RegularExpressions.RegexOptions]::Singleline)
if(-not $pm.Success -or $pm.Groups[1].Value.Length -lt 100){ Write-Error "未取到 docx base64"; exit 3 }
$docx=Join-Path $tmp "test.docx"
[IO.File]::WriteAllBytes($docx,[Convert]::FromBase64String($pm.Groups[1].Value))
Write-Output ("docx: " + (Get-Item $docx).Length + " bytes")

$py=Join-Path $tmp "verify_docx.py"
@'
import sys, zipfile, xml.etree.ElementTree as ET
p = sys.argv[1]
z = zipfile.ZipFile(p)
required = ['[Content_Types].xml','_rels/.rels','word/document.xml','word/styles.xml','word/settings.xml',
            'word/_rels/document.xml.rels','word/media/image1.png','word/header1.xml','word/footer1.xml']
missing = [n for n in required if n not in z.namelist()]
assert not missing, 'missing entries: %r' % missing
for n in [x for x in required if x.endswith('.xml') or x.endswith('.rels')]:
    ET.fromstring(z.read(n))
d = z.read('word/document.xml').decode('utf-8')
for needle in ['const a = 1;','x^2 + y^2','<w:tbl>','<w:sectPr>']:
    assert needle in d, 'missing text: ' + needle
assert d.count('<w:drawing>') == 1, 'drawing count %d' % d.count('<w:drawing>')
assert 'rIdImg1' in d and '<w:tbl>' in d and '<w:sectPr>' in d
rels = z.read('word/_rels/document.xml.rels').decode('utf-8')
assert 'rIdHeader1' in rels and 'header1.xml' in rels and 'rIdFooter1' in rels and 'footer1.xml' in rels
assert 'settings.xml' in rels
hdr = z.read('word/header1.xml').decode('utf-8')
ftr = z.read('word/footer1.xml').decode('utf-8')
assert 'MarkEditor' in hdr and 'PAGE' in hdr and 'NUMPAGES' in hdr
assert 'PAGE' in ftr
print('python OOXML validation PASS: %d entries, document.xml %d bytes' % (len(z.namelist()), len(d)))
'@ | Set-Content -LiteralPath $py -Encoding UTF8
python $py $docx
if($LASTEXITCODE -ne 0){ exit $LASTEXITCODE }

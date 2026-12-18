# 浪達投影 總電腦小程式（由鴨到餃製作）
# 1. 用 PowerPoint 把老師上傳的簡報轉成 PDF，並把備忘稿放進投影端的備註
# 2. 把下課時送來的課堂筆記存到「桌面\課堂筆記」
# 這個視窗開著就會一直工作；關掉就停止。

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$Host.UI.RawUI.WindowTitle = '浪達投影 總電腦小程式'

$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$cfgPath = Join-Path $here 'config.json'
$cfg = [IO.File]::ReadAllText($cfgPath, [Text.Encoding]::UTF8) | ConvertFrom-Json
if (-not $cfg.secret) {
  Write-Host ''
  Write-Host '第一次使用：請貼上 Firebase 的「資料庫密鑰」後按 Enter。'
  Write-Host '（Firebase 主控台 > 專案設定 > 服務帳戶 > 資料庫密鑰 > 顯示 > 複製）'
  $cfg.secret = (Read-Host '資料庫密鑰').Trim()
  [IO.File]::WriteAllText($cfgPath, ($cfg | ConvertTo-Json), (New-Object Text.UTF8Encoding $false))
}
$db = $cfg.dbUrl.TrimEnd('/')
$auth = '?auth=' + [Uri]::EscapeDataString($cfg.secret)
$outDir = if ($cfg.notesDir) { $cfg.notesDir } else { Join-Path ([Environment]::GetFolderPath('Desktop')) '課堂筆記' }
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$tmp = Join-Path $env:TEMP 'langda'
New-Item -ItemType Directory -Force -Path $tmp | Out-Null

function Log($msg) { Write-Host ("{0}  {1}" -f (Get-Date -Format 'HH:mm:ss'), $msg) }
function Db-Get($path, $extra = '') { Invoke-RestMethod -Uri "$db/$path.json$auth$extra" -Method Get }
function Db-Raw($method, $path, [string]$json) {
  Invoke-RestMethod -Uri "$db/$path.json$auth" -Method $method -Body ([Text.Encoding]::UTF8.GetBytes($json)) -ContentType 'application/json; charset=utf-8' | Out-Null
}
function Db-Send($method, $path, $obj) { Db-Raw $method $path (ConvertTo-Json -InputObject $obj -Depth 10 -Compress) }
function Db-Delete($path) { Invoke-RestMethod -Uri "$db/$path.json$auth" -Method Delete | Out-Null }

# 檔案在資料庫裡是切成小段的 base64
function Get-Blob($id) {
  $meta = Db-Get "blobs/$id/meta"
  if (-not $meta) { throw '雲端上找不到這個檔案' }
  $ms = New-Object IO.MemoryStream
  for ($i = 0; $i -lt $meta.n; $i++) {
    $bytes = [Convert]::FromBase64String((Db-Get "blobs/$id/c$i"))
    $ms.Write($bytes, 0, $bytes.Length)
  }
  return ,$ms.ToArray()
}
function Put-Blob($id, [byte[]]$bytes, $type) {
  $chunk = 512KB
  $n = [int][Math]::Ceiling($bytes.Length / $chunk)
  for ($i = 0; $i -lt $n; $i++) {
    $len = [Math]::Min($chunk, $bytes.Length - $i * $chunk)
    Db-Raw 'Put' "blobs/$id/c$i" ('"' + [Convert]::ToBase64String($bytes, $i * $chunk, $len) + '"')
  }
  Db-Send 'Put' "blobs/$id/meta" @{ type = $type; n = $n; size = $bytes.Length }
}

# 實際叫 PowerPoint 轉檔（在另一個背景工作裡跑，卡住時可以停掉）
$convertBlock = {
  param($inPath, $pdfPath, $wasRunning)
  $ppt = New-Object -ComObject PowerPoint.Application
  try {
    # 唯讀、不顯示視窗
    $pres = $ppt.Presentations.Open($inPath, -1, 0, 0)
    try {
      try { $pres.ExportAsFixedFormat($pdfPath, 2, 2, 0, 1, 1, 0) }   # PDF、列印品質、不含隱藏投影片
      catch { $pres.SaveAs($pdfPath, 32) }
      $notes = @()
      foreach ($s in $pres.Slides) {
        if ($s.SlideShowTransition.Hidden -eq -1) { continue }
        $t = ''
        try {
          foreach ($sh in $s.NotesPage.Shapes) {
            if ($sh.Type -eq 14 -and $sh.PlaceholderFormat.Type -eq 2 -and $sh.HasTextFrame) { $t = [string]$sh.TextFrame.TextRange.Text }
          }
        } catch {}
        $notes += ,(($t -replace "`r", "`n") -replace [char]11, "`n")
      }
      $notes
    } finally { $pres.Close() }
  } finally {
    # 老師自己本來就開著 PowerPoint 時，不要把它關掉
    if (-not $wasRunning) { $ppt.Quit() }
    [Runtime.InteropServices.Marshal]::ReleaseComObject($ppt) | Out-Null
  }
}

function Invoke-Convert($inPath, $pdfPath) {
  $was = @(Get-Process POWERPNT -ErrorAction SilentlyContinue).Count -gt 0
  $job = Start-Job -ScriptBlock $convertBlock -ArgumentList $inPath, $pdfPath, $was
  if (-not (Wait-Job $job -Timeout 180)) {
    Stop-Job $job; Remove-Job $job -Force
    if (-not $was) { Get-Process POWERPNT -ErrorAction SilentlyContinue | Stop-Process -Force }
    throw 'PowerPoint 超過 3 分鐘沒轉好，已停止（檔案可能有密碼保護）'
  }
  try { $r = @(Receive-Job $job -ErrorAction Stop) } finally { Remove-Job $job -Force }
  if (-not (Test-Path -LiteralPath $pdfPath)) { throw 'PowerPoint 沒有產生 PDF' }
  return ,$r
}

function Do-Convert {
  $jobs = Db-Get 'convert'
  if (-not $jobs) { return }
  foreach ($p in $jobs.PSObject.Properties) {
    $jid = ($p.Name.ToLower() -replace '[^a-z0-9]', '')
    $j = $p.Value
    Db-Delete "convert/$($p.Name)"
    if (-not $j.code -or -not $j.fid -or -not $j.src) { continue }
    $room = "rooms/$($j.code)"
    $srcId = $j.src -replace '^rtdb:', ''
    $ext = if ($j.name -match '\.ppt$') { '.ppt' } else { '.pptx' }
    $in = Join-Path $tmp "$jid$ext"
    $pdf = Join-Path $tmp "$jid.pdf"
    Log "轉檔：$($j.name)"
    try {
      [IO.File]::WriteAllBytes($in, (Get-Blob $srcId))
      $notes = Invoke-Convert $in $pdf
      $out = [IO.File]::ReadAllBytes($pdf)
      if ($out.Length -gt 40MB) { throw '轉出來的 PDF 超過 40 MB，請壓縮簡報裡的圖片' }
      if (-not (Db-Get "$room/files/$($j.fid)")) { Log '  這堂課已經結束，略過'; continue }
      $bid = "$($j.code)_p$jid"
      Put-Blob $bid $out 'application/pdf'
      $patch = @{ "files/$($j.fid)/kind" = 'pdf'; "files/$($j.fid)/url" = "rtdb:$bid"; "files/$($j.fid)/size" = $out.Length }
      for ($i = 0; $i -lt $notes.Count; $i++) {
        $t = ([string]$notes[$i]).Trim()
        if ($t) { $patch["notes/$($j.fid)/p$i"] = $t }
      }
      Db-Send 'Patch' $room $patch
      Log ("  完成，{0} 頁，{1:N1} MB" -f $notes.Count, ($out.Length / 1MB))
    } catch {
      $msg = $_.Exception.Message
      Log "  失敗：$msg"
      try { if (Db-Get "$room/files/$($j.fid)") { Db-Send 'Patch' $room @{ "files/$($j.fid)/kind" = 'error'; "files/$($j.fid)/error" = $msg } } } catch {}
    } finally {
      try { Db-Delete "blobs/$srcId" } catch {}
      Remove-Item -LiteralPath $in, $pdf -ErrorAction SilentlyContinue
    }
  }
}

function Do-Archive {
  $keys = Db-Get 'archive' '&shallow=true'
  if (-not $keys) { return }
  foreach ($id in $keys.PSObject.Properties.Name) {
    $item = Db-Get "archive/$id"
    if ($item -and $item.pdf) {
      $name = ([string]$item.name) -replace '[<>:"/\\|?*]', '_'
      if (-not $name) { $name = "$id.pdf" }
      $base = [IO.Path]::GetFileNameWithoutExtension($name)
      $path = Join-Path $outDir $name
      $k = 2
      while (Test-Path -LiteralPath $path) { $path = Join-Path $outDir "$base ($k).pdf"; $k++ }
      [IO.File]::WriteAllBytes($path, [Convert]::FromBase64String($item.pdf))
      Log "已存課堂筆記：$path"
    }
    Db-Delete "archive/$id"
  }
}

Write-Host ''
Write-Host '浪達投影 總電腦小程式已啟動。'
Write-Host "課堂筆記會存到：$outDir"
Write-Host '這個視窗開著就會一直工作；要停止就關掉它。'
Write-Host ''
$lastErr = ''
while ($true) {
  try {
    Db-Raw 'Put' 'agent/seen' ([string][DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())
    Do-Convert
    Do-Archive
    $lastErr = ''
  } catch {
    $m = $_.Exception.Message
    if ($m -ne $lastErr) { Log "連線問題：$m（會自動重試）"; $lastErr = $m }
  }
  Start-Sleep -Seconds 4
}

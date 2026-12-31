# 浪達投影 總電腦小程式（由鴨到餃製作）
# 1. 用 PowerPoint 把老師上傳的簡報轉成 PDF，並把備忘稿放進投影端的備註
# 2. 老師要「下載成 PowerPoint」時，把上課筆記疊回原本的簡報、更新備忘稿，存成 .pptx
# 3. 把下課時送來的課堂筆記存到「桌面\課堂筆記」
# 這個視窗開著就會一直工作；關掉就停止。

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$Host.UI.RawUI.WindowTitle = '浪達投影 總電腦小程式'

$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$cfgPath = Join-Path $here 'config.json'
$cfg = [IO.File]::ReadAllText($cfgPath, [Text.Encoding]::UTF8) | ConvertFrom-Json
function Save-Cfg { [IO.File]::WriteAllText($cfgPath, ($cfg | ConvertTo-Json), (New-Object Text.UTF8Encoding $false)) }
function Cfg-Set($k, $v) { if ($cfg.PSObject.Properties[$k]) { $cfg.$k = $v } else { $cfg | Add-Member -NotePropertyName $k -NotePropertyValue $v } }
# 舊版用的是能改整個資料庫的「資料庫密鑰」，新版改用權限只夠轉檔、存筆記的專用帳號
if ($cfg.PSObject.Properties['secret']) {
  $hadSecret = [bool]$cfg.secret
  $cfg.PSObject.Properties.Remove('secret')
  Save-Cfg
  if ($hadSecret) { Write-Host '已從 config.json 移除舊的資料庫密鑰。請記得到 Firebase 主控台把那把密鑰刪掉。' }
}
if (-not $cfg.email) { Cfg-Set 'email' 'agent@loneduck-projection.firebaseapp.com'; Save-Cfg }
if (-not $cfg.apiKey) { Cfg-Set 'apiKey' 'AIzaSyD2fFqdw3WY-maRm2XihG5t3-cT-AEsYdI'; Save-Cfg }
$db = $cfg.dbUrl.TrimEnd('/')

$outDir = if ($cfg.notesDir) { $cfg.notesDir } else { Join-Path ([Environment]::GetFolderPath('Desktop')) '課堂筆記' }
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$tmp = Join-Path $env:TEMP 'loneduck'
New-Item -ItemType Directory -Force -Path $tmp | Out-Null

function Log($msg) { Write-Host ("{0}  {1}" -f (Get-Date -Format 'HH:mm:ss'), $msg) }
function Now-Ms { [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }

# 登入總電腦專用帳號：只在第一次問密碼，之後只留下登入憑證（不存密碼）
$script:idToken = ''
$script:tokenExp = 0
function Use-Token($id, $refresh, $seconds) {
  $script:idToken = $id
  $script:tokenExp = (Now-Ms) + ([int]$seconds - 300) * 1000
  if ($refresh -and $refresh -ne $cfg.refreshToken) { Cfg-Set 'refreshToken' $refresh; Save-Cfg }
}
function Sign-In {
  while ($true) {
    Write-Host ''
    Write-Host ('請輸入總電腦帳號 ' + $cfg.email + ' 的密碼後按 Enter（輸入時不會顯示）。')
    Write-Host '（就是在 Firebase 主控台 > Authentication > 使用者 新增這個帳號時設定的密碼）'
    $sec = Read-Host '密碼' -AsSecureString
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
    try { $pw = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
    $body = @{ email = $cfg.email; password = $pw; returnSecureToken = $true } | ConvertTo-Json
    $pw = $null
    try {
      $r = Invoke-RestMethod -Uri ('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + $cfg.apiKey) -Method Post -Body ([Text.Encoding]::UTF8.GetBytes($body)) -ContentType 'application/json; charset=utf-8'
      Use-Token $r.idToken $r.refreshToken $r.expiresIn
      Write-Host '登入成功，之後開啟就不用再輸入密碼。'
      return
    } catch {
      Write-Host '登入失敗：密碼不對，或 Firebase 還沒開啟「電子郵件/密碼」登入、還沒新增這個帳號。請再試一次。'
    }
  }
}
function Auth-Q {
  if (-not $script:idToken -or (Now-Ms) -ge $script:tokenExp) {
    if (-not $cfg.refreshToken) { Sign-In }
    else {
      try {
        $r = Invoke-RestMethod -Uri ('https://securetoken.googleapis.com/v1/token?key=' + $cfg.apiKey) -Method Post -Body @{ grant_type = 'refresh_token'; refresh_token = $cfg.refreshToken } -ContentType 'application/x-www-form-urlencoded'
        Use-Token $r.id_token $r.refresh_token $r.expires_in
      } catch {
        $err = $_
        $code = 0; try { $code = [int]$err.Exception.Response.StatusCode } catch {}
        if ($code -eq 400) { Log '登入憑證失效（可能改過密碼或停用了帳號），請重新登入。'; Cfg-Set 'refreshToken' ''; Save-Cfg; Sign-In }
        else { throw }
      }
    }
  }
  return '?auth=' + [Uri]::EscapeDataString($script:idToken)
}
function Db-Get($path, $extra = '') { Invoke-RestMethod -Uri "$db/$path.json$(Auth-Q)$extra" -Method Get }
function Db-Raw($method, $path, [string]$json) {
  Invoke-RestMethod -Uri "$db/$path.json$(Auth-Q)" -Method $method -Body ([Text.Encoding]::UTF8.GetBytes($json)) -ContentType 'application/json; charset=utf-8' | Out-Null
}
function Db-Send($method, $path, $obj) { Db-Raw $method $path (ConvertTo-Json -InputObject $obj -Depth 10 -Compress) }
function Db-Delete($path) { Invoke-RestMethod -Uri "$db/$path.json$(Auth-Q)" -Method Delete | Out-Null }
function Safe-Id($s) { ([string]$s).ToLower() -replace '[^a-z0-9]', '' }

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
function Put-Blob($id, [byte[]]$bytes, $type, $name = '') {
  $chunk = 512KB
  $n = [int][Math]::Ceiling($bytes.Length / $chunk)
  for ($i = 0; $i -lt $n; $i++) {
    $len = [Math]::Min($chunk, $bytes.Length - $i * $chunk)
    Db-Raw 'Put' "blobs/$id/c$i" ('"' + [Convert]::ToBase64String($bytes, $i * $chunk, $len) + '"')
  }
  Db-Send 'Put' "blobs/$id/meta" @{ type = $type; n = $n; size = $bytes.Length; name = $name }
}
function Blob-Id($url) { ([string]$url) -replace '^rtdb:', '' }

# ---------- PowerPoint 的工作放在背景工作裡跑，卡住時可以停掉 ----------
# 老師自己本來就開著 PowerPoint 時，不要把它關掉

$convertBlock = {
  param($inPath, $pdfPath, $wasRunning)
  $ppt = New-Object -ComObject PowerPoint.Application
  try {
    $pres = $ppt.Presentations.Open($inPath, -1, 0, 0)   # 唯讀、不顯示視窗
    try {
      try { $pres.ExportAsFixedFormat($pdfPath, 2, 2, 0, 1, 1, 0) }   # PDF、列印品質、不含隱藏投影片
      catch { $pres.SaveAs($pdfPath, 32) }
      $k = 0
      foreach ($s in $pres.Slides) {
        $k++
        if ($s.SlideShowTransition.Hidden -eq -1) { continue }
        $t = ''
        try {
          foreach ($sh in $s.NotesPage.Shapes) {
            if ($sh.Type -eq 14 -and $sh.PlaceholderFormat.Type -eq 2 -and $sh.HasTextFrame) { $t = [string]$sh.TextFrame.TextRange.Text }
          }
        } catch {}
        [pscustomobject]@{ slide = $k; note = (($t -replace "`r", "`n") -replace [char]11, "`n") }
      }
    } finally { $pres.Close() }
  } finally {
    if (-not $wasRunning) { $ppt.Quit() }
    [Runtime.InteropServices.Marshal]::ReleaseComObject($ppt) | Out-Null
  }
}

$exportBlock = {
  param($inPath, $outPath, $itemsPath, $wasRunning)
  $items = [IO.File]::ReadAllText($itemsPath, [Text.Encoding]::UTF8) | ConvertFrom-Json
  $ppt = New-Object -ComObject PowerPoint.Application
  try {
    $pres = $ppt.Presentations.Open($inPath, 0, 0, 0)   # 可編輯、不顯示視窗
    try {
      $w = $pres.PageSetup.SlideWidth
      $h = $pres.PageSetup.SlideHeight
      foreach ($it in $items) {
        $s = $pres.Slides.Item([int]$it.slide)
        if ($it.png) {
          # 筆記是一張透明圖片，蓋滿整頁，可以單獨選取、移動或刪掉
          $pic = $s.Shapes.AddPicture([string]$it.png, 0, -1, 0, 0, $w, $h)
          $pic.Name = '上課筆記'
          try { $pic.AlternativeText = '上課筆記' } catch {}
        }
        if ($it.setNote) {
          foreach ($sh in $s.NotesPage.Shapes) {
            if ($sh.Type -eq 14 -and $sh.PlaceholderFormat.Type -eq 2 -and $sh.HasTextFrame) { $sh.TextFrame.TextRange.Text = [string]$it.note }
          }
        }
      }
      $pres.SaveAs($outPath, 24)   # .pptx
    } finally { $pres.Close() }
  } finally {
    if (-not $wasRunning) { $ppt.Quit() }
    [Runtime.InteropServices.Marshal]::ReleaseComObject($ppt) | Out-Null
  }
}

function Invoke-Ppt($block, [object[]]$jobArgs) {
  $was = @(Get-Process POWERPNT -ErrorAction SilentlyContinue).Count -gt 0
  $job = Start-Job -ScriptBlock $block -ArgumentList ($jobArgs + $was)
  if (-not (Wait-Job $job -Timeout 180)) {
    Stop-Job $job; Remove-Job $job -Force
    if (-not $was) { Get-Process POWERPNT -ErrorAction SilentlyContinue | Stop-Process -Force }
    throw 'PowerPoint 超過 3 分鐘沒做完，已停止（檔案可能有密碼保護）'
  }
  try { $r = @(Receive-Job $job -ErrorAction Stop) } finally { Remove-Job $job -Force }
  return ,$r
}

# ---------- 1. 轉檔 ----------
function Do-Convert {
  $jobs = Db-Get 'convert'
  if (-not $jobs) { return }
  foreach ($p in $jobs.PSObject.Properties) {
    $jid = Safe-Id $p.Name
    $j = $p.Value
    Db-Delete "convert/$($p.Name)"
    if (-not $j.code -or -not $j.fid -or -not $j.src) { continue }
    $room = "rooms/$($j.code)"
    $srcId = Blob-Id $j.src
    $ext = if ($j.name -match '\.ppt$') { '.ppt' } else { '.pptx' }
    $in = Join-Path $tmp "$jid$ext"
    $pdf = Join-Path $tmp "$jid.pdf"
    $keep = $false
    Log "轉檔：$($j.name)"
    try {
      [IO.File]::WriteAllBytes($in, (Get-Blob $srcId))
      $slides = Invoke-Ppt $convertBlock @($in, $pdf)
      if (-not (Test-Path -LiteralPath $pdf)) { throw 'PowerPoint 沒有產生 PDF' }
      $out = [IO.File]::ReadAllBytes($pdf)
      if ($out.Length -gt 40MB) { throw '轉出來的 PDF 超過 40 MB，請壓縮簡報裡的圖片' }
      if (-not (Db-Get "$room/files/$($j.fid)")) { Log '  這堂課已經結束，略過'; continue }
      $bid = "$($j.code)_p$jid"
      Put-Blob $bid $out 'application/pdf'
      # 原始簡報留到下課，給「下載成 PowerPoint」用
      $patch = @{
        "files/$($j.fid)/kind" = 'pdf'; "files/$($j.fid)/url" = "rtdb:$bid"; "files/$($j.fid)/size" = $out.Length
        "files/$($j.fid)/pptSrc" = $j.src; "files/$($j.fid)/pptExt" = $ext
        "files/$($j.fid)/slides" = @($slides | ForEach-Object { [int]$_.slide })
      }
      for ($i = 0; $i -lt $slides.Count; $i++) {
        $t = ([string]$slides[$i].note).Trim()
        if ($t) { $patch["notes/$($j.fid)/p$i"] = $t }
      }
      Db-Send 'Patch' $room $patch
      $keep = $true
      Log ("  完成，{0} 頁，{1:N1} MB" -f $slides.Count, ($out.Length / 1MB))
    } catch {
      $msg = $_.Exception.Message
      Log "  失敗：$msg"
      try { if (Db-Get "$room/files/$($j.fid)") { Db-Send 'Patch' $room @{ "files/$($j.fid)/kind" = 'error'; "files/$($j.fid)/error" = $msg } } } catch {}
    } finally {
      if (-not $keep) { try { Db-Delete "blobs/$srcId" } catch {} }
      Remove-Item -LiteralPath $in, $pdf -ErrorAction SilentlyContinue
    }
  }
}

# ---------- 2. 下載成 PowerPoint ----------
function Do-Export {
  $jobs = Db-Get 'export'
  if (-not $jobs) { return }
  foreach ($p in $jobs.PSObject.Properties) {
    $key = $p.Name
    $j = $p.Value
    # 做完一小時後清掉
    if ($j.status) {
      if ($j.doneAt -and ((Now-Ms) - $j.doneAt) -gt 3600000) {
        if ($j.url) { try { Db-Delete "blobs/$(Blob-Id $j.url)" } catch {} }
        Db-Delete "export/$key"
      }
      continue
    }
    $jid = Safe-Id $key
    Db-Send 'Patch' "export/$key" @{ status = 'working' }
    $room = "rooms/$($j.code)"
    $work = Join-Path $tmp "x$jid"
    New-Item -ItemType Directory -Force -Path $work | Out-Null
    Log "下載成 PowerPoint：$($j.name)"
    try {
      $file = Db-Get "$room/files/$($j.fid)"
      if (-not $file -or -not $file.pptSrc) { throw '找不到原始簡報' }
      $notes = Db-Get "$room/notes/$($j.fid)"
      $ext = if ($file.pptExt) { $file.pptExt } else { '.pptx' }
      $in = Join-Path $work "in$ext"
      $out = Join-Path $work 'out.pptx'
      [IO.File]::WriteAllBytes($in, (Get-Blob (Blob-Id $file.pptSrc)))
      $items = @()
      $slides = @($file.slides)
      for ($i = 0; $i -lt $slides.Count; $i++) {
        $png = $null
        $ov = if ($j.overlays) { $j.overlays."p$i" } else { $null }
        if ($ov) {
          $png = Join-Path $work "p$i.png"
          [IO.File]::WriteAllBytes($png, (Get-Blob (Blob-Id $ov)))
        }
        $note = if ($notes) { [string]$notes."p$i" } else { '' }
        $items += [pscustomobject]@{ slide = [int]$slides[$i]; png = $png; setNote = [bool]$notes; note = $note }
      }
      $itemsPath = Join-Path $work 'items.json'
      [IO.File]::WriteAllText($itemsPath, (ConvertTo-Json -InputObject $items -Depth 5), (New-Object Text.UTF8Encoding $false))
      Invoke-Ppt $exportBlock @($in, $out, $itemsPath) | Out-Null
      $bytes = [IO.File]::ReadAllBytes($out)
      if ($bytes.Length -gt 60MB) { throw '做出來的簡報超過 60 MB' }
      $bid = "$($j.code)_x$jid"
      $name = [IO.Path]::GetFileNameWithoutExtension([string]$j.name) + '_上課筆記.pptx'
      Put-Blob $bid $bytes 'application/vnd.openxmlformats-officedocument.presentationml.presentation' $name
      Db-Send 'Patch' "export/$key" @{ status = 'done'; url = "rtdb:$bid"; name = $name; doneAt = (Now-Ms) }
      Log ("  完成，{0:N1} MB" -f ($bytes.Length / 1MB))
    } catch {
      $msg = $_.Exception.Message
      Log "  失敗：$msg"
      Db-Send 'Patch' "export/$key" @{ status = 'error'; error = $msg; doneAt = (Now-Ms) }
    } finally {
      if ($j.overlays) { foreach ($o in $j.overlays.PSObject.Properties) { try { Db-Delete "blobs/$(Blob-Id $o.Value)" } catch {} } }
      Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
    }
  }
}

# ---------- 3. 存課堂筆記 ----------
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
try { $null = Auth-Q } catch { Log "連線問題：$($_.Exception.Message)（會自動重試）" }
$lastErr = ''
while ($true) {
  try {
    Db-Raw 'Put' 'agent/seen' ([string](Now-Ms))
    Do-Convert
    Do-Export
    Do-Archive
    $lastErr = ''
  } catch {
    $m = $_.Exception.Message
    if ($m -ne $lastErr) { Log "連線問題：$m（會自動重試）"; $lastErr = $m }
  }
  Start-Sleep -Seconds 4
}

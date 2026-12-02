# Company PC auto-sync: minsokmeat.com/shopin frozen hanwoo/handon -> Firestore (frozenInventory/shopStock)
# Pure ASCII script (Unicode escapes) so Windows PowerShell 5.1 Task Scheduler never breaks on CP949/UTF-8.

$ErrorActionPreference = 'Stop'

$ShopUrl = 'https://minsokmeat.com/shopin/delivery_list_2.php'
$FirestoreDocUrl = 'https://firestore.googleapis.com/v1/projects/minsok-d0af1/databases/(default)/documents/frozenInventory/shopStock'
$StateFile = Join-Path $PSScriptRoot '.shop_sync_state.json'
$LogFile = Join-Path $PSScriptRoot '.shop_sync_last.log'

# Unicode literals (ASCII-safe):
# Minsok = \uBBFC\uC18D, Chinhan = \uCE5C\uD55C, Woo = \uC6B0, Don = \uB3C8, Naeng = \uB0C9, Jang = \uC7A5, Dong = \uB3D9
$SplitPattern = '(?=<span[^>]*>\s*\uBBFC\uC18D\s*\uCE5C\uD55C[\uC6B0\uB3C8]\s*-\s*\uB0C9[\uC7A5\uB3D9]\s*</span>)'
$FrozenHeaderPattern = '<span[^>]*>\s*\uBBFC\uC18D\s*\uCE5C\uD55C([\uC6B0\uB3C8])\s*-\s*\uB0C9\uB3D9\s*</span>'
$SectionTitlePattern = '^\uBBFC\uC18D\s*\uCE5C\uD55C[\uC6B0\uB3C8]\s*-\s*\uB0C9[\uC7A5\uB3D9]$'
$WordProduct = "$([char]0xC0C1)$([char]0xD488)$([char]0xBA85)"
$WordStock = "$([char]0xC7AC)$([char]0xACE0)"
$CharWoo = [string][char]0xC6B0

function Write-SyncLog($msg) {
  $ts = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
  "$ts $msg" | Set-Content -Path $LogFile -Encoding UTF8
}

try {
  $wc = New-Object System.Net.WebClient
  $wc.Headers.Add('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36')
  $raw = $wc.DownloadData($ShopUrl)
  $html = [System.Text.Encoding]::GetEncoding('euc-kr').GetString($raw)

  $parts = [regex]::Split($html, $SplitPattern, 'IgnoreCase')
  $hw = @()
  $hd = @()

  foreach ($p in $parts) {
    if ($p -match $FrozenHeaderPattern) {
      $kind = $Matches[1]
      $tds = [regex]::Matches($p, '<td\b[^>]*>([\s\S]*?)</td>', 'IgnoreCase') |
        ForEach-Object { ($_.Groups[1].Value -replace '<[^>]+>', '' -replace '&nbsp;', ' ' -replace '\s+', ' ').Trim() } |
        Where-Object { $_ -ne '' -and $_ -ne $WordProduct -and $_ -ne $WordStock -and $_ -notmatch $SectionTitlePattern }

      $arr = @()
      for ($i = 0; $i -lt $tds.Count - 1; $i += 2) {
        $qtyStr = ($tds[$i + 1] -replace ',', '').Trim()
        if ($qtyStr -match '^-?\d+(?:\.\d+)?$') {
          $rawName = $tds[$i]
          $cleanName = ($rawName -replace '-(sale|new)\s*$', '').Trim()
          $arr += [PSCustomObject]@{
            rawName = $rawName
            name    = $cleanName
            qty     = [double]$qtyStr
          }
        }
      }
      if ($kind -eq $CharWoo) { $hw = $arr } else { $hd = $arr }
    }
  }

  if ($hw.Count -eq 0 -and $hd.Count -eq 0) {
    Write-SyncLog 'SKIP: 0 items parsed'
    Write-Output 'SKIP: 0 items parsed'
    exit 0
  }

  $hanwooJson = ($hw | ConvertTo-Json -Compress -Depth 4)
  if ($hw.Count -eq 1) { $hanwooJson = "[$hanwooJson]" }
  $handonJson = ($hd | ConvertTo-Json -Compress -Depth 4)
  if ($hd.Count -eq 1) { $handonJson = "[$handonJson]" }

  $signature = "$hanwooJson|$handonJson"
  $nowMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()

  if (Test-Path $StateFile) {
    try {
      $prev = Get-Content $StateFile -Raw -Encoding UTF8 | ConvertFrom-Json
      if ($prev.signature -eq $signature -and ($nowMs - [int64]$prev.uploadedAt) -lt 3600000) {
        Write-SyncLog "NO_CHANGE: hw=$($hw.Count) hd=$($hd.Count)"
        Write-Output "NO_CHANGE: hw=$($hw.Count) hd=$($hd.Count)"
        exit 0
      }
    } catch {}
  }

  $firestoreBody = @{
    fields = @{
      fetchedAt  = @{ integerValue = [string]$nowMs }
      hanwooJson = @{ stringValue = $hanwooJson }
      handonJson = @{ stringValue = $handonJson }
      source     = @{ stringValue = 'company-pc' }
    }
  } | ConvertTo-Json -Depth 6 -Compress

  $utf8Bytes = [System.Text.Encoding]::UTF8.GetBytes($firestoreBody)
  $null = Invoke-RestMethod -Uri $FirestoreDocUrl -Method Patch -Body $utf8Bytes -ContentType 'application/json; charset=utf-8' -TimeoutSec 15

  @{
    signature  = $signature
    uploadedAt = $nowMs
  } | ConvertTo-Json -Compress | Set-Content -Path $StateFile -Encoding UTF8

  Write-SyncLog "SYNC_OK: hw=$($hw.Count) hd=$($hd.Count)"
  Write-Output "SYNC_OK: hw=$($hw.Count) hd=$($hd.Count)"
} catch {
  $errMsg = $_.Exception.Message
  Write-SyncLog "ERROR: $errMsg"
  Write-Error $errMsg
  exit 1
}

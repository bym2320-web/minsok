# 회사 PC 전용: minsokmeat.com/shopin/ 냉동 한우·한돈 재고를 읽어 Firestore(frozenInventory/shopStock)에 동기화
# - 재고 변동이 있을 때만(또는 1시간 경과 시) 업로드해 Firebase 쓰기를 최소화합니다.
# - 별도 프로그램 설치 없이 Windows 기본 PowerShell로 동작합니다.

$ErrorActionPreference = 'Stop'

$ShopUrl = 'https://minsokmeat.com/shopin/delivery_list_2.php'
$FirestoreDocUrl = 'https://firestore.googleapis.com/v1/projects/minsok-d0af1/databases/(default)/documents/frozenInventory/shopStock'
$StateFile = Join-Path $PSScriptRoot '.shop_sync_state.json'

function Parse-FrozenStock {
  $wc = New-Object System.Net.WebClient
  $wc.Headers.Add('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36')
  $raw = $wc.DownloadData($ShopUrl)
  $html = [System.Text.Encoding]::GetEncoding('euc-kr').GetString($raw)

  $parts = [regex]::Split($html, '(?=<span[^>]*>\s*민속\s*친한[우돈]\s*-\s*냉[장동]\s*</span>)', 'IgnoreCase')
  $hw = @()
  $hd = @()

  foreach ($p in $parts) {
    if ($p -match '<span[^>]*>\s*민속\s*친한([우돈])\s*-\s*냉동\s*</span>') {
      $kind = $Matches[1]
      $tds = [regex]::Matches($p, '<td\b[^>]*>([\s\S]*?)</td>', 'IgnoreCase') |
        ForEach-Object { ($_.Groups[1].Value -replace '<[^>]+>', '' -replace '&nbsp;', ' ' -replace '\s+', ' ').Trim() } |
        Where-Object { $_ -ne '' -and $_ -ne '상품명' -and $_ -ne '재고' -and $_ -notmatch '^민속\s*친한[우돈]\s*-\s*냉[장동]$' }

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
      if ($kind -eq '우') { $hw = $arr } else { $hd = $arr }
    }
  }

  return [PSCustomObject]@{
    hanwoo = $hw
    handon = $hd
  }
}

$parsed = Parse-FrozenStock
if ($parsed.hanwoo.Count -eq 0 -and $parsed.handon.Count -eq 0) {
  Write-Output 'SKIP: 파싱된 재고 항목이 0건이라 업로드를 건너뜁니다.'
  exit 0
}

$hanwooJson = ($parsed.hanwoo | ConvertTo-Json -Compress -Depth 4)
if ($parsed.hanwoo.Count -eq 1) { $hanwooJson = "[$hanwooJson]" }
$handonJson = ($parsed.handon | ConvertTo-Json -Compress -Depth 4)
if ($parsed.handon.Count -eq 1) { $handonJson = "[$handonJson]" }

$signature = "$hanwooJson|$handonJson"
$nowMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()

# 이전 업로드와 동일하고 1시간 이내라면 Firebase 쓰기 절약을 위해 건너뜀
if (Test-Path $StateFile) {
  try {
    $prev = Get-Content $StateFile -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($prev.signature -eq $signature -and ($nowMs - [int64]$prev.uploadedAt) -lt 3600000) {
      Write-Output "NO_CHANGE: 재고 변동 없음 (한우 $($parsed.hanwoo.Count)건 / 한돈 $($parsed.handon.Count)건)"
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
$res = Invoke-RestMethod -Uri $FirestoreDocUrl -Method Patch -Body $utf8Bytes -ContentType 'application/json; charset=utf-8' -TimeoutSec 15

@{
  signature  = $signature
  uploadedAt = $nowMs
} | ConvertTo-Json -Compress | Set-Content -Path $StateFile -Encoding UTF8

Write-Output "SYNC_OK: 한우 $($parsed.hanwoo.Count)건 / 한돈 $($parsed.handon.Count)건 업로드 완료"

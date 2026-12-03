# Company PC auto-sync:
#   1) minsokmeat.com/shopin (frozen hanwoo/handon + chilled handon)
#   2) local Excel inventory file (chilled handon sheets: pork belly/neck + butcher cuts)
# -> Firestore document: frozenInventory/shopStock
# Pure ASCII script (Unicode escapes only) so Windows PowerShell 5.1 Task Scheduler never breaks on CP949/UTF-8.

$ErrorActionPreference = 'Stop'

$ShopUrl = 'https://minsokmeat.com/shopin/delivery_list_2.php'
$FirestoreDocUrl = 'https://firestore.googleapis.com/v1/projects/minsok-d0af1/databases/(default)/documents/frozenInventory/shopStock'
$StateFile = Join-Path $PSScriptRoot '.shop_sync_state.json'
$LogFile = Join-Path $PSScriptRoot '.shop_sync_last.log'
$CustomExcelPathFile = Join-Path $PSScriptRoot '.chilled_excel_path.txt'

# Default Excel filename: "\uC7AC\uACE0.xlsx"
$DefaultExcelName = "$([char]0xC7AC)$([char]0xACE0).xlsx"
$ExcelPath = Join-Path $PSScriptRoot $DefaultExcelName
if (Test-Path $CustomExcelPathFile) {
  $custom = (Get-Content -Path $CustomExcelPathFile -Encoding UTF8 -Raw).Trim()
  if ($custom) { $ExcelPath = $custom }
}

# Unicode literals (ASCII-safe):
# Minsok=\uBBFC\uC18D, Chinhan=\uCE5C\uD55C, Woo=\uC6B0, Don=\uB3C8, Naeng=\uB0C9, Jang=\uC7A5, Dong=\uB3D9
$SplitPattern = '(?=<span[^>]*>\s*\uBBFC\uC18D\s*\uCE5C\uD55C[\uC6B0\uB3C8]\s*-\s*\uB0C9[\uC7A5\uB3D9]\s*</span>)'
$HeaderPattern = '<span[^>]*>\s*\uBBFC\uC18D\s*\uCE5C\uD55C([\uC6B0\uB3C8])\s*-\s*\uB0C9([\uC7A5\uB3D9])\s*</span>'
$SectionTitlePattern = '^\uBBFC\uC18D\s*\uCE5C\uD55C[\uC6B0\uB3C8]\s*-\s*\uB0C9[\uC7A5\uB3D9]$'
$WordProduct = "$([char]0xC0C1)$([char]0xD488)$([char]0xBA85)"
$WordStock = "$([char]0xC7AC)$([char]0xACE0)"
$WordSum = "$([char]0xD569)$([char]0xACC4)"
$WordMoksim = "$([char]0xBAA9)$([char]0xC2EC)"
$WordJeongyuk = "$([char]0xC815)$([char]0xC721)"
$CharWoo = [string][char]0xC6B0
$CharDong = [string][char]0xB3D9
$CharJang = [string][char]0xC7A5

function Write-SyncLog($msg) {
  $ts = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
  "$ts $msg" | Set-Content -Path $LogFile -Encoding UTF8
}

function Convert-ArrayToJson($arr) {
  if ($null -eq $arr -or $arr.Count -eq 0) { return '[]' }
  $json = ($arr | ConvertTo-Json -Compress -Depth 4)
  if ($arr.Count -eq 1) { return "[$json]" }
  return $json
}

function Read-ChilledExcelStock($path) {
  Add-Type -AssemblyName System.IO.Compression

  $lastErr = $null
  for ($attempt = 1; $attempt -le 2; $attempt++) {
    $fs = $null
    $zip = $null
    try {
      $fi = Get-Item -LiteralPath $path -ErrorAction Stop
      $mtimeMs = [DateTimeOffset]$fi.LastWriteTimeUtc
      $mtimeUnix = $mtimeMs.ToUnixTimeMilliseconds()

      $fs = New-Object IO.FileStream($path, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
      $zip = New-Object IO.Compression.ZipArchive($fs, [IO.Compression.ZipArchiveMode]::Read)

      # Shared strings table
      $ss = @()
      $ssEntry = $zip.GetEntry('xl/sharedStrings.xml')
      if ($null -ne $ssEntry) {
        $sr = New-Object IO.StreamReader($ssEntry.Open(), [System.Text.Encoding]::UTF8)
        $ssXml = [xml]$sr.ReadToEnd()
        $sr.Close()
        if ($null -ne $ssXml.sst.si) {
          $ss = @($ssXml.sst.si | ForEach-Object { $_.InnerText })
        }
      }

      # Workbook sheet name -> xml path map
      $wbSr = New-Object IO.StreamReader($zip.GetEntry('xl/workbook.xml').Open(), [System.Text.Encoding]::UTF8)
      $wbXml = [xml]$wbSr.ReadToEnd()
      $wbSr.Close()

      $relsSr = New-Object IO.StreamReader($zip.GetEntry('xl/_rels/workbook.xml.rels').Open(), [System.Text.Encoding]::UTF8)
      $relsXml = [xml]$relsSr.ReadToEnd()
      $relsSr.Close()

      $relMap = @{}
      foreach ($rel in $relsXml.Relationships.Relationship) {
        $relMap[$rel.Id] = $rel.Target
      }

      $targetSheets = @()
      $allSheets = @()
      foreach ($s in $wbXml.workbook.sheets.sheet) {
        $rid = $s.GetAttribute('id', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships')
        $tgt = $relMap[$rid]
        if (-not $tgt) { continue }
        $fullTgt = if ($tgt.StartsWith('xl/')) { $tgt } else { "xl/$($tgt.TrimStart('/'))" }
        $info = [PSCustomObject]@{ name = [string]$s.name; path = $fullTgt }
        $allSheets += $info
        if ($info.name.Contains($WordMoksim) -or $info.name.Contains($WordJeongyuk)) {
          $targetSheets += $info
        }
      }
      if ($targetSheets.Count -eq 0 -and $allSheets.Count -ge 2) {
        $targetSheets = @($allSheets[0], $allSheets[1])
      }

      $cols = @('A','B','C','D','E','F','G','H','I','J','K','L','M','N','O','P','Q','R','S','T','U','V','W','X','Y','Z')
      $blockCols = @('A','E','I','M','Q','U')
      $items = @()

      foreach ($sheetInfo in $targetSheets) {
        $entry = $zip.GetEntry($sheetInfo.path)
        if ($null -eq $entry) { continue }
        $sr = New-Object IO.StreamReader($entry.Open(), [System.Text.Encoding]::UTF8)
        $sx = [xml]$sr.ReadToEnd()
        $sr.Close()

        # Build sparse grid: $grid["COL:ROW"] = string value
        $grid = @{}
        $maxRow = 0
        foreach ($row in $sx.worksheet.sheetData.row) {
          $rNum = [int]$row.r
          if ($rNum -gt $maxRow) { $maxRow = $rNum }
          foreach ($c in $row.c) {
            $ref = [string]$c.r
            if ($ref -match '^([A-Z]+)(\d+)$') {
              $colName = $Matches[1]
              $val = ''
              if ($c.t -eq 's' -and $null -ne $c.v) {
                $idx = [int]$c.v
                if ($idx -ge 0 -and $idx -lt $ss.Count) { $val = [string]$ss[$idx] }
              } elseif ($c.t -eq 'inlineStr' -and $null -ne $c.is) {
                $val = [string]$c.is.InnerText
              } elseif ($null -ne $c.v) {
                $val = [string]$c.v
              }
              $val = $val.Trim()
              if ($val -ne '') {
                $grid["$colName`:$rNum"] = $val
              }
            }
          }
        }

        # For each 4-column block (A,E,I,M,Q,U), find each sum row and its matching product title above it
        foreach ($bCol in $blockCols) {
          $ci = [Array]::IndexOf($cols, $bCol)
          $boxCol = $cols[$ci + 2]
          $sumRows = @()
          for ($r = 1; $r -le $maxRow; $r++) {
            if ($grid["$bCol`:$r"] -eq $WordSum) {
              $sumRows += $r
            }
          }

          $prevSum = 0
          foreach ($srRow in $sumRows) {
            $titleRow = 0
            $titleText = ''
            for ($scan = $prevSum + 1; $scan -lt $srRow; $scan++) {
              $cand = $grid["$bCol`:$scan"]
              if ($cand -and $cand -ne $WordSum) {
                $titleRow = $scan
                $titleText = $cand
                break
              }
            }

            if ($titleText) {
              $rawBox = $grid["$boxCol`:$srRow"]
              $qty = 0.0
              if ($rawBox -match '^-?\d+(?:\.\d+)?$') {
                $qty = [Math]::Round([double]$rawBox, 2)
              } else {
                # Fallback: sum numeric cells in box column inside this block if cached formula value is absent
                $acc = 0.0
                for ($k = $titleRow + 1; $k -lt $srRow; $k++) {
                  $cellVal = $grid["$boxCol`:$k"]
                  if ($cellVal -match '^-?\d+(?:\.\d+)?$') {
                    $acc += [double]$cellVal
                  }
                }
                $qty = [Math]::Round($acc, 2)
              }

              $items += [PSCustomObject]@{
                sheet = $sheetInfo.name
                name  = $titleText
                qty   = $qty
              }
            }
            $prevSum = $srRow
          }
        }
      }

      return [PSCustomObject]@{
        ok      = $true
        mtimeMs = $mtimeUnix
        items   = $items
      }
    } catch {
      $lastErr = $_.Exception.Message
      Start-Sleep -Milliseconds 400
    } finally {
      if ($null -ne $zip) { $zip.Dispose() }
      if ($null -ne $fs) { $fs.Dispose() }
    }
  }

  return [PSCustomObject]@{
    ok      = $false
    error   = $lastErr
    mtimeMs = 0
    items   = @()
  }
}

try {
  # Load previous state (used as fallback if Excel is temporarily mid-save)
  $prevState = $null
  if (Test-Path $StateFile) {
    try {
      $prevState = Get-Content -Path $StateFile -Encoding UTF8 -Raw | ConvertFrom-Json
    } catch {}
  }

  # 1. Fetch shop stock (frozen hanwoo, frozen handon, chilled handon)
  $wc = New-Object System.Net.WebClient
  $wc.Headers.Add('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36')
  $raw = $wc.DownloadData($ShopUrl)
  $html = [System.Text.Encoding]::GetEncoding('euc-kr').GetString($raw)

  $parts = [regex]::Split($html, $SplitPattern, 'IgnoreCase')
  $hw = @()
  $hd = @()
  $chilledShop = @()

  foreach ($p in $parts) {
    if ($p -match $HeaderPattern) {
      $kind = $Matches[1]
      $temp = $Matches[2]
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

      if ($temp -eq $CharDong) {
        if ($kind -eq $CharWoo) { $hw = $arr } else { $hd = $arr }
      } elseif ($temp -eq $CharJang -and $kind -ne $CharWoo) {
        $chilledShop = $arr
      }
    }
  }

  if ($hw.Count -eq 0 -and $hd.Count -eq 0 -and $chilledShop.Count -eq 0) {
    Write-SyncLog 'SKIP: 0 shop items parsed'
    Write-Output 'SKIP: 0 shop items parsed'
    exit 0
  }

  # 2. Read local Excel chilled stock (never aborts frozen sync if Excel is missing or temporarily mid-save)
  $chilledExcelJson = '[]'
  $chilledExcelMtime = 0
  $excelCount = 0
  $excelNote = 'none'

  if (Test-Path -LiteralPath $ExcelPath) {
    $excelRes = Read-ChilledExcelStock $ExcelPath
    if ($excelRes.ok -and $excelRes.items.Count -gt 0) {
      $chilledExcelJson = Convert-ArrayToJson $excelRes.items
      $chilledExcelMtime = $excelRes.mtimeMs
      $excelCount = $excelRes.items.Count
      $excelNote = "ok($excelCount)"
    } elseif ($null -ne $prevState -and $prevState.chilledExcelJson) {
      $chilledExcelJson = [string]$prevState.chilledExcelJson
      $chilledExcelMtime = [long]$prevState.chilledExcelMtime
      $excelNote = "fallback($($excelRes.error))"
    } else {
      $excelNote = "err($($excelRes.error))"
    }
  } elseif ($null -ne $prevState -and $prevState.chilledExcelJson) {
    $chilledExcelJson = [string]$prevState.chilledExcelJson
    $chilledExcelMtime = [long]$prevState.chilledExcelMtime
    $excelNote = 'missing-fallback'
  }

  $hanwooJson = Convert-ArrayToJson $hw
  $handonJson = Convert-ArrayToJson $hd
  $chilledShopJson = Convert-ArrayToJson $chilledShop

  $nowMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()

  $firestoreBody = @{
    fields = @{
      fetchedAt         = @{ integerValue = [string]$nowMs }
      hanwooJson        = @{ stringValue = $hanwooJson }
      handonJson        = @{ stringValue = $handonJson }
      chilledShopJson   = @{ stringValue = $chilledShopJson }
      chilledExcelJson  = @{ stringValue = $chilledExcelJson }
      chilledExcelMtime = @{ integerValue = [string]$chilledExcelMtime }
      source            = @{ stringValue = 'company-pc' }
    }
  } | ConvertTo-Json -Depth 6 -Compress

  $utf8Bytes = [System.Text.Encoding]::UTF8.GetBytes($firestoreBody)
  $null = Invoke-RestMethod -Uri $FirestoreDocUrl -Method Patch -Body $utf8Bytes -ContentType 'application/json; charset=utf-8' -TimeoutSec 15

  @{
    uploadedAt        = $nowMs
    chilledExcelJson  = $chilledExcelJson
    chilledExcelMtime = $chilledExcelMtime
  } | ConvertTo-Json -Compress | Set-Content -Path $StateFile -Encoding UTF8

  Write-SyncLog "SYNC_OK: hw=$($hw.Count) hd=$($hd.Count) chShop=$($chilledShop.Count) chExcel=$excelNote"
  Write-Output "SYNC_OK: hw=$($hw.Count) hd=$($hd.Count) chShop=$($chilledShop.Count) chExcel=$excelNote"
} catch {
  $errMsg = $_.Exception.Message
  Write-SyncLog "ERROR: $errMsg"
  Write-Error $errMsg
  exit 1
}

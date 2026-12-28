# 민속 앱 매일 자동 전체 백업 스크립트 (제미나이 토큰 0 · 로컬 PC 전용)
# - d:\ai\minsok 전체 파일(api, 스크립트, 메모 등) + Firestore DB 전체(JSON)를 _backup_YYYY-MM-DD_full 폴더로 백업
# - 최근 7일치 백업만 보관하고 오래된 자동 백업은 자동 정리하여 디스크 용량 절약

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$sourceDir = 'd:\ai\minsok'
$keepDays = 7
$todayStr = Get-Date -Format 'yyyy-MM-dd'
$nowStr = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
$logFile = Join-Path $sourceDir '.backup_daily_last.log'
$keyFile = Join-Path $sourceDir '.minsok_internal_key'
$backupApiBase = 'https://minsok.vercel.app/api/db-backup'
$targetDir = Join-Path $sourceDir ("_backup_{0}_full" -f $todayStr)
$tempDir = Join-Path $sourceDir ("_backup_{0}_full_tmp" -f $todayStr)

function Parse-JsonSafe($jsonText) {
  Add-Type -AssemblyName System.Web.Extensions
  $ser = New-Object System.Web.Script.Serialization.JavaScriptSerializer
  $ser.MaxJsonLength = [int]::MaxValue
  return $ser.DeserializeObject($jsonText)
}

function Invoke-ApiJsonText($uri, $headers, $timeoutSec) {
  $req = [System.Net.HttpWebRequest]::Create($uri)
  $req.Method = 'GET'
  $req.Timeout = $timeoutSec * 1000
  $req.ReadWriteTimeout = $timeoutSec * 1000
  foreach ($k in $headers.Keys) {
    $req.Headers.Add($k, [string]$headers[$k])
  }
  $resp = $req.GetResponse()
  try {
    $stream = $resp.GetResponseStream()
    $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::UTF8)
    try {
      return $reader.ReadToEnd()
    } finally {
      $reader.Close()
    }
  } finally {
    $resp.Close()
  }
}

function Invoke-FirestoreBackup($destDir, $internalKey) {
  $dbDir = Join-Path $destDir 'firestore'
  New-Item -ItemType Directory -Path $dbDir -Force | Out-Null
  $headers = @{ 'x-minsok-key' = $internalKey }

  $listRaw = Invoke-ApiJsonText -uri ($backupApiBase + '?action=list') -headers $headers -timeoutSec 30
  $listRes = Parse-JsonSafe $listRaw
  if (-not $listRes -or -not $listRes['ok']) {
    throw 'db-backup list failed'
  }

  $manifest = @{
    backedUpAt = (Get-Date -Format 'o')
    collections = @{}
    totalDocs = 0
    totalFiles = 0
  }

  foreach ($col in $listRes['collections']) {
    $cursor = ''
    $pageCount = 0
    $colDocsTotal = 0

    while ($true) {
      $pageCount++
      if ($pageCount -gt 500) { throw ("Pagination overflow on " + $col) }
      $uri = $backupApiBase + '?collection=' + [uri]::EscapeDataString($col)
      if ($cursor) {
        $uri += '&cursor=' + [uri]::EscapeDataString($cursor)
      }
      $pageRaw = Invoke-ApiJsonText -uri $uri -headers $headers -timeoutSec 45
      $page = Parse-JsonSafe $pageRaw
      if (-not $page -or -not $page['ok']) {
        throw ("db-backup failed on " + $col)
      }

      $hasMore = [bool]$page['hasMore']
      $nextCursor = if ($page['nextCursor']) { [string]$page['nextCursor'] } else { '' }
      $docCount = [int]$page['count']
      $colDocsTotal += $docCount

      $fileName = if ($pageCount -eq 1 -and -not $hasMore) {
        $col + '.json'
      } else {
        ("{0}_p{1:D3}.json" -f $col, $pageCount)
      }
      $colFile = Join-Path $dbDir $fileName
      [System.IO.File]::WriteAllText($colFile, $pageRaw, (New-Object System.Text.UTF8Encoding($false)))
      $manifest.totalFiles++

      if ($hasMore -and $nextCursor) {
        $cursor = $nextCursor
      } else {
        break
      }
    }

    $manifest.collections[$col] = $colDocsTotal
    $manifest.totalDocs += $colDocsTotal
  }

  $manifestFile = Join-Path $dbDir '_manifest.json'
  $manifestJson = $manifest | ConvertTo-Json -Depth 10
  [System.IO.File]::WriteAllText($manifestFile, $manifestJson, (New-Object System.Text.UTF8Encoding($false)))
  return $manifest
}

try {
  if (Test-Path -LiteralPath $tempDir) {
    Remove-Item -LiteralPath $tempDir -Recurse -Force
  }
  New-Item -ItemType Directory -Path $tempDir -Force | Out-Null

  Get-ChildItem -LiteralPath $sourceDir -Force | Where-Object {
    $_.Name -ne '.git' -and
    $_.Name -notlike '_backup*' -and
    $_.Name -ne 'node_modules' -and
    $_.Name -notlike '~$*' -and
    $_.Name -ne '.backup_daily_last.log' -and
    $_.Name -ne '.minsok_internal_key' -and
    $_.Name -notlike '.env*'
  } | ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $tempDir $_.Name) -Recurse -Force
  }

  # Firestore DB 전체 자동 백업 (.minsok_internal_key 존재 시)
  $dbStatus = 'db=SKIP_NO_KEY'
  if (Test-Path -LiteralPath $keyFile) {
    $internalKey = (Get-Content -LiteralPath $keyFile -Encoding UTF8 -Raw).Trim()
    if ($internalKey) {
      try {
        $dbManifest = Invoke-FirestoreBackup -destDir $tempDir -internalKey $internalKey
        $dbStatus = ("db=OK(cols={0},docs={1})" -f $dbManifest.collections.Count, $dbManifest.totalDocs)
      } catch {
        $dbStatus = ("db=WARN({0})" -f $_.Exception.Message)
      }
    }
  }

  if (Test-Path -LiteralPath $targetDir) {
    Remove-Item -LiteralPath $targetDir -Recurse -Force
  }
  Move-Item -LiteralPath $tempDir -Destination $targetDir

  # 최근 N일치 자동 백업만 유지 (오래된 _backup_YYYY-MM-DD_full 자동 정리)
  $allDailyBackups = Get-ChildItem -LiteralPath $sourceDir -Directory | Where-Object {
    $_.Name -match '^_backup_\d{4}-\d{2}-\d{2}_full$'
  } | Sort-Object Name -Descending

  $removedCount = 0
  if ($allDailyBackups.Count -gt $keepDays) {
    $toDelete = $allDailyBackups | Select-Object -Skip $keepDays
    foreach ($oldDir in $toDelete) {
      Remove-Item -LiteralPath $oldDir.FullName -Recurse -Force
      $removedCount++
    }
  }

  $fileCount = (Get-ChildItem -LiteralPath $targetDir -Recurse -File).Count
  $summary = "[$nowStr] BACKUP_OK target=$targetDir files=$fileCount $dbStatus kept=$([Math]::Min($allDailyBackups.Count, $keepDays)) pruned=$removedCount"
  Set-Content -LiteralPath $logFile -Value $summary -Encoding UTF8
  Write-Output $summary
} catch {
  if (Test-Path -LiteralPath $tempDir) {
    Remove-Item -LiteralPath $tempDir -Recurse -Force -ErrorAction SilentlyContinue
  }
  $errMsg = "[$nowStr] BACKUP_ERROR $($_.Exception.Message)"
  Set-Content -LiteralPath $logFile -Value $errMsg -Encoding UTF8
  Write-Error $errMsg
  exit 1
}

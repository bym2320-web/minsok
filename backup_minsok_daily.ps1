# 민속 앱 매일 자동 전체 백업 스크립트 (제미나이 토큰 0 · 로컬 PC 전용)
# - d:\ai\minsok 전체 파일(api, 스크립트, 메모 등)을 _backup_YYYY-MM-DD_full 폴더로 백업
# - 최근 7일치 백업만 보관하고 오래된 자동 백업은 자동 정리하여 디스크 용량 절약

$ErrorActionPreference = 'Stop'

$sourceDir = 'd:\ai\minsok'
$keepDays = 7
$todayStr = Get-Date -Format 'yyyy-MM-dd'
$nowStr = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
$logFile = Join-Path $sourceDir '.backup_daily_last.log'
$targetDir = Join-Path $sourceDir ("_backup_{0}_full" -f $todayStr)
$tempDir = Join-Path $sourceDir ("_backup_{0}_full_tmp" -f $todayStr)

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
    $_.Name -ne '.backup_daily_last.log'
  } | ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $tempDir $_.Name) -Recurse -Force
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
  $summary = "[$nowStr] BACKUP_OK target=$targetDir files=$fileCount kept=$([Math]::Min($allDailyBackups.Count, $keepDays)) pruned=$removedCount"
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

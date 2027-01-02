# diary-batch 자동 실행 등록 (Windows 작업 스케줄러) — 창 없이 돈다
#
#   powershell -ExecutionPolicy Bypass -File scripts\diary\install-windows.ps1              # 둘 다
#   powershell -ExecutionPolicy Bypass -File scripts\diary\install-windows.ps1 -WatchOnly   # 주문 감시만(밤 점검 예약은 그대로)
#   (지우기: Unregister-ScheduledTask -TaskName "yuai-diary-watch" -Confirm:$false)
#
# - yuai-diary-watch: 주문 감시. 1분마다 켜져 있는지 보고, 꺼져 있으면 켠다(한 시간마다 스스로 끝나 새 코드로 다시 켜짐).
# - yuai-diary-batch: 밤 점검 21:00(화·목 23:00). 놓친 주문·입력 요청 재발송·오래된 파일 정리.
# - 로그인한 사용자 권한으로 돈다 — 컴퓨터를 다시 켜면 로그인해야 시작한다.
# - 기록: %USERPROFILE%\diary-batch\logs\YYYY-MM-DD.log, 감시가 살아 있는지는 diary-batch\watch.alive 의 시각

param([switch]$WatchOnly)
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$node = (Get-Command node.exe).Source
New-Item -ItemType Directory -Force (Join-Path $env:USERPROFILE 'diary-batch\logs') | Out-Null

function New-DiaryAction([string]$Command) {
  New-ScheduledTaskAction -Execute 'conhost.exe' -Argument "--headless `"$node`" --import tsx scripts/diary-batch.ts $Command" -WorkingDirectory $repo
}
$common = @{ StartWhenAvailable = $true; AllowStartIfOnBatteries = $true; DontStopIfGoingOnBatteries = $true; MultipleInstances = 'IgnoreNew'; ExecutionTimeLimit = (New-TimeSpan -Hours 3) }

$every = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName 'yuai-diary-watch' -Action (New-DiaryAction 'watch') -Trigger $every -Settings (New-ScheduledTaskSettingsSet @common) `
  -Description '유아이 주문 감시 — 새 주문을 바로 제작·발송 (diary-batch watch)' -Force | Out-Null
Write-Host "등록 완료: 주문 감시(yuai-diary-watch) — $repo"

if (-not $WatchOnly) {
  # 화·목은 OWNER 수업이 있어 밤 10시 이후 귀가 → 23:00 (2026-12-22)
  $night = @(
    (New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday, Wednesday, Friday, Saturday, Sunday -At '21:00'),
    (New-ScheduledTaskTrigger -Weekly -DaysOfWeek Tuesday, Thursday -At '23:00')
  )
  Register-ScheduledTask -TaskName 'yuai-diary-batch' -Action (New-DiaryAction 'run') -Trigger $night -Settings (New-ScheduledTaskSettingsSet @common -WakeToRun) `
    -Description '유아이 운세 다이어리 밤 점검 (diary-batch run)' -Force | Out-Null
  Write-Host '등록 완료: 밤 점검(yuai-diary-batch) 매일 21:00(화·목 23:00)'
}

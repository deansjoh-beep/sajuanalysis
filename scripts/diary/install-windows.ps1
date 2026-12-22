# diary-batch 매일 21:00(화·목은 23:00) 자동 실행 등록 (Windows 작업 스케줄러)
#
#   powershell -ExecutionPolicy Bypass -File scripts\diary\install-windows.ps1
#   (지우기: Unregister-ScheduledTask -TaskName "yuai-diary-batch" -Confirm:$false)
#
# - 놓친 실행(노트북이 꺼져 있었음)은 켜진 뒤 바로 실행한다(StartWhenAvailable).
# - 로그인한 사용자 권한으로 돈다. 노트북이 잠자기 상태면 깨워서 실행한다(WakeToRun).
# - 실행 기록: %USERPROFILE%\diary-batch\logs\YYYY-MM-DD.log (npm 출력 전체는 scheduler.log)
# - cmd /c 는 명령이 따옴표로 시작하면 맨 앞·뒤 따옴표를 지운다 → 명령 전체를 따옴표로 한 번 더 감싼다
#   ("C:\Program Files\..." 경로가 깨지지 않게).

$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$npm = (Get-Command npm.cmd).Source

$action = New-ScheduledTaskAction -Execute 'cmd.exe' `
  -Argument "/c `"`"$npm`" run diary-batch -- run >> `"%USERPROFILE%\diary-batch\logs\scheduler.log`" 2>&1`"" `
  -WorkingDirectory $repo
# 화·목은 OWNER 수업이 있어 밤 10시 이후 귀가 → 23:00 (2026-12-22)
$trigger = @(
  (New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday, Wednesday, Friday, Saturday, Sunday -At '21:00'),
  (New-ScheduledTaskTrigger -Weekly -DaysOfWeek Tuesday, Thursday -At '23:00')
)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -WakeToRun -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit (New-TimeSpan -Hours 3) -MultipleInstances IgnoreNew

New-Item -ItemType Directory -Force (Join-Path $env:USERPROFILE 'diary-batch\logs') | Out-Null
Register-ScheduledTask -TaskName 'yuai-diary-batch' -Action $action -Trigger $trigger -Settings $settings `
  -Description '유아이 운세 다이어리 밤 배치 (diary-batch run)' -Force | Out-Null

Write-Host "등록 완료: 매일 21:00(화·목 23:00) — $repo 에서 npm run diary-batch -- run"
Write-Host "지금 한 번 돌려 보기: Start-ScheduledTask -TaskName yuai-diary-batch"

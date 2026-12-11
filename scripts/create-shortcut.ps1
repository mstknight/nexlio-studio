$wsh = New-Object -ComObject WScript.Shell
$desktop = [System.Environment]::GetFolderPath('Desktop')
$appDir = (Resolve-Path "$PSScriptRoot\..").Path
$electronExe = Join-Path $appDir 'node_modules\electron\dist\electron.exe'
$iconPath = Join-Path $appDir 'public\icon.ico'

$desktopLnk = Join-Path $desktop 'Nexlio Studio.lnk'
$shortcut = $wsh.CreateShortcut($desktopLnk)
$shortcut.TargetPath = $electronExe
$shortcut.Arguments = '.'
$shortcut.WorkingDirectory = $appDir
if (Test-Path -LiteralPath $iconPath) { $shortcut.IconLocation = "$iconPath,0" } else { $shortcut.IconLocation = "$electronExe,0" }
$shortcut.Description = 'Nexlio Studio - 本地 Agent 工作台'
$shortcut.Save()

Write-Host "已成功在桌面创建快捷方式: $desktopLnk"

Set shell = CreateObject("WScript.Shell")
shell.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""d:\ai\minsok\backup_minsok_daily.ps1""", 0, False

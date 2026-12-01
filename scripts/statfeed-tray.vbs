' statfeed-tray.vbs — starts the tray supervisor WITHOUT a console window.
' Same reason as statfeed-hidden.vbs: on Windows 11 PowerShell's -WindowStyle Hidden
' still flashes a window. Locates the sibling .ps1 by itself, so moving or
' copying the scripts folder (dev repo or install folder) does not break it.
Option Explicit
Dim shell, here
here = Left(WScript.ScriptFullName, InStrRev(WScript.ScriptFullName, "\"))
Set shell = CreateObject("WScript.Shell")
shell.Run "powershell -NoProfile -ExecutionPolicy Bypass -File """ & here & "statfeed-tray.ps1""", 0, False

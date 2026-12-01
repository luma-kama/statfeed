' statfeed-hidden.vbs — starts the Statfeed server WITHOUT a window.
' Reason: on Windows 11, Windows Terminal (the default console) ignores PowerShell's
' -WindowStyle Hidden and shows the window anyway. wscript.Run
' with intWindowStyle=0 (SW_HIDE) does not allocate a visible console. Locates the sibling
' .cmd by itself, so moving the scripts folder does not break it.
Option Explicit
Dim shell, here
here = Left(WScript.ScriptFullName, InStrRev(WScript.ScriptFullName, "\"))
Set shell = CreateObject("WScript.Shell")
shell.Run "cmd /c """ & here & "statfeed-start.cmd""", 0, False

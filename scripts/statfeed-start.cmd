@echo off
REM Starts the Statfeed server. Called by the "Statfeed" scheduled task (logon) and usable by hand.
setlocal
cd /d "%~dp0.."
REM ponytail: log overwritten on every boot (no rotation); the real data goes to SQLite.
REM The log HAS to live in the same data folder the server uses: it is the file the health checks
REM read and that the tray opens from its menu. While this .cmd hardcoded "data" and the readers
REM already honored STATFEED_DATA_DIR, an instance with its own folder watched a file nobody wrote --
REM and an empty log passes for "server with no errors". Without the variable (the usual case) this
REM is still exactly "data\server.log", byte for byte as it always was.
set "LOG_DIR=%STATFEED_DATA_DIR%"
if not defined LOG_DIR set "LOG_DIR=data"
REM The folder HAS to exist before the redirect: ">" fails if the directory does not exist, and
REM when it fails npm start never even runs -- a server that never starts because of the LOG.
REM Before this, the folder was created by the server itself (index.ts), after it was already up.
if not exist "%LOG_DIR%" mkdir "%LOG_DIR%"
npm start > "%LOG_DIR%\server.log" 2>&1

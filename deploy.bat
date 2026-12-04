@echo off
powershell -ExecutionPolicy Bypass -File "%~dp0web\scripts\prepare-cpanel-deploy.ps1" %*
if %ERRORLEVEL% NEQ 0 (
    echo.
    echo [GAGAL] Proses build/pack gagal dengan kode %ERRORLEVEL%.
    pause
    exit /b %ERRORLEVEL%
)
echo.
echo Selesai! File siap upload: web\deploy-domainesia.zip

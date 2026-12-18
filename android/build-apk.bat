@echo off
rem Build file APK roi chep vao server\public\download de dien thoai tai ve qua trang goi mon.
cd /d "%~dp0"
call gradlew.bat assembleDebug
if errorlevel 1 exit /b 1
if not exist "..\server\public\download" mkdir "..\server\public\download"
copy /Y "app\build\outputs\apk\debug\app-debug.apk" "..\server\public\download\pho-co-truyen.apk" >nul
echo.
echo Xong! Tren dien thoai, mo trang goi mon va bam "Tai app Android"
echo (hoac vao thang dia-chi-server/download/pho-co-truyen.apk), roi cai dat.
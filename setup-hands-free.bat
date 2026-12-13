@echo off
chcp 65001 >nul
set "F=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\hackey-start.bat"
set "C=C:\Program Files\Google\Chrome\Application\chrome.exe"
if not exist "%C%" set "C=C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"
if not exist "%C%" set "C=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
if not exist "%C%" echo Chrome not found. Install Chrome and run this again. & pause & exit /b

>"%F%" echo @echo off
>>"%F%" echo chcp 65001 ^>nul

where npm >nul 2>&1 || goto browser
cd /d "%~dp0"
if not exist node_modules call npm install
>>"%F%" echo start "Hackey server" /min /d "%~dp0." cmd /c npm run dev -- -H 127.0.0.1

:browser
>>"%F%" echo start "" "%C%" --app=https://hackey07.vercel.app --autoplay-policy=no-user-gesture-required

echo Done. Hackey will start when you sign in to Windows.
call "%F%"
pause

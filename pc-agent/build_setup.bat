@echo off
setlocal
cd /d "%~dp0"

echo ========================================================
echo   LegionLink PC Agent - Build Windows Setup Installer
echo ========================================================
echo.

if not exist ".venv\Scripts\pyinstaller.exe" (
    echo [1/3] Building LegionLink.exe via build_exe.bat...
    call build_exe.bat
) else (
    echo [1/3] Rebuilding LegionLink.exe via PyInstaller...
    .venv\Scripts\pyinstaller.exe --noconfirm --clean LegionLink.spec
)

if errorlevel 1 (
    echo [ERROR] Failed to build LegionLink.exe
    pause
    exit /b 1
)

echo [2/3] Locating Inno Setup Compiler (ISCC.exe)...
set "ISCC_EXE="
where iscc >nul 2>nul && set "ISCC_EXE=iscc"
if "%ISCC_EXE%"=="" if exist "C:\Program Files (x86)\Inno Setup 6\ISCC.exe" set "ISCC_EXE=C:\Program Files (x86)\Inno Setup 6\ISCC.exe"
if "%ISCC_EXE%"=="" if exist "C:\Program Files\Inno Setup 6\ISCC.exe" set "ISCC_EXE=C:\Program Files\Inno Setup 6\ISCC.exe"
if "%ISCC_EXE%"=="" if exist "%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe" set "ISCC_EXE=%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe"

if "%ISCC_EXE%"=="" (
    echo Inno Setup 6 not found. Installing via winget...
    winget install --id JRSoftware.InnoSetup -e --source winget --accept-package-agreements --accept-source-agreements
    if exist "C:\Program Files (x86)\Inno Setup 6\ISCC.exe" set "ISCC_EXE=C:\Program Files (x86)\Inno Setup 6\ISCC.exe"
    if exist "C:\Program Files\Inno Setup 6\ISCC.exe" set "ISCC_EXE=C:\Program Files\Inno Setup 6\ISCC.exe"
    if exist "%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe" set "ISCC_EXE=%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe"
)

if "%ISCC_EXE%"=="" (
    echo [ERROR] ISCC.exe not found. Install Inno Setup 6 from https://jrsoftware.org/isdl.php
    pause
    exit /b 1
)

echo [3/3] Compiling Windows Setup installer...
"%ISCC_EXE%" "installer\LegionLink.iss"
if errorlevel 1 (
    echo [ERROR] Inno Setup compilation failed.
    pause
    exit /b 1
)

echo.
echo ========================================================
echo   DONE! Installer created in:
echo   %~dp0dist\LegionLink-Setup-2.0.0.exe
echo ========================================================
echo.
pause

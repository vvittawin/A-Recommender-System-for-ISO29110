@echo off
setlocal
rem Starts the whole prototype in one go: (reasoner if needed) -> Fuseki -> load data -> backend -> frontend -> browser.
rem Double-click it, or run:  scripts\run-prototype.cmd            (reasoner only if kb\inferred.nt is missing)
rem                           scripts\run-prototype.cmd --reason   (run the reasoner again first, e.g. after an ontology change)
rem Services that are already running are reused. Each service runs in its own window; close it (or Ctrl+C) to stop it.
rem After a change to the Java code, close the Backend window first so that it is started again.
cd /d "%~dp0.."

if "%FUSEKI_HOME%"=="" set "FUSEKI_HOME=C:\apache-jena-fuseki-6.2.0"
set "FUSEKI=http://localhost:3030"
set "DATASET=ISO29110_RecommenderSystems"
set "API=http://localhost:8080/api/projects"
set "WEB=http://localhost:5173"

rem ---- 1. Reasoner (same as scripts\reason.cmd) ----
set "DO_REASON="
if /i "%~1"=="--reason" set DO_REASON=1
if not exist kb\inferred.nt set DO_REASON=1
if not defined DO_REASON goto :skip_reason
echo [1/5] Reasoner ...
call scripts\reason.cmd
if errorlevel 1 goto :fail
goto :fuseki
:skip_reason
echo [1/5] Reasoner: skipped, using kb\inferred.nt  (add --reason to run it again)

rem ---- 2. Fuseki + dataset ----
:fuseki
echo [2/5] Fuseki ...
curl -s -f -o nul "%FUSEKI%/$/ping" && goto :fuseki_up
if exist "%FUSEKI_HOME%\fuseki-server.bat" goto :fuseki_start
echo   fuseki-server.bat not found in %FUSEKI_HOME% - set FUSEKI_HOME to the Fuseki folder
goto :fail
:fuseki_start
start "Fuseki" /D "%FUSEKI_HOME%" "%FUSEKI_HOME%\fuseki-server.bat"
call :wait "%FUSEKI%/$/ping" 120 Fuseki
if errorlevel 1 goto :fail
:fuseki_up
curl -s -f -o nul "%FUSEKI%/$/datasets/%DATASET%" && goto :load
echo   creating dataset %DATASET% (in memory)
curl -s -f -o nul -X POST -d "dbName=%DATASET%&dbType=mem" "%FUSEKI%/$/datasets"
if errorlevel 1 goto :fail

rem ---- 3. Load ontology + inferred facts (same as scripts\load-fuseki.cmd) ----
:load
echo [3/5] Loading data into Fuseki ...
call scripts\load-fuseki.cmd
if errorlevel 1 goto :fail

rem ---- 4. Backend ----
echo [4/5] Backend ...
curl -s -f -o nul "%API%" && goto :backend_up
start "Backend" /D "%CD%\backend" cmd /k mvnw.cmd spring-boot:run
call :wait "%API%" 420 Backend
if errorlevel 1 goto :fail
:backend_up

rem ---- 5. Frontend ----
echo [5/5] Frontend ...
curl -s -f -o nul "%WEB%" && goto :web_up
if exist frontend\node_modules goto :npm_ok
echo   npm install (first run only) ...
pushd frontend
call npm install
if errorlevel 1 (
  popd
  goto :fail
)
popd
:npm_ok
start "Frontend" /D "%CD%\frontend" cmd /k npm run dev
call :wait "%WEB%" 120 Frontend
if errorlevel 1 goto :fail
:web_up

start "" "%WEB%"
echo.
echo Prototype is running: %WEB%
echo Close the Fuseki / Backend / Frontend windows to stop it.
timeout /t 10
exit /b 0

:fail
echo.
echo FAILED - see the message above.
pause
exit /b 1

rem ---- :wait URL SECONDS NAME  -> errorlevel 0 when URL answers, 1 after SECONDS ----
:wait
set /a "_left=%~2"
:wait_loop
curl -s -f -o nul "%~1" && exit /b 0
if %_left% LEQ 0 goto :wait_timeout
timeout /t 3 /nobreak >nul
set /a "_left-=3"
goto :wait_loop
:wait_timeout
echo   %~3 did not answer within %~2 s
exit /b 1

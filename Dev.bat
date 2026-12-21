@echo off
cd /d "%~dp0"
call bun run dev:app
if errorlevel 1 pause

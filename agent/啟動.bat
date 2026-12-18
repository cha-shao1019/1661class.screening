@echo off
title LangDa agent
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0langda-agent.ps1"
pause

@echo off
title LangDa agent
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0loneduck-agent.ps1"
pause

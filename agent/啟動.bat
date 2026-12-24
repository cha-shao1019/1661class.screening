@echo off
title Loneduck agent
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0loneduck-agent.ps1"
pause

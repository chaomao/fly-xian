@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 启动第一人称战斗机巡航（头控方向 + 手势油门）...
echo 浏览器将在服务就绪后自动打开 http://127.0.0.1:8001/
echo 按 Ctrl+C 可停止服务并释放摄像头。
echo.
".venv\Scripts\python.exe" flight_server.py %*
pause

@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 启动普通摄像头 3D 手部追踪服务...
echo 浏览器将在服务就绪后自动打开 http://127.0.0.1:8000/
echo 按 Ctrl+C 可停止服务并释放摄像头。
echo.
".venv\Scripts\python.exe" server.py %*
pause

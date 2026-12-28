@echo off
chcp 65001 >nul
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
    echo [首次运行] 未检测到本地虚拟环境，正在自动创建 .venv 并安装依赖...
    where python >nul 2>nul
    if errorlevel 1 (
        echo [错误] 未检测到 Python，请先安装 Python 3.10 及以上版本并勾选 Add Python to PATH。
        pause
        exit /b 1
    )
    python -m venv .venv
    if errorlevel 1 (
        echo [错误] 创建虚拟环境失败。
        pause
        exit /b 1
    )
    ".venv\Scripts\python.exe" -m pip install --upgrade pip
    ".venv\Scripts\python.exe" -m pip install -r requirements.txt
    if errorlevel 1 (
        echo [错误] 依赖安装失败，请检查网络后重试。
        pause
        exit /b 1
    )
    echo [完成] 环境初始化成功！
    echo.
)

echo 启动 Fly Xi'an 第一人称战斗机巡航（头控方向 + 手势油门）...
echo 浏览器将在服务就绪后自动打开 http://127.0.0.1:8001/
echo 按 Ctrl+C 可停止服务并释放摄像头。
echo.
".venv\Scripts\python.exe" flight_server.py %*
pause

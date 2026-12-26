"""End-to-end integration test for HTTP static serving + WebSocket tracking stream."""

from __future__ import annotations

import json
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import websockets.sync.client as ws_sync

ROOT = Path(__file__).resolve().parent.parent


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def test_server_http_and_websocket_demo_stream() -> None:
    http_port = _free_port()
    ws_port = _free_port()

    proc = subprocess.Popen(
        [
            sys.executable,
            str(ROOT / "server.py"),
            "--demo",
            "--no-browser",
            "--http-port",
            str(http_port),
            "--ws-port",
            str(ws_port),
        ],
        cwd=str(ROOT),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    try:
        # Wait for HTTP server readiness (allow cold DLL import on Windows)
        deadline = time.monotonic() + 15.0
        last_err = None
        while time.monotonic() < deadline:
            if proc.poll() is not None:
                raise AssertionError(f"server exited early: {proc.stderr.read()}")
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{http_port}/", timeout=1.0) as resp:
                    assert resp.status == 200
                    html = resp.read().decode("utf-8")
                    assert "普通摄像头 3D 手部追踪" in html
                break
            except Exception as exc:  # noqa: BLE001
                last_err = exc
                time.sleep(0.15)
        else:
            raise AssertionError(f"HTTP server failed to become ready: {last_err}")

        for asset_path in (
            "/styles.css",
            "/app.js",
            "/vendor/three.module.min.js",
            "/vendor/OrbitControls.js",
        ):
            with urllib.request.urlopen(f"http://127.0.0.1:{http_port}{asset_path}", timeout=2.0) as resp:
                assert resp.status == 200
                assert len(resp.read()) > 100

        with ws_sync.connect(f"ws://127.0.0.1:{ws_port}", open_timeout=5.0) as ws:
            msg = json.loads(ws.recv(timeout=3.0))
            assert msg["type"] == "tracking"
            assert msg["status"]["camera_ok"] is True
            assert len(msg["hands"]) == 1
            hand = msg["hands"][0]
            assert len(hand["joints"]) == 26
            assert len(hand["orientations"]) == 26
            assert len(hand["landmarks_2d"]) == 21
            assert set(hand["pinch"].keys()) == {"index", "middle", "ring", "pinky"}

            # Verify runtime config toggle updates stream behavior
            ws.send(
                json.dumps(
                    {
                        "type": "set_config",
                        "enable_head_tracking": True,
                        "enable_depth_fit": False,
                        "fov_x_deg": 72,
                    }
                )
            )
            updated = None
            for _ in range(10):
                candidate = json.loads(ws.recv(timeout=2.0))
                if candidate.get("config", {}).get("enable_head_tracking") is True:
                    updated = candidate
                    break
            assert updated is not None
            assert updated["head"]["active"] is True
            assert updated["head"]["translation"] == [0.0, 0.0, 0.0]
            assert updated["config"]["enable_depth_fit"] is False
            assert updated["config"]["fov_x_deg"] == 72.0
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=3.0)
        except subprocess.TimeoutExpired:
            proc.kill()

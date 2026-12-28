"""Unit and integration tests for head-controlled fighter flight tracking."""

from __future__ import annotations

import json
import math
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import numpy as np
import websockets.sync.client as ws_sync

from tracker.flight_pipeline import FlightConfig, FlightTrackingPipeline
from tracker.geometry import classify_open_palm_throttle, extract_head_euler_deg

ROOT = Path(__file__).resolve().parent.parent


def _rot_matrix_yaw_pitch_roll(yaw_deg: float, pitch_deg: float, roll_deg: float) -> np.ndarray:
    """Build synthetic 4x4 FaceLandmarker-style matrix matching OpenGL face axes."""
    y = math.radians(yaw_deg)
    p = math.radians(pitch_deg)
    r = math.radians(roll_deg)

    # Turning right (+yaw) moves +Z face normal toward -X
    ry = np.array([[math.cos(y), 0.0, -math.sin(y)], [0.0, 1.0, 0.0], [math.sin(y), 0.0, math.cos(y)]])
    # Tilting up (+pitch) moves +Z face normal toward +Y
    rx = np.array([[1.0, 0.0, 0.0], [0.0, math.cos(p), math.sin(p)], [0.0, -math.sin(p), math.cos(p)]])
    # Leaning right ear toward shoulder (+roll) moves +Y head up toward -X
    rz = np.array([[math.cos(r), -math.sin(r), 0.0], [math.sin(r), math.cos(r), 0.0], [0.0, 0.0, 1.0]])

    mat = np.eye(4, dtype=np.float64)
    mat[:3, :3] = ry @ rx @ rz
    mat[:3, 3] = [10.0, -5.0, -60.0]
    return mat


def _make_hand_world(open_palm: bool) -> np.ndarray:
    pts = np.zeros((21, 3), dtype=np.float64)
    pts[0] = [0.0, 0.0, 0.0]
    pts[4] = [-0.065, -0.055, 0.0] if open_palm else [-0.015, -0.075, -0.02]
    for f_idx, x0 in enumerate([-0.032, -0.008, 0.016, 0.038]):
        b = 5 + f_idx * 4
        pts[b] = [x0, -0.085, 0.0]
        if open_palm:
            pts[b + 1] = [x0, -0.120, 0.0]
            pts[b + 2] = [x0, -0.150, 0.0]
            pts[b + 3] = [x0, -0.180, 0.0]
        else:
            # Curled fist: tip folds back toward wrist
            pts[b + 1] = [x0, -0.100, -0.028]
            pts[b + 2] = [x0, -0.065, -0.040]
            pts[b + 3] = [x0, -0.045, -0.025]
    return pts


def test_head_euler_signs_and_calibration_zeroing() -> None:
    # Neutral pose slightly tilted upward (e.g., webcam mounted below monitor)
    ref_mat = _rot_matrix_yaw_pitch_roll(0.0, -10.0, 0.0)
    _, _, _, ref_rot = extract_head_euler_deg(ref_mat)

    # Turning right (+15 deg) and tilting up (+12 deg relative to neutral)
    test_mat = _rot_matrix_yaw_pitch_roll(15.0, 2.0, 0.0)
    yaw, pitch, _roll, _ = extract_head_euler_deg(test_mat, reference_rot=ref_rot)
    assert 13.0 < yaw < 17.0
    assert 10.0 < pitch < 14.0


def test_open_palm_throttle_distinguishes_open_hand_from_fist() -> None:
    is_open, openness, ext = classify_open_palm_throttle(_make_hand_world(open_palm=True))
    assert is_open is True
    assert ext >= 4
    assert openness > 0.7

    is_fist_open, fist_openness, fist_ext = classify_open_palm_throttle(_make_hand_world(open_palm=False))
    assert is_fist_open is False
    assert fist_ext == 0
    assert fist_openness < 0.2


def test_flight_pipeline_deadzone_and_throttle_grace() -> None:
    pipe = FlightTrackingPipeline(config=FlightConfig(deadzone_deg=3.0))
    neutral = _rot_matrix_yaw_pitch_roll(0.0, 0.0, 0.0)
    res0 = pipe.process_frame(neutral, [0.5, 0.5], [], 1.0)
    assert res0["head"]["calibrated"] is True
    assert res0["head"]["steer_yaw"] == 0.0
    assert res0["head"]["steer_pitch"] == 0.0

    # Small head jitter within deadzone stays exactly 0
    tiny_jitter = _rot_matrix_yaw_pitch_roll(1.8, -1.5, 0.0)
    res1 = pipe.process_frame(tiny_jitter, [0.5, 0.5], [], 1.04)
    assert res1["head"]["steer_yaw"] == 0.0
    assert res1["head"]["steer_pitch"] == 0.0

    # Turning right + raising open palm activates boost and ramps steering smoothly
    turn_right = _rot_matrix_yaw_pitch_roll(18.0, 8.0, 0.0)
    hand_open = {"landmarks_2d": np.full((21, 2), 0.5), "world_3d": _make_hand_world(True)}
    res2 = pipe.process_frame(turn_right, [0.4, 0.4], [hand_open], 1.08)
    assert res2["head"]["steer_yaw"] > 0.3
    assert res2["head"]["steer_pitch"] > 0.03
    assert res2["throttle"]["gesture_active"] is True

    for step in range(1, 5):
        res_settled = pipe.process_frame(turn_right, [0.4, 0.4], [hand_open], 1.08 + step * 0.033)
    assert res_settled["head"]["steer_yaw"] > 0.55
    assert res_settled["head"]["steer_pitch"] > 0.18

    # After grace period with no hand, throttle drops cleanly
    res3 = pipe.process_frame(turn_right, [0.4, 0.4], [], 1.50)
    assert res3["throttle"]["gesture_active"] is False


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def test_flight_server_http_and_websocket_demo() -> None:
    http_port = _free_port()
    ws_port = _free_port()

    proc = subprocess.Popen(
        [
            sys.executable,
            str(ROOT / "flight_server.py"),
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
        deadline = time.monotonic() + 15.0
        last_err = None
        while time.monotonic() < deadline:
            if proc.poll() is not None:
                raise AssertionError(f"flight_server exited early: {proc.stderr.read()}")
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{http_port}/", timeout=1.0) as resp:
                    assert resp.status == 200
                    assert "第一人称战斗机巡航" in resp.read().decode("utf-8")
                break
            except Exception as exc:  # noqa: BLE001
                last_err = exc
                time.sleep(0.15)
        else:
            raise AssertionError(f"flight_server HTTP failed to start: {last_err}")

        for asset in (
            "/styles.css",
            "/app.js",
            "/terrain.js",
            "/xian_world.js",
            "/audio.js",
            "/vendor/three.module.min.js",
        ):
            with urllib.request.urlopen(f"http://127.0.0.1:{http_port}{asset}", timeout=2.0) as resp:
                assert resp.status == 200
                body = resp.read().decode("utf-8", errors="ignore")
                assert len(body) > 100
                if asset == "/xian_world.js":
                    for token in (
                        "BELL_LAT = 34.26111",
                        "BELL_LON = 108.94250",
                        "XIAN_MISSIONS",
                        "isLifeSpot: true",
                        "realHeightM: 36",
                        "realHeightM: 43.3",
                        "realHeightM: 64.5",
                        "realHeightM: 249",
                        "大庆路潘家村",
                        "钟楼大车家巷",
                        "西安东站火车站",
                        "西安北火车站",
                        "西安咸阳国际机场",
                        "西北大学（长安校区）",
                        "西北大学（桃园校区）",
                        "西安电子科技大学",
                        "长安区博雅小学",
                        "西安市高新区实验小学",
                    ):
                        assert token in body
                if asset == "/app.js":
                    for token in (
                        "BIRDEYE_DURATION_S = 30.0",
                        "drawBirdEyeCardinalOverlay",
                        "computeBirdEyePose",
                        "renderHeightRuler",
                        "drawEdgeDirectionBadges",
                        "renderAtlasModal",
                        "updateMissionTracking",
                        "flightTrail",
                    ):
                        assert token in body

        with ws_sync.connect(f"ws://127.0.0.1:{ws_port}", open_timeout=5.0) as ws:
            msg = json.loads(ws.recv(timeout=3.0))
            assert msg["type"] == "flight_tracking"
            assert msg["head"]["detected"] is True
            assert "steer_yaw" in msg["head"]
            assert "gesture_active" in msg["throttle"]

            ws.send(json.dumps({"type": "set_config", "invert_pitch": True, "sensitivity": 1.4}))
            updated = None
            for _ in range(10):
                cand = json.loads(ws.recv(timeout=2.0))
                if cand.get("config", {}).get("invert_pitch") is True:
                    updated = cand
                    break
            assert updated is not None
            assert updated["config"]["sensitivity"] == 1.4
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=3.0)
        except subprocess.TimeoutExpired:
            proc.kill()

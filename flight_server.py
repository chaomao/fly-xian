"""Fighter Jet Free-Flight Webcam Head + Gesture Tracking Server.

Usage:
    python flight_server.py               # Live webcam on port 8001 (HTTP) + 8766 (WS)
    python flight_server.py --demo        # Synthetic gentle head turn + periodic throttle gesture
    python flight_server.py --camera 1    # Select specific camera index
"""

from __future__ import annotations

import argparse
import asyncio
import math
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

from tracker.flight_pipeline import FlightTrackingPipeline
from tracker.live_host import BaseMediaPipeCameraWorker, run_http_and_ws_server

BASE_DIR = Path(__file__).resolve().parent
WEB_FLIGHT_DIR = BASE_DIR / "web_flight"
VENDOR_DIR = BASE_DIR / "web" / "vendor"
MODELS_DIR = BASE_DIR / "models"


class FlightTrackingEngine(BaseMediaPipeCameraWorker):
    """Webcam worker driving head steering + open-palm afterburner throttle."""

    def __init__(
        self,
        camera_index: int = 0,
        demo_mode: bool = False,
        target_width: int = 1280,
        target_height: int = 720,
    ) -> None:
        super().__init__(
            models_dir=MODELS_DIR,
            camera_index=camera_index,
            demo_mode=demo_mode,
            target_width=target_width,
            target_height=target_height,
            preview_width=320,
        )
        self.pipeline = FlightTrackingPipeline()

    def handle_command(self, msg: Dict[str, Any]) -> None:
        msg_type = msg.get("type")
        if msg_type == "calibrate":
            with self._lock:
                self.pipeline.request_calibration()
        elif msg_type == "set_config":
            with self._lock:
                cfg = self.pipeline.config
                if "deadzone_deg" in msg:
                    cfg.deadzone_deg = float(np.clip(float(msg["deadzone_deg"]), 0.0, 10.0))
                if "sensitivity" in msg:
                    cfg.sensitivity = float(np.clip(float(msg["sensitivity"]), 0.4, 2.2))
                if "invert_pitch" in msg:
                    cfg.invert_pitch = bool(msg["invert_pitch"])
        elif msg_type == "switch_camera":
            self.request_camera(int(msg.get("index", 0)))

    def _build_demo_inputs(self, t: float) -> Tuple[np.ndarray, List[float], List[Dict[str, Any]]]:
        """Generate smooth synthetic head sway and periodic open-palm throttle boost."""
        yaw = math.radians(12.0 * math.sin(t * 0.45))
        pitch = math.radians(6.0 * math.sin(t * 0.35 + 0.6))
        cy, sy = math.cos(yaw), math.sin(yaw)
        cp, sp = math.cos(pitch), math.sin(pitch)
        rot_y = np.array([[cy, 0.0, -sy], [0.0, 1.0, 0.0], [sy, 0.0, cy]], dtype=np.float64)
        rot_x = np.array([[1.0, 0.0, 0.0], [0.0, cp, sp], [0.0, -sp, cp]], dtype=np.float64)
        face_mat = np.eye(4, dtype=np.float64)
        face_mat[:3, :3] = rot_y @ rot_x
        nose_2d = [0.5 - 0.12 * math.sin(t * 0.45), 0.48 - 0.08 * math.sin(t * 0.35 + 0.6)]

        # Engage open palm for ~2.5s every 7s
        hands: List[Dict[str, Any]] = []
        if (t % 7.0) < 2.5:
            pts = np.zeros((21, 3), dtype=np.float64)
            pts[0] = [0.0, 0.0, 0.0]
            pts[4] = [-0.06, -0.05, 0.0]
            for f_idx, x0 in enumerate([-0.03, -0.01, 0.015, 0.035]):
                b = 5 + f_idx * 4
                pts[b] = [x0, -0.08, 0.0]
                pts[b + 1] = [x0, -0.12, 0.0]
                pts[b + 2] = [x0, -0.15, 0.0]
                pts[b + 3] = [x0, -0.18, 0.0]
            uv = np.zeros((21, 2), dtype=np.float64)
            uv[:, 0] = 0.72 + pts[:, 0] * 1.4
            uv[:, 1] = 0.78 + pts[:, 1] * 1.8
            hands.append({"landmarks_2d": uv, "world_3d": pts})
        return face_mat, nose_2d, hands

    def step_and_serialize(self) -> Tuple[Dict[str, Any], Optional[bytes]]:
        now_s = time.monotonic()

        with self._lock:
            hand_res = self._latest_hand_result
            face_res = self._latest_face_result
            preview_jpeg = self._latest_preview_jpeg
            self._latest_preview_jpeg = None
            camera_ok = self._camera_ok
            status_msg = self._status_message
            fps = self._fps

            if self.demo_mode:
                face_mat, nose_2d, hands_in = self._build_demo_inputs(now_s)
                fps = 30.0
            else:
                face_mat = None
                nose_2d = None
                if face_res is not None and getattr(face_res, "facial_transformation_matrixes", None):
                    face_mat = np.asarray(face_res.facial_transformation_matrixes[0], dtype=np.float64)
                    if getattr(face_res, "face_landmarks", None):
                        # Landmark #1 is the nose tip
                        nose = face_res.face_landmarks[0][1]
                        nose_2d = [float(nose.x), float(nose.y)]

                hands_in = []
                if hand_res is not None and hand_res.hand_landmarks and hand_res.hand_world_landmarks:
                    for idx in range(min(len(hand_res.hand_landmarks), len(hand_res.hand_world_landmarks))):
                        lm2d = np.array([[lm.x, lm.y] for lm in hand_res.hand_landmarks[idx]], dtype=np.float64)
                        w3d = np.array([[lm.x, lm.y, lm.z] for lm in hand_res.hand_world_landmarks[idx]], dtype=np.float64)
                        hands_in.append({"landmarks_2d": lm2d, "world_3d": w3d})

            payload = self.pipeline.process_frame(
                face_matrix=face_mat,
                face_nose_2d=nose_2d,
                hands=hands_in,
                timestamp_s=now_s,
            )

        payload["status"] = {
            "camera_ok": camera_ok,
            "message": status_msg,
            "fps": round(fps, 1),
            "camera_index": self.camera_index,
            "demo_mode": self.demo_mode,
        }
        return payload, preview_jpeg


def main() -> None:
    parser = argparse.ArgumentParser(description="Fighter Jet First-Person Head-Tracked Flight Server")
    parser.add_argument("--http-port", type=int, default=8001)
    parser.add_argument("--ws-port", type=int, default=8766)
    parser.add_argument("--camera", type=int, default=0)
    parser.add_argument("--demo", action="store_true", help="Run with synthetic head + hand demo")
    parser.add_argument("--no-browser", action="store_true", help="Do not auto-open browser tab")
    args = parser.parse_args()

    engine = FlightTrackingEngine(camera_index=args.camera, demo_mode=args.demo)
    try:
        asyncio.run(
            run_http_and_ws_server(
                engine,
                web_dir=WEB_FLIGHT_DIR,
                vendor_dir=VENDOR_DIR,
                http_port=args.http_port,
                ws_port=args.ws_port,
                open_browser=not args.no_browser,
            )
        )
    except KeyboardInterrupt:
        print("\nFlight server stopped.")


if __name__ == "__main__":
    main()

"""Unified local server: MediaPipe LIVE_STREAM webcam tracker + HTTP & WebSocket host.

Usage:
    python server.py               # Live webcam on port 8000 (HTTP) + 8765 (WS)
    python server.py --demo        # Synthetic animated hand stream (no physical webcam needed)
    python server.py --camera 1    # Select specific camera index
"""

from __future__ import annotations

import argparse
import asyncio
import math
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

from tracker.live_host import BaseMediaPipeCameraWorker, run_http_and_ws_server
from tracker.pipeline import HandDetectionInput, TrackingPipeline

BASE_DIR = Path(__file__).resolve().parent
WEB_DIR = BASE_DIR / "web"
MODELS_DIR = BASE_DIR / "models"


def _landmarks_to_2d_array(landmarks: Any) -> np.ndarray:
    return np.array([[lm.x, lm.y] for lm in landmarks], dtype=np.float64)


def _world_landmarks_to_3d_array(landmarks: Any) -> np.ndarray:
    return np.array([[lm.x, lm.y, lm.z] for lm in landmarks], dtype=np.float64)


class CameraTrackingEngine(BaseMediaPipeCameraWorker):
    """Background webcam capture + MediaPipe LIVE_STREAM hand/head pipeline."""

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
        )
        self.pipeline = TrackingPipeline()

    def wants_face_tracking(self) -> bool:
        return bool(self.pipeline.toggles.enable_head_tracking)

    def wants_preview(self) -> bool:
        return bool(self.pipeline.toggles.enable_preview)

    def update_toggles(self, data: Dict[str, Any]) -> None:
        with self._lock:
            t = self.pipeline.toggles
            if "enable_depth_fit" in data:
                t.enable_depth_fit = bool(data["enable_depth_fit"])
            if "enable_filter" in data:
                t.enable_filter = bool(data["enable_filter"])
            if "enable_head_tracking" in data:
                t.enable_head_tracking = bool(data["enable_head_tracking"])
            if "enable_preview" in data:
                t.enable_preview = bool(data["enable_preview"])
            if "fov_x_deg" in data:
                t.fov_x_deg = float(np.clip(float(data["fov_x_deg"]), 35.0, 110.0))

    def reset_filters(self) -> None:
        with self._lock:
            self.pipeline.reset_filters()

    def handle_command(self, msg: Dict[str, Any]) -> None:
        msg_type = msg.get("type")
        if msg_type == "set_config":
            self.update_toggles(msg)
        elif msg_type == "reset_filters":
            self.reset_filters()
        elif msg_type == "switch_camera":
            self.request_camera(int(msg.get("index", 0)))

    def build_synthetic_inputs(self, t: float) -> List[HandDetectionInput]:
        """Generate a smooth animated synthetic hand when running with `--demo`."""
        pts = np.zeros((21, 3), dtype=np.float64)
        pts[0] = [0.0, 0.0, 0.0]
        pts[1] = [-0.024, -0.020, -0.008]
        pts[2] = [-0.042, -0.045, -0.015]
        pts[3] = [-0.048, -0.070, -0.020]
        pts[4] = [-0.042, -0.092, -0.024]

        pinch_wave = 0.5 * (1.0 + math.sin(t * 1.8))
        finger_x = [-0.032, -0.008, 0.016, 0.038]
        finger_len = [0.088, 0.098, 0.090, 0.072]
        for f_idx, (x0, length) in enumerate(zip(finger_x, finger_len)):
            base = 5 + f_idx * 4
            mcp = np.array([x0, -0.085, 0.0])
            pts[base] = mcp
            curl = (0.35 + 0.55 * pinch_wave) if f_idx == 0 else (0.15 + 0.15 * math.sin(t * 1.3 + f_idx))
            pts[base + 1] = mcp + np.array([0.0, -length * (0.42 - 0.1 * curl), -0.015 * curl])
            pts[base + 2] = mcp + np.array([0.0, -length * (0.74 - 0.35 * curl), -0.030 * curl])
            pts[base + 3] = mcp + np.array([0.0, -length * (1.0 - 0.5 * curl), -0.040 * curl])

        pts[8] = (1.0 - pinch_wave) * pts[8] + pinch_wave * (pts[4] + np.array([0.004, 0.003, 0.002]))

        tx = 0.11 * math.sin(t * 0.9)
        ty = 0.05 * math.cos(t * 1.1)
        tz = 0.52 + 0.18 * math.sin(t * 0.65)
        cam_pts = pts + np.array([tx, ty, tz])[None, :]

        fov_x = self.pipeline.toggles.fov_x_deg
        aspect = 16.0 / 9.0
        tan_hx = math.tan(math.radians(fov_x) * 0.5)
        tan_hy = tan_hx / aspect
        rays = cam_pts[:, :2] / cam_pts[:, 2:3]
        uv = np.empty((21, 2), dtype=np.float64)
        uv[:, 0] = rays[:, 0] / (2.0 * tan_hx) + 0.5
        uv[:, 1] = rays[:, 1] / (2.0 * tan_hy) + 0.5

        return [HandDetectionInput(uv, pts, "Right", 0.98)]

    def step_and_serialize(self) -> Tuple[Dict[str, Any], Optional[bytes]]:
        now_s = time.monotonic()

        with self._lock:
            hand_res = self._latest_hand_result
            face_res = self._latest_face_result
            aspect = self._latest_aspect
            preview_jpeg = self._latest_preview_jpeg
            self._latest_preview_jpeg = None
            camera_ok = self._camera_ok
            status_msg = self._status_message
            fps = self._fps
            head_enabled = self.pipeline.toggles.enable_head_tracking

            if self.demo_mode:
                hands_in = self.build_synthetic_inputs(now_s)
                face_mat = None
                fps = 30.0
                if head_enabled:
                    yaw = 0.18 * math.sin(now_s * 0.8)
                    face_mat = np.eye(4, dtype=np.float64)
                    face_mat[:3, :3] = [
                        [math.cos(yaw), 0.0, math.sin(yaw)],
                        [0.0, 1.0, 0.0],
                        [-math.sin(yaw), 0.0, math.cos(yaw)],
                    ]
            else:
                hands_in = []
                if hand_res is not None and hand_res.hand_landmarks and hand_res.hand_world_landmarks:
                    for idx in range(min(len(hand_res.hand_landmarks), len(hand_res.hand_world_landmarks))):
                        lm2d = _landmarks_to_2d_array(hand_res.hand_landmarks[idx])
                        lm3d = _world_landmarks_to_3d_array(hand_res.hand_world_landmarks[idx])
                        cat = hand_res.handedness[idx][0] if idx < len(hand_res.handedness) else None
                        label = cat.category_name if cat else "Right"
                        score = float(cat.score) if cat else 0.8
                        hands_in.append(HandDetectionInput(lm2d, lm3d, label, score))

                face_mat = None
                if (
                    head_enabled
                    and face_res is not None
                    and getattr(face_res, "facial_transformation_matrixes", None)
                ):
                    face_mat = np.asarray(face_res.facial_transformation_matrixes[0], dtype=np.float64)

            payload = self.pipeline.process_frame(
                hands=hands_in,
                face_matrix=face_mat,
                aspect_ratio=aspect,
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
    parser = argparse.ArgumentParser(description="Webcam 3D Hand & Head Tracking Server")
    parser.add_argument("--http-port", type=int, default=8000)
    parser.add_argument("--ws-port", type=int, default=8765)
    parser.add_argument("--camera", type=int, default=0)
    parser.add_argument("--demo", action="store_true", help="Run with synthetic animated hand data")
    parser.add_argument("--no-browser", action="store_true", help="Do not auto-open the browser tab")
    args = parser.parse_args()

    engine = CameraTrackingEngine(camera_index=args.camera, demo_mode=args.demo)
    try:
        asyncio.run(
            run_http_and_ws_server(
                engine,
                web_dir=WEB_DIR,
                http_port=args.http_port,
                ws_port=args.ws_port,
                open_browser=not args.no_browser,
            )
        )
    except KeyboardInterrupt:
        print("\nServer stopped.")


if __name__ == "__main__":
    main()

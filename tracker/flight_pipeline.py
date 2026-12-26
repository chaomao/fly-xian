"""Flight head-steering and open-palm throttle pipeline."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

import numpy as np

from .filters import OneEuroFilter
from .geometry import classify_open_palm_throttle, extract_head_euler_deg


def _apply_deadzone(angle_deg: float, deadzone_deg: float, max_angle_deg: float) -> float:
    """Map `angle_deg` with comfortable center deadzone smoothly into `[-1, 1]`."""
    abs_a = abs(angle_deg)
    if abs_a <= deadzone_deg:
        return 0.0
    span = max(max_angle_deg - deadzone_deg, 1.0)
    mag = min((abs_a - deadzone_deg) / span, 1.0)
    # Mild quadratic curve near center for gentle fine control
    curved = 0.65 * mag + 0.35 * (mag * mag)
    return curved if angle_deg > 0.0 else -curved


@dataclass
class FlightConfig:
    """Configurable head-steering sensitivity and deadzone parameters."""

    deadzone_deg: float = 2.8
    max_yaw_deg: float = 24.0
    max_pitch_deg: float = 18.0
    sensitivity: float = 1.0
    invert_pitch: bool = False


@dataclass
class FlightTrackingPipeline:
    """Convert raw MediaPipe Face + Hand results into smooth flight control inputs."""

    config: FlightConfig = field(default_factory=FlightConfig)

    def __post_init__(self) -> None:
        self._euler_filter = OneEuroFilter(
            min_cutoff=np.array([2.2, 2.2, 2.0], dtype=np.float64),
            beta=np.array([0.08, 0.08, 0.05], dtype=np.float64),
            d_cutoff=1.0,
        )
        self._ref_rot: Optional[np.ndarray] = None
        self._calibrate_next: bool = True
        self._last_face_ts: Optional[float] = None
        self._last_throttle_active_s: Optional[float] = None
        self._throttle_hold_grace_s: float = 0.16

    def request_calibration(self) -> None:
        """Calibrate neutral head pose on the next detected face frame."""
        self._calibrate_next = True
        self._euler_filter.reset()

    def process_frame(
        self,
        face_matrix: Optional[np.ndarray],
        face_nose_2d: Optional[List[float]],
        hands: List[Dict[str, Any]],
        timestamp_s: float,
    ) -> Dict[str, Any]:
        """Compute flight steering `(steer_yaw, steer_pitch)`, throttle boost, and PIP overlays."""
        face_detected = face_matrix is not None
        yaw_deg = 0.0
        pitch_deg = 0.0
        roll_deg = 0.0

        if face_matrix is not None:
            if self._last_face_ts is not None and (timestamp_s - self._last_face_ts) > 0.6:
                self._euler_filter.reset()
            self._last_face_ts = float(timestamp_s)

            raw_y, raw_p, raw_r, raw_rot = extract_head_euler_deg(
                face_matrix,
                reference_rot=None if self._calibrate_next else self._ref_rot,
            )
            if self._calibrate_next:
                self._ref_rot = raw_rot
                self._calibrate_next = False
                raw_y, raw_p, raw_r = 0.0, 0.0, 0.0

            filtered = self._euler_filter.update(
                np.array([raw_y, raw_p, raw_r], dtype=np.float64),
                timestamp_s,
            )
            yaw_deg = float(filtered[0])
            pitch_deg = float(filtered[1])
            roll_deg = float(filtered[2])

        sens = float(np.clip(self.config.sensitivity, 0.4, 2.2))
        steer_yaw = _apply_deadzone(
            yaw_deg * sens,
            self.config.deadzone_deg,
            self.config.max_yaw_deg,
        )
        raw_pitch_steer = _apply_deadzone(
            pitch_deg * sens,
            self.config.deadzone_deg,
            self.config.max_pitch_deg,
        )
        steer_pitch = -raw_pitch_steer if self.config.invert_pitch else raw_pitch_steer

        # Open-palm afterburner gesture across any detected hand
        throttle_boost = False
        best_openness = 0.0
        best_extended = 0
        pip_hands: List[Dict[str, Any]] = []

        for h in hands[:2]:
            lm2d = np.asarray(h["landmarks_2d"], dtype=np.float64)
            w3d = np.asarray(h["world_3d"], dtype=np.float64)
            is_open, openness, ext_cnt = classify_open_palm_throttle(w3d)
            if is_open:
                throttle_boost = True
            if openness > best_openness:
                best_openness = openness
                best_extended = ext_cnt

            mirrored_2d = lm2d.copy()
            mirrored_2d[:, 0] = 1.0 - mirrored_2d[:, 0]
            pip_hands.append(
                {
                    "throttle_active": bool(is_open),
                    "extended_fingers": int(ext_cnt),
                    "landmarks_2d": np.round(mirrored_2d, 4).tolist(),
                }
            )

        if throttle_boost:
            self._last_throttle_active_s = float(timestamp_s)
        elif (
            self._last_throttle_active_s is not None
            and (timestamp_s - self._last_throttle_active_s) <= self._throttle_hold_grace_s
        ):
            # Short grace prevents single-frame flicker while hand is held up
            throttle_boost = True

        mirrored_nose = None
        if face_nose_2d is not None and len(face_nose_2d) >= 2:
            mirrored_nose = [round(1.0 - float(face_nose_2d[0]), 4), round(float(face_nose_2d[1]), 4)]

        return {
            "type": "flight_tracking",
            "ts": round(float(timestamp_s), 4),
            "head": {
                "detected": face_detected,
                "calibrated": self._ref_rot is not None,
                "yaw_deg": round(yaw_deg, 2),
                "pitch_deg": round(pitch_deg, 2),
                "roll_deg": round(roll_deg, 2),
                "steer_yaw": round(steer_yaw, 4),
                "steer_pitch": round(steer_pitch, 4),
                "nose_2d": mirrored_nose,
            },
            "throttle": {
                "gesture_active": bool(throttle_boost),
                "openness": round(best_openness, 3),
                "extended_fingers": int(best_extended),
                "hands_count": len(pip_hands),
            },
            "pip_hands": pip_hands,
            "config": {
                "deadzone_deg": self.config.deadzone_deg,
                "sensitivity": self.config.sensitivity,
                "invert_pitch": self.config.invert_pitch,
            },
        }

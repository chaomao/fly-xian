"""High-level tracking pipeline turning raw MediaPipe detections into 3D frames."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

from .filters import QuaternionSmoother, SeparatedHandFilter
from .geometry import (
    HandTrackingConfig,
    HandednessStabilizer,
    camera_to_scene_points,
    compute_openxr_joints_and_orientations,
    compute_pinch_strengths,
    estimate_hand_pose,
    extract_head_rotation_quaternion,
    landmarks_to_rays,
)


@dataclass
class HandDetectionInput:
    """Normalized per-hand MediaPipe detection input."""

    landmarks_2d: np.ndarray   # (21, 2) normalized [0, 1]
    world_3d: np.ndarray       # (21, 3) metric local 3D
    handedness_label: str      # "Left" or "Right"
    handedness_score: float    # [0, 1]


@dataclass
class RuntimeToggles:
    """User-adjustable runtime flags exposed to the browser control panel."""

    enable_depth_fit: bool = True
    enable_filter: bool = True
    enable_head_tracking: bool = False
    enable_preview: bool = True
    fov_x_deg: float = 68.0


@dataclass
class TrackingPipeline:
    """Stateful pipeline converting MediaPipe hand/face results into 3D scene frames."""

    config: HandTrackingConfig = field(default_factory=HandTrackingConfig)
    toggles: RuntimeToggles = field(default_factory=RuntimeToggles)

    def __post_init__(self) -> None:
        self._handedness = HandednessStabilizer()
        self._hand_filters: Dict[str, SeparatedHandFilter] = {
            "Left": SeparatedHandFilter(),
            "Right": SeparatedHandFilter(),
        }
        self._head_smoother = QuaternionSmoother(responsiveness=12.0)

    def reset_filters(self) -> None:
        """Reset temporal filters and handedness history."""
        self._handedness.reset()
        for f in self._hand_filters.values():
            f.reset()
        self._head_smoother.reset()

    def process_frame(
        self,
        hands: List[HandDetectionInput],
        face_matrix: Optional[np.ndarray],
        aspect_ratio: float,
        timestamp_s: float,
    ) -> Dict[str, Any]:
        """Process one synchronized set of hand/face detections into a JSON-ready dict."""
        cfg = HandTrackingConfig(
            fov_x_deg=float(np.clip(self.toggles.fov_x_deg, 35.0, 110.0)),
            min_depth_m=self.config.min_depth_m,
            max_depth_m=self.config.max_depth_m,
            min_joint_depth_m=self.config.min_joint_depth_m,
            max_reproj_error=self.config.max_reproj_error,
            neutral_depth_m=self.config.neutral_depth_m,
            scene_z_offset_m=self.config.scene_z_offset_m,
            rotation_rounds=self.config.rotation_rounds,
            fallback_palm_width_m=self.config.fallback_palm_width_m,
        )

        # Stage 1: Pose estimation (either 2D-3D depth fit or fixed-depth baseline)
        poses = []
        raw_scene_points = []
        for det in hands[:2]:
            if self.toggles.enable_depth_fit:
                pose = estimate_hand_pose(
                    det.landmarks_2d,
                    det.world_3d,
                    aspect_ratio=aspect_ratio,
                    config=cfg,
                )
            else:
                # Fixed-depth baseline for visual comparison against depth fitting
                rays = landmarks_to_rays(
                    det.landmarks_2d,
                    aspect_ratio=aspect_ratio,
                    fov_x_deg=cfg.fov_x_deg,
                )
                tz = cfg.neutral_depth_m
                wrist_offset = np.array(
                    [
                        rays[0, 0] * tz - det.world_3d[0, 0],
                        rays[0, 1] * tz - det.world_3d[0, 1],
                        tz - det.world_3d[0, 2],
                    ],
                    dtype=np.float64,
                )
                from .geometry import PoseEstimate

                pose = PoseEstimate(
                    points_3d_cam=det.world_3d + wrist_offset[None, :],
                    translation_cam=wrist_offset,
                    rotation_cam=np.eye(3, dtype=np.float64),
                    reproj_error=0.0,
                    used_fallback=False,
                )
            poses.append(pose)
            raw_scene_points.append(camera_to_scene_points(pose.points_3d_cam, cfg))

        # Stage 2: Velocity-predicted handedness stabilization
        slot_inputs: List[Tuple[np.ndarray, str, float]] = [
            (scene_pts[0], det.handedness_label, det.handedness_score)
            for scene_pts, det in zip(raw_scene_points, hands[:2])
        ]
        labels = self._handedness.assign(slot_inputs, timestamp_s)

        # Stage 3: Separated One Euro filtering, 26-joint expansion, pinch strengths
        out_hands: List[Dict[str, Any]] = []
        for det, pose, scene_pts, label in zip(hands[:2], poses, raw_scene_points, labels):
            if self.toggles.enable_filter:
                filtered_scene = self._hand_filters[label].update(scene_pts, timestamp_s)
            else:
                filtered_scene = scene_pts

            joints_26, quats_26 = compute_openxr_joints_and_orientations(
                filtered_scene,
                handedness=label,
            )
            pinches = compute_pinch_strengths(
                det.landmarks_2d,
                filtered_scene,
                aspect_ratio=aspect_ratio,
            )

            palm_depth_m = float(0.5 * (pose.points_3d_cam[0, 2] + pose.points_3d_cam[9, 2]))
            # Mirror 2D u -> (1 - u) so 2D overlay matches mirrored selfie PIP preview
            landmarks_2d_mirrored = det.landmarks_2d.copy()
            landmarks_2d_mirrored[:, 0] = 1.0 - landmarks_2d_mirrored[:, 0]

            out_hands.append(
                {
                    "handedness": label,
                    "confidence": round(float(det.handedness_score), 3),
                    "depth_m": round(palm_depth_m, 3),
                    "used_fallback": bool(pose.used_fallback),
                    "reproj_error": round(float(pose.reproj_error), 4),
                    "pinch": {k: round(v, 3) for k, v in pinches.items()},
                    "joints": np.round(joints_26, 4).tolist(),
                    "orientations": np.round(quats_26, 4).tolist(),
                    "landmarks_2d": np.round(landmarks_2d_mirrored, 4).tolist(),
                }
            )

        # Stage 4: Rotation-only head tracking
        head_quat = [0.0, 0.0, 0.0, 1.0]
        head_active = False
        if self.toggles.enable_head_tracking and face_matrix is not None:
            raw_q = extract_head_rotation_quaternion(face_matrix, mirror_yaw=True)
            smoothed_q = (
                self._head_smoother.update(raw_q, timestamp_s)
                if self.toggles.enable_filter
                else raw_q
            )
            head_quat = np.round(smoothed_q, 5).tolist()
            head_active = True

        return {
            "type": "tracking",
            "ts": round(float(timestamp_s), 4),
            "hands": out_hands,
            "head": {
                "active": head_active,
                "quaternion": head_quat,
                "translation": [0.0, 0.0, 0.0],
            },
            "config": {
                "enable_depth_fit": self.toggles.enable_depth_fit,
                "enable_filter": self.toggles.enable_filter,
                "enable_head_tracking": self.toggles.enable_head_tracking,
                "enable_preview": self.toggles.enable_preview,
                "fov_x_deg": cfg.fov_x_deg,
            },
        }

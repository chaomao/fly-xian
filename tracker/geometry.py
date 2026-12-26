"""2D-to-3D hand pose recovery, OpenXR 26-joint reconstruction, pinch, and head rotation.

Implements the pipeline analyzed in "一台普通摄像头，怎么让 OpenXR 应用追踪你的手？":
1. Ray conversion assuming ~68 deg horizontal FOV.
2. 42-equation depth-weighted least squares for 3D hand translation + 2-round
   optical-axis-to-hand-center rotation correction + palm-width fallback.
3. 21-to-26 OpenXR joint completion (palm + 4 metacarpals) with anti-flip
   flexion-axis propagation for bone orientations.
4. Velocity-predicted handedness stabilization.
5. Hybrid 2D + 3D normalized pinch strength calculation.
6. Rotation-only head quaternion extraction from FaceLandmarker 4x4 transform.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Dict, List, Optional, Sequence, Tuple

import numpy as np

# OpenXR XR_HAND_JOINT_*_EXT canonical 26-joint names
OPENXR_JOINT_NAMES: Tuple[str, ...] = (
    "PALM",                # 0
    "WRIST",               # 1
    "THUMB_METACARPAL",    # 2
    "THUMB_PROXIMAL",      # 3
    "THUMB_DISTAL",        # 4
    "THUMB_TIP",           # 5
    "INDEX_METACARPAL",    # 6
    "INDEX_PROXIMAL",      # 7
    "INDEX_INTERMEDIATE",  # 8
    "INDEX_DISTAL",        # 9
    "INDEX_TIP",           # 10
    "MIDDLE_METACARPAL",   # 11
    "MIDDLE_PROXIMAL",     # 12
    "MIDDLE_INTERMEDIATE", # 13
    "MIDDLE_DISTAL",       # 14
    "MIDDLE_TIP",          # 15
    "RING_METACARPAL",     # 16
    "RING_PROXIMAL",       # 17
    "RING_INTERMEDIATE",   # 18
    "RING_DISTAL",         # 19
    "RING_TIP",            # 20
    "LITTLE_METACARPAL",   # 21
    "LITTLE_PROXIMAL",     # 22
    "LITTLE_INTERMEDIATE", # 23
    "LITTLE_DISTAL",       # 24
    "LITTLE_TIP",          # 25
)

OPENXR_HAND_CONNECTIONS: Tuple[Tuple[int, int], ...] = (
    # Wrist to metacarpals / thumb
    (1, 2), (2, 3), (3, 4), (4, 5),
    (1, 6), (6, 7), (7, 8), (8, 9), (9, 10),
    (1, 11), (11, 12), (12, 13), (13, 14), (14, 15),
    (1, 16), (16, 17), (17, 18), (18, 19), (19, 20),
    (1, 21), (21, 22), (22, 23), (23, 24), (24, 25),
    # Palm arch between proximal knuckles
    (7, 12), (12, 17), (17, 22),
)

_FINGER_CHAINS: Tuple[Tuple[int, ...], ...] = (
    (2, 3, 4, 5),          # Thumb
    (6, 7, 8, 9, 10),      # Index
    (11, 12, 13, 14, 15),  # Middle
    (16, 17, 18, 19, 20),  # Ring
    (21, 22, 23, 24, 25),  # Little / Pinky
)

_FINGERTIP_MP_INDICES: Dict[str, int] = {
    "index": 8,
    "middle": 12,
    "ring": 16,
    "pinky": 20,
}


@dataclass(frozen=True)
class HandTrackingConfig:
    """Geometric parameters matching the reference camera tracking pipeline."""

    fov_x_deg: float = 68.0
    min_depth_m: float = 0.12
    max_depth_m: float = 2.50
    min_joint_depth_m: float = 0.05
    max_reproj_error: float = 0.095
    neutral_depth_m: float = 0.55
    scene_z_offset_m: float = -0.30
    rotation_rounds: int = 2
    fallback_palm_width_m: float = 0.078


@dataclass
class PoseEstimate:
    """Result of 2D-to-3D hand pose recovery in camera space."""

    points_3d_cam: np.ndarray  # (21, 3) in meters, camera frame (+X right, +Y down, +Z forward)
    translation_cam: np.ndarray  # (3,) fitted translation
    rotation_cam: np.ndarray  # (3, 3) optical-axis rotation correction
    reproj_error: float
    used_fallback: bool


def _normalize(v: np.ndarray, fallback: Optional[np.ndarray] = None) -> np.ndarray:
    """Safely normalize a 3D vector."""
    norm = float(np.linalg.norm(v))
    if norm < 1e-8:
        if fallback is not None:
            return fallback.copy()
        return np.array([0.0, 0.0, 1.0], dtype=np.float64)
    return v / norm


def _shortest_arc_rotation(v_from: np.ndarray, v_to: np.ndarray) -> np.ndarray:
    """Return 3x3 rotation matrix aligning unit vector `v_from` to `v_to`."""
    a = _normalize(v_from)
    b = _normalize(v_to)
    dot = float(np.clip(np.dot(a, b), -1.0, 1.0))
    if dot > 0.999999:
        return np.eye(3, dtype=np.float64)
    if dot < -0.999999:
        ortho = np.array([1.0, 0.0, 0.0], dtype=np.float64)
        if abs(a[0]) > 0.9:
            ortho = np.array([0.0, 1.0, 0.0], dtype=np.float64)
        axis = _normalize(np.cross(a, ortho))
        # 180-degree Rodrigues rotation: 2 * outer(axis, axis) - I
        return 2.0 * np.outer(axis, axis) - np.eye(3, dtype=np.float64)

    cross = np.cross(a, b)
    skew = np.array(
        [
            [0.0, -cross[2], cross[1]],
            [cross[2], 0.0, -cross[0]],
            [-cross[1], cross[0], 0.0],
        ],
        dtype=np.float64,
    )
    return np.eye(3, dtype=np.float64) + skew + (skew @ skew) * (1.0 / (1.0 + dot))


def landmarks_to_rays(
    landmarks_2d: np.ndarray,
    aspect_ratio: float = 16.0 / 9.0,
    fov_x_deg: float = 68.0,
) -> np.ndarray:
    """Convert normalized `[0, 1]` 2D landmarks to camera rays `(x, y)` on `Z = 1`."""
    pts = np.asarray(landmarks_2d, dtype=np.float64)
    tan_half_x = math.tan(math.radians(fov_x_deg) * 0.5)
    tan_half_y = tan_half_x / max(float(aspect_ratio), 1e-4)
    rays = np.empty((pts.shape[0], 2), dtype=np.float64)
    rays[:, 0] = (pts[:, 0] - 0.5) * 2.0 * tan_half_x
    rays[:, 1] = (pts[:, 1] - 0.5) * 2.0 * tan_half_y
    return rays


def _solve_translation_lstsq(local_pts: np.ndarray, rays: np.ndarray) -> np.ndarray:
    """Solve 42 projection equations in two passes (unweighted then depth-reweighted)."""
    n = local_pts.shape[0]
    a_mat = np.zeros((2 * n, 3), dtype=np.float64)
    b_vec = np.zeros(2 * n, dtype=np.float64)

    a_mat[0::2, 0] = 1.0
    a_mat[0::2, 2] = -rays[:, 0]
    b_vec[0::2] = rays[:, 0] * local_pts[:, 2] - local_pts[:, 0]

    a_mat[1::2, 1] = 1.0
    a_mat[1::2, 2] = -rays[:, 1]
    b_vec[1::2] = rays[:, 1] * local_pts[:, 2] - local_pts[:, 1]

    t0, _, _, _ = np.linalg.lstsq(a_mat, b_vec, rcond=None)
    z_est = np.maximum(0.06, local_pts[:, 2] + t0[2])
    weights = np.repeat(1.0 / z_est, 2)
    t1, _, _, _ = np.linalg.lstsq(a_mat * weights[:, None], b_vec * weights, rcond=None)
    return t1


def _compute_reproj_error(local_pts: np.ndarray, rays: np.ndarray, t: np.ndarray) -> Tuple[float, float]:
    """Return `(mean_ray_error, min_point_depth)` for fitted translation `t`."""
    pts_cam = local_pts + t[None, :]
    z = pts_cam[:, 2]
    min_z = float(np.min(z))
    if min_z <= 1e-4:
        return float("inf"), min_z
    proj = pts_cam[:, :2] / z[:, None]
    err = float(np.mean(np.linalg.norm(proj - rays, axis=1)))
    return err, min_z


def _is_valid_fit(
    local_pts: np.ndarray,
    rays: np.ndarray,
    t: np.ndarray,
    config: HandTrackingConfig,
) -> Tuple[bool, float]:
    """Validate depth range, positive Z for all joints, and reprojection residual."""
    if not np.all(np.isfinite(t)):
        return False, float("inf")
    if t[2] < config.min_depth_m or t[2] > config.max_depth_m:
        return False, float("inf")
    err, min_z = _compute_reproj_error(local_pts, rays, t)
    if min_z < config.min_joint_depth_m or err > config.max_reproj_error:
        return False, err
    return True, err


def estimate_hand_pose(
    landmarks_2d: np.ndarray,
    local_3d: np.ndarray,
    aspect_ratio: float = 16.0 / 9.0,
    config: Optional[HandTrackingConfig] = None,
) -> PoseEstimate:
    """Recover 3D camera-space hand points from 21 2D landmarks + 21 metric local points."""
    cfg = config or HandTrackingConfig()
    pts_2d = np.asarray(landmarks_2d, dtype=np.float64)
    local_pts = np.asarray(local_3d, dtype=np.float64)
    if pts_2d.shape != (21, 2) or local_pts.shape != (21, 3):
        raise ValueError("Expected landmarks_2d (21, 2) and local_3d (21, 3)")

    rays = landmarks_to_rays(pts_2d, aspect_ratio=aspect_ratio, fov_x_deg=cfg.fov_x_deg)
    local_center = np.mean(local_pts, axis=0)
    optical_axis = np.array([0.0, 0.0, 1.0], dtype=np.float64)

    rot = np.eye(3, dtype=np.float64)
    local_rot = local_pts.copy()
    t = _solve_translation_lstsq(local_rot, rays)

    for _ in range(cfg.rotation_rounds):
        valid, _ = _is_valid_fit(local_rot, rays, t, cfg)
        if not valid:
            break
        hand_center = rot @ local_center + t
        rot = _shortest_arc_rotation(optical_axis, hand_center)
        local_rot = (rot @ local_pts.T).T
        t = _solve_translation_lstsq(local_rot, rays)

    valid, err = _is_valid_fit(local_rot, rays, t, cfg)
    if valid:
        return PoseEstimate(
            points_3d_cam=local_rot + t[None, :],
            translation_cam=t,
            rotation_cam=rot,
            reproj_error=err,
            used_fallback=False,
        )

    # Fallback: estimate wrist depth from screen-space palm span (index MCP 5 to pinky MCP 17)
    ray_span = float(np.linalg.norm(rays[5] - rays[17]))
    local_span = float(np.linalg.norm(local_pts[5] - local_pts[17]))
    if not math.isfinite(local_span) or local_span < 0.03 or local_span > 0.14:
        local_span = cfg.fallback_palm_width_m
    tz_fb = float(np.clip(local_span / max(ray_span, 1e-4), 0.18, 2.0))
    t_fb = np.array(
        [
            rays[0, 0] * tz_fb - local_pts[0, 0],
            rays[0, 1] * tz_fb - local_pts[0, 1],
            tz_fb - local_pts[0, 2],
        ],
        dtype=np.float64,
    )
    err_fb, _ = _compute_reproj_error(local_pts, rays, t_fb)
    return PoseEstimate(
        points_3d_cam=local_pts + t_fb[None, :],
        translation_cam=t_fb,
        rotation_cam=np.eye(3, dtype=np.float64),
        reproj_error=err_fb,
        used_fallback=True,
    )


def camera_to_scene_points(
    points_cam: np.ndarray,
    config: Optional[HandTrackingConfig] = None,
) -> np.ndarray:
    """Convert camera-frame `(X right, Y down, Z away)` to Three.js user-POV frame.

    Applying `(-X, -Y, +Z - neutral_depth + scene_z_offset)` preserves right-handed
    chirality (`det = +1`) while mapping:
    - Physical right motion -> `+X` (right on screen)
    - Physical up motion -> `+Y` (up on screen)
    - Reaching forward toward the webcam (`Z_cam` decreases) -> `-Z` (deeper into scene)
    """
    cfg = config or HandTrackingConfig()
    pts = np.asarray(points_cam, dtype=np.float64)
    out = np.empty_like(pts)
    out[:, 0] = -pts[:, 0]
    out[:, 1] = -pts[:, 1]
    out[:, 2] = pts[:, 2] - cfg.neutral_depth_m + cfg.scene_z_offset_m
    return out


def _rotation_matrix_to_quaternion_xyzw(r_mat: np.ndarray) -> np.ndarray:
    """Convert a proper 3x3 rotation matrix (columns = basis axes) to `[x, y, z, w]`."""
    m00, m01, m02 = float(r_mat[0, 0]), float(r_mat[0, 1]), float(r_mat[0, 2])
    m10, m11, m12 = float(r_mat[1, 0]), float(r_mat[1, 1]), float(r_mat[1, 2])
    m20, m21, m22 = float(r_mat[2, 0]), float(r_mat[2, 1]), float(r_mat[2, 2])
    trace = m00 + m11 + m22

    if trace > 0.0:
        s = math.sqrt(trace + 1.0) * 2.0
        w = 0.25 * s
        x = (m21 - m12) / s
        y = (m02 - m20) / s
        z = (m10 - m01) / s
    elif m00 > m11 and m00 > m22:
        s = math.sqrt(1.0 + m00 - m11 - m22) * 2.0
        w = (m21 - m12) / s
        x = 0.25 * s
        y = (m01 + m10) / s
        z = (m02 + m20) / s
    elif m11 > m22:
        s = math.sqrt(1.0 + m11 - m00 - m22) * 2.0
        w = (m02 - m20) / s
        x = (m01 + m10) / s
        y = 0.25 * s
        z = (m12 + m21) / s
    else:
        s = math.sqrt(1.0 + m22 - m00 - m11) * 2.0
        w = (m10 - m01) / s
        x = (m02 + m20) / s
        y = (m12 + m21) / s
        z = 0.25 * s

    q = np.array([x, y, z, w], dtype=np.float64)
    return q / max(float(np.linalg.norm(q)), 1e-8)


def _basis_to_quaternion(x_axis: np.ndarray, y_axis: np.ndarray, z_axis: np.ndarray) -> np.ndarray:
    """Build orthonormal right-handed rotation matrix from axes and convert to `[x, y, z, w]`."""
    z = _normalize(z_axis)
    x = x_axis - float(np.dot(x_axis, z)) * z
    if float(np.linalg.norm(x)) < 1e-6:
        fallback = np.array([1.0, 0.0, 0.0], dtype=np.float64)
        if abs(z[0]) > 0.9:
            fallback = np.array([0.0, 1.0, 0.0], dtype=np.float64)
        x = fallback - float(np.dot(fallback, z)) * z
    x = _normalize(x)
    y = _normalize(np.cross(z, x))
    x = _normalize(np.cross(y, z))
    r_mat = np.column_stack((x, y, z))
    return _rotation_matrix_to_quaternion_xyzw(r_mat)


def compute_openxr_joints_and_orientations(
    points_21: np.ndarray,
    handedness: str = "Right",
) -> Tuple[np.ndarray, np.ndarray]:
    """Expand 21 MediaPipe landmarks to 26 OpenXR hand joints and `[x, y, z, w]` orientations.

    Joint layout matches OpenXR `XR_HAND_JOINT_*_EXT`:
    - `PALM` (0) and `MIDDLE_METACARPAL` (11) share the midpoint of wrist (0) and middle MCP (9).
    - Local `-Z` points along each bone segment toward the fingertip; each child phalanx
      inherits and re-orthogonalizes its parent's flexion axis to prevent twisting when making a fist.
    """
    p = np.asarray(points_21, dtype=np.float64)
    if p.shape != (21, 3):
        raise ValueError(f"Expected (21, 3), got {p.shape}")

    joints = np.empty((26, 3), dtype=np.float64)
    mid_middle_meta = 0.5 * (p[0] + p[9])

    joints[0] = mid_middle_meta           # PALM
    joints[1] = p[0]                      # WRIST
    joints[2:6] = p[1:5]                  # THUMB: 1, 2, 3, 4
    joints[6] = 0.5 * (p[0] + p[5])       # INDEX_METACARPAL
    joints[7:11] = p[5:9]                 # INDEX: 5, 6, 7, 8
    joints[11] = mid_middle_meta          # MIDDLE_METACARPAL (shared with PALM)
    joints[12:16] = p[9:13]               # MIDDLE: 9, 10, 11, 12
    joints[16] = 0.5 * (p[0] + p[13])     # RING_METACARPAL
    joints[17:21] = p[13:17]              # RING: 13, 14, 15, 16
    joints[21] = 0.5 * (p[0] + p[17])     # LITTLE_METACARPAL
    joints[22:26] = p[17:21]              # LITTLE: 17, 18, 19, 20

    # Construct palm frame: forward (-Z) from wrist to middle MCP; lateral across index->pinky
    wrist_forward = _normalize(p[9] - p[0])
    across = _normalize(p[17] - p[5])  # index MCP -> little MCP
    sign = 1.0 if handedness == "Right" else -1.0
    palm_up = _normalize(sign * np.cross(wrist_forward, across), np.array([0.0, 1.0, 0.0]))
    palm_x = _normalize(np.cross(palm_up, -wrist_forward))

    orientations = np.zeros((26, 4), dtype=np.float64)
    palm_q = _basis_to_quaternion(palm_x, palm_up, -wrist_forward)
    orientations[0] = palm_q
    orientations[1] = palm_q

    for chain_idx, chain in enumerate(_FINGER_CHAINS):
        # Thumb starts slightly rolled toward palm; fingers inherit palm lateral flexion axis
        prev_x = palm_up if chain_idx == 0 else palm_x
        last_q = palm_q
        for pos_idx in range(len(chain) - 1):
            curr_j = chain[pos_idx]
            next_j = chain[pos_idx + 1]
            bone_dir = _normalize(joints[next_j] - joints[curr_j], wrist_forward)
            z_axis = -bone_dir  # local -Z points toward fingertip

            # Project previous flexion axis orthogonal to new bone direction
            x_proj = prev_x - float(np.dot(prev_x, z_axis)) * z_axis
            if float(np.linalg.norm(x_proj)) < 1e-4:
                x_proj = palm_up - float(np.dot(palm_up, z_axis)) * z_axis
            x_axis = _normalize(x_proj, palm_x)
            y_axis = _normalize(np.cross(z_axis, x_axis))
            x_axis = _normalize(np.cross(y_axis, z_axis))

            last_q = _basis_to_quaternion(x_axis, y_axis, z_axis)
            orientations[curr_j] = last_q
            prev_x = x_axis
        orientations[chain[-1]] = last_q

    return joints, orientations


def compute_pinch_strengths(
    landmarks_2d: np.ndarray,
    points_3d: np.ndarray,
    aspect_ratio: float = 16.0 / 9.0,
) -> Dict[str, float]:
    """Compute hybrid 2D + 3D normalized pinch strengths in `[0, 1]` for four fingers.

    Formula from the article:
    - `spacing = max(d_2d, d_3d - 0.06)`
    - `pinch = clamp((0.75 - spacing) / (0.75 - 0.22), 0, 1)`
    """
    pts_2d = np.asarray(landmarks_2d, dtype=np.float64).copy()
    pts_2d[:, 0] *= max(float(aspect_ratio), 1e-4)
    pts_3d = np.asarray(points_3d, dtype=np.float64)

    palm_2d = max(float(np.linalg.norm(pts_2d[0] - pts_2d[9])), 1e-4)
    palm_3d = max(float(np.linalg.norm(pts_3d[0] - pts_3d[9])), 1e-4)

    pinches: Dict[str, float] = {}
    for name, tip_idx in _FINGERTIP_MP_INDICES.items():
        d_2d = float(np.linalg.norm(pts_2d[tip_idx] - pts_2d[4])) / palm_2d
        d_3d = float(np.linalg.norm(pts_3d[tip_idx] - pts_3d[4])) / palm_3d
        spacing = max(d_2d, d_3d - 0.06)
        strength = float(np.clip((0.75 - spacing) / (0.75 - 0.22), 0.0, 1.0))
        pinches[name] = strength
    return pinches


@dataclass
class _SlotTrack:
    last_wrist: Optional[np.ndarray] = None
    velocity: np.ndarray = None  # type: ignore[assignment]
    last_time: Optional[float] = None

    def __post_init__(self) -> None:
        if self.velocity is None:
            self.velocity = np.zeros(3, dtype=np.float64)


class HandednessStabilizer:
    """Stabilize Left/Right hand assignment across frames using wrist velocity prediction."""

    def __init__(self, max_gap_s: float = 0.4, ambiguous_margin: float = 0.12) -> None:
        self.max_gap_s = float(max_gap_s)
        self.ambiguous_margin = float(ambiguous_margin)
        self._slots: Dict[str, _SlotTrack] = {
            "Left": _SlotTrack(),
            "Right": _SlotTrack(),
        }

    def reset(self) -> None:
        """Reset all tracked slot history."""
        for label in ("Left", "Right"):
            self._slots[label] = _SlotTrack()

    def _slot_cost(
        self,
        slot_label: str,
        wrist: np.ndarray,
        mp_label: str,
        mp_score: float,
        timestamp_s: float,
    ) -> float:
        score = float(np.clip(mp_score, 0.05, 0.99))
        cls_cost = (1.0 - score) if slot_label == mp_label else score

        track = self._slots[slot_label]
        if track.last_wrist is None or track.last_time is None:
            return cls_cost

        dt = timestamp_s - track.last_time
        if dt <= 0.0 or dt > self.max_gap_s:
            return cls_cost

        predicted = track.last_wrist + track.velocity * min(dt, 0.12)
        dist = float(np.linalg.norm(wrist - predicted))
        # Normalize ~0.35m motion per frame as comparable to full classification flip
        motion_cost = dist / 0.35
        return 0.65 * motion_cost + 0.35 * cls_cost

    def assign(
        self,
        detections: Sequence[Tuple[np.ndarray, str, float]],
        timestamp_s: float,
    ) -> List[str]:
        """Assign stable `'Left'` / `'Right'` labels to 0, 1, or 2 detected hands."""
        n = len(detections)
        if n == 0:
            return []

        if n == 1:
            wrist, mp_label, mp_score = detections[0]
            c_left = self._slot_cost("Left", wrist, mp_label, mp_score, timestamp_s)
            c_right = self._slot_cost("Right", wrist, mp_label, mp_score, timestamp_s)
            if abs(c_left - c_right) < self.ambiguous_margin:
                # Hold whichever slot was seen more recently
                t_l = self._slots["Left"].last_time or -1.0
                t_r = self._slots["Right"].last_time or -1.0
                chosen = "Left" if t_l > t_r else ("Right" if t_r > t_l else mp_label)
            else:
                chosen = "Left" if c_left < c_right else "Right"
            self._update_slot(chosen, wrist, timestamp_s)
            return [chosen]

        # 2 hands: compare (Left, Right) vs (Right, Left)
        w0, l0, s0 = detections[0]
        w1, l1, s1 = detections[1]
        cost_lr = (
            self._slot_cost("Left", w0, l0, s0, timestamp_s)
            + self._slot_cost("Right", w1, l1, s1, timestamp_s)
        )
        cost_rl = (
            self._slot_cost("Right", w0, l0, s0, timestamp_s)
            + self._slot_cost("Left", w1, l1, s1, timestamp_s)
        )

        if abs(cost_lr - cost_rl) < self.ambiguous_margin:
            # Prefer preserving continuity with active previous slots
            labels = [l0, l1] if l0 != l1 else (["Left", "Right"] if w0[0] <= w1[0] else ["Right", "Left"])
        elif cost_lr <= cost_rl:
            labels = ["Left", "Right"]
        else:
            labels = ["Right", "Left"]

        self._update_slot(labels[0], w0, timestamp_s)
        self._update_slot(labels[1], w1, timestamp_s)
        return labels

    def _update_slot(self, label: str, wrist: np.ndarray, timestamp_s: float) -> None:
        track = self._slots[label]
        if track.last_wrist is not None and track.last_time is not None:
            dt = timestamp_s - track.last_time
            if 1e-4 < dt <= self.max_gap_s:
                inst_vel = (wrist - track.last_wrist) / dt
                track.velocity = 0.6 * track.velocity + 0.4 * inst_vel
            elif dt > self.max_gap_s:
                track.velocity = np.zeros(3, dtype=np.float64)
        track.last_wrist = wrist.copy()
        track.last_time = float(timestamp_s)


def extract_head_rotation_matrix(matrix_4x4: np.ndarray) -> np.ndarray:
    """Orthonormalize and return the pure 3x3 rotation matrix from a 4x4 transform."""
    m = np.asarray(matrix_4x4, dtype=np.float64)
    if m.shape != (4, 4):
        raise ValueError(f"Expected (4, 4) transform matrix, got {m.shape}")

    rot = m[:3, :3]
    u, _, vt = np.linalg.svd(rot)
    rot_ortho = u @ vt
    if np.linalg.det(rot_ortho) < 0.0:
        u[:, -1] *= -1.0
        rot_ortho = u @ vt
    return rot_ortho


def extract_head_euler_deg(
    matrix_4x4: np.ndarray,
    reference_rot: Optional[np.ndarray] = None,
) -> Tuple[float, float, float, np.ndarray]:
    """Extract user-centric `(yaw_deg, pitch_deg, roll_deg, raw_rot)` from FaceLandmarker.

    Sign conventions (user facing the webcam):
    - `yaw_deg > 0`: turning head to the user's physical right
    - `pitch_deg > 0`: tilting head upward (chin up)
    - `roll_deg > 0`: tilting right ear toward right shoulder
    When `reference_rot` is supplied, rotation is measured relative to that
    calibrated neutral pose (`R_rel = R_ref.T @ R`).
    """
    rot = extract_head_rotation_matrix(matrix_4x4)
    rel = (reference_rot.T @ rot) if reference_rot is not None else rot

    # Canonical face forward (+Z column) and head up (+Y column)
    fwd = rel[:, 2]
    up = rel[:, 1]
    yaw_deg = math.degrees(math.atan2(-float(fwd[0]), max(float(fwd[2]), 1e-4)))
    pitch_deg = math.degrees(math.atan2(float(fwd[1]), math.hypot(float(fwd[0]), float(fwd[2]))))
    roll_deg = math.degrees(math.atan2(-float(up[0]), max(float(up[1]), 1e-4)))
    return yaw_deg, pitch_deg, roll_deg, rot


def classify_open_palm_throttle(world_3d: np.ndarray) -> Tuple[bool, float, int]:
    """Detect whether a hand is open (`>= 3` extended fingers) for throttle boost.

    Uses wrist-to-tip vs wrist-to-PIP distance ratios in metric 3D space so detection
    is invariant to camera distance and hand rotation.
    Returns `(is_active, openness_0_to_1, extended_finger_count)`.
    """
    pts = np.asarray(world_3d, dtype=np.float64)
    if pts.shape != (21, 3):
        raise ValueError(f"Expected (21, 3), got {pts.shape}")

    wrist = pts[0]
    finger_joints = (
        (5, 6, 8),    # index: MCP, PIP, TIP
        (9, 10, 12),  # middle
        (13, 14, 16), # ring
        (17, 18, 20), # pinky
    )
    extended = 0
    ratio_sum = 0.0
    for _mcp, pip, tip in finger_joints:
        d_pip = max(float(np.linalg.norm(pts[pip] - wrist)), 1e-4)
        d_tip = float(np.linalg.norm(pts[tip] - wrist))
        ratio = d_tip / d_pip
        ratio_sum += float(np.clip((ratio - 0.95) / (1.35 - 0.95), 0.0, 1.0))
        if ratio >= 1.15:
            extended += 1

    # Also check thumb abduction away from index MCP
    palm_scale = max(float(np.linalg.norm(pts[9] - wrist)), 1e-4)
    thumb_spread = float(np.linalg.norm(pts[4] - pts[5])) / palm_scale
    if thumb_spread >= 0.58:
        extended += 1

    openness = float(np.clip(ratio_sum / 4.0, 0.0, 1.0))
    return extended >= 3, openness, extended


def extract_head_rotation_quaternion(
    matrix_4x4: np.ndarray,
    mirror_yaw: bool = True,
) -> np.ndarray:
    """Extract pure unit rotation quaternion `[x, y, z, w]` from FaceLandmarker 4x4 matrix.

    Translation components are explicitly discarded (zeroed), matching section 5 of the
    article where head tracking only drives orientation, never translation.
    """
    rot_ortho = extract_head_rotation_matrix(matrix_4x4)

    if mirror_yaw:
        # Mirror across YZ plane (X -> -X) so turning head right rotates camera right
        flip_x = np.diag([-1.0, 1.0, 1.0])
        rot_ortho = flip_x @ rot_ortho @ flip_x

    return _rotation_matrix_to_quaternion_xyzw(rot_ortho)

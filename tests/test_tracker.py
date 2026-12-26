"""Unit tests verifying the camera hand/head tracking mathematical pipeline."""

from __future__ import annotations

import math
import numpy as np

from tracker.filters import OneEuroFilter, QuaternionSmoother, SeparatedHandFilter
from tracker.geometry import (
    HandTrackingConfig,
    HandednessStabilizer,
    camera_to_scene_points,
    compute_openxr_joints_and_orientations,
    compute_pinch_strengths,
    estimate_hand_pose,
    extract_head_rotation_quaternion,
)
from tracker.pipeline import HandDetectionInput, RuntimeToggles, TrackingPipeline


def _make_synthetic_local_hand(pinch_index: bool = False, curled: bool = False) -> np.ndarray:
    """Create a plausible 21-point metric local 3D hand in MediaPipe coordinates."""
    pts = np.zeros((21, 3), dtype=np.float64)
    # 0: wrist
    pts[0] = [0.0, 0.0, 0.0]
    # Thumb: 1..4
    pts[1] = [-0.025, -0.020, -0.008]
    pts[2] = [-0.042, -0.045, -0.015]
    pts[3] = [-0.048, -0.072, -0.020]
    pts[4] = [-0.045, -0.095, -0.024]

    finger_x = [-0.032, -0.008, 0.016, 0.038]
    finger_len = [0.088, 0.098, 0.090, 0.072]
    for f_idx, (x0, length) in enumerate(zip(finger_x, finger_len)):
        base = 5 + f_idx * 4
        mcp = np.array([x0, -0.085, 0.0])
        pts[base] = mcp
        if curled:
            pts[base + 1] = mcp + np.array([0.0, -length * 0.35, -0.025])
            pts[base + 2] = mcp + np.array([0.0, -length * 0.15, -0.055])
            pts[base + 3] = mcp + np.array([0.0, 0.015, -0.050])
        else:
            pts[base + 1] = mcp + np.array([0.0, -length * 0.42, -0.006])
            pts[base + 2] = mcp + np.array([0.0, -length * 0.74, -0.010])
            pts[base + 3] = mcp + np.array([0.0, -length, -0.012])

    if pinch_index:
        # Place index tip (8) next to thumb tip (4)
        pts[8] = pts[4] + np.array([0.003, 0.002, 0.001])

    return pts


def _project_pinhole(
    pts_cam: np.ndarray,
    aspect_ratio: float = 16.0 / 9.0,
    fov_x_deg: float = 68.0,
) -> np.ndarray:
    """Project 3D camera points to normalized [0, 1] image coordinates."""
    tan_half_x = math.tan(math.radians(fov_x_deg) * 0.5)
    tan_half_y = tan_half_x / aspect_ratio
    rays = pts_cam[:, :2] / pts_cam[:, 2:3]
    uv = np.empty((pts_cam.shape[0], 2), dtype=np.float64)
    uv[:, 0] = rays[:, 0] / (2.0 * tan_half_x) + 0.5
    uv[:, 1] = rays[:, 1] / (2.0 * tan_half_y) + 0.5
    return uv


def test_estimate_hand_pose_recovers_depth_across_distances_and_edges() -> None:
    cfg = HandTrackingConfig(fov_x_deg=68.0)
    local_hand = _make_synthetic_local_hand()
    aspect = 16.0 / 9.0

    # Centered hands at near and far depths
    for target_t in (
        np.array([0.0, 0.04, 0.35]),
        np.array([0.02, 0.02, 0.85]),
    ):
        gt_cam = local_hand + target_t[None, :]
        uv = _project_pinhole(gt_cam, aspect_ratio=aspect, fov_x_deg=cfg.fov_x_deg)
        est = estimate_hand_pose(uv, local_hand, aspect_ratio=aspect, config=cfg)

        assert not est.used_fallback
        assert est.reproj_error < 0.01
        assert abs(float(np.mean(est.points_3d_cam[:, 2])) - float(np.mean(gt_cam[:, 2]))) < 0.01

    # Off-axis hand near screen edge: world_3d is aligned along optical axis while true 3D
    # hand sits along the viewing ray to `edge_t`
    edge_t = np.array([0.24, -0.10, 0.60])
    ray_dir = edge_t / np.linalg.norm(edge_t)
    z_axis = np.array([0.0, 0.0, 1.0])
    v = np.cross(z_axis, ray_dir)
    c = float(np.dot(z_axis, ray_dir))
    skew = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]], dtype=np.float64)
    rot_true = np.eye(3) + skew + (skew @ skew) / (1.0 + c)

    gt_edge_cam = (rot_true @ local_hand.T).T + edge_t[None, :]
    uv_edge = _project_pinhole(gt_edge_cam, aspect_ratio=aspect, fov_x_deg=cfg.fov_x_deg)

    est_no_rot = estimate_hand_pose(
        uv_edge,
        local_hand,
        aspect_ratio=aspect,
        config=HandTrackingConfig(fov_x_deg=68.0, rotation_rounds=0),
    )
    est_with_rot = estimate_hand_pose(uv_edge, local_hand, aspect_ratio=aspect, config=cfg)

    assert not est_with_rot.used_fallback
    assert est_with_rot.reproj_error <= est_no_rot.reproj_error + 1e-6
    assert abs(float(np.mean(est_with_rot.points_3d_cam[:, 2])) - float(np.mean(gt_edge_cam[:, 2]))) < 0.015


def test_estimate_hand_pose_falls_back_on_corrupted_projection() -> None:
    cfg = HandTrackingConfig()
    local_hand = _make_synthetic_local_hand()
    # Deliberately create inconsistent 2D points that cannot fit 3D local hand cleanly
    rng = np.random.default_rng(7)
    bad_uv = rng.uniform(0.1, 0.9, size=(21, 2))
    bad_uv[5] = [0.35, 0.5]
    bad_uv[17] = [0.55, 0.5]

    est = estimate_hand_pose(bad_uv, local_hand, aspect_ratio=16.0 / 9.0, config=cfg)
    assert est.used_fallback is True
    assert 0.18 <= est.points_3d_cam[0, 2] <= 2.0


def test_openxr_26_joints_and_anti_flip_orientations() -> None:
    local_hand = _make_synthetic_local_hand(curled=True)
    scene_hand = camera_to_scene_points(local_hand + np.array([0.0, 0.0, 0.55]))

    joints, quats = compute_openxr_joints_and_orientations(scene_hand, handedness="Right")
    assert joints.shape == (26, 3)
    assert quats.shape == (26, 4)

    # Palm (0) and Middle Metacarpal (11) share wrist-to-middle-MCP midpoint
    np.testing.assert_allclose(joints[0], joints[11], atol=1e-7)
    expected_palm = 0.5 * (scene_hand[0] + scene_hand[9])
    np.testing.assert_allclose(joints[0], expected_palm, atol=1e-7)

    # All quaternions are unit length
    norms = np.linalg.norm(quats, axis=1)
    np.testing.assert_allclose(norms, np.ones(26), atol=1e-6)

    # Adjacent finger flexion axes stay continuous even on curled fist (no 180-deg lateral flip)
    # Check index chain joints 6->7->8->9
    for j in (6, 7, 8):
        dot = abs(float(np.dot(quats[j], quats[j + 1])))
        assert dot > 0.25


def test_hybrid_pinch_blocks_2d_false_positive_when_3d_separated() -> None:
    local_open = _make_synthetic_local_hand(pinch_index=False)
    local_pinch = _make_synthetic_local_hand(pinch_index=True)
    t = np.array([0.0, 0.0, 0.55])

    uv_pinch = _project_pinhole(local_pinch + t)
    uv_open = _project_pinhole(local_open + t)

    # True pinch: both 2D and 3D close -> high pinch strength
    pinch_true = compute_pinch_strengths(uv_pinch, local_pinch + t)
    assert pinch_true["index"] > 0.90

    # Open hand: near zero
    pinch_false = compute_pinch_strengths(uv_open, local_open + t)
    assert pinch_false["index"] < 0.05

    # False 2D overlap (2D tips coincide, but 3D tips are still far apart in depth!)
    fake_overlap_3d = local_open.copy()
    fake_overlap_3d[8] = fake_overlap_3d[4] + np.array([0.0, 0.0, -0.09])
    uv_fake = _project_pinhole(fake_overlap_3d + t)
    pinch_blocked = compute_pinch_strengths(uv_fake, fake_overlap_3d + t)
    assert pinch_blocked["index"] < 0.25


def test_one_euro_and_separated_hand_filter_reduce_jitter() -> None:
    rng = np.random.default_rng(42)
    f = OneEuroFilter(min_cutoff=1.2, beta=0.05)
    noisy = rng.normal(0.0, 0.02, size=(40, 3))
    outputs = [f.update(sample, i * (1.0 / 30.0)) for i, sample in enumerate(noisy)]
    assert np.std(outputs[10:], axis=0).mean() < np.std(noisy[10:], axis=0).mean() * 0.6

    hand_filter = SeparatedHandFilter()
    base = _make_synthetic_local_hand() + np.array([0.0, 0.0, -0.3])
    noisy_seq = [base + rng.normal(0.0, 0.008, size=(21, 3)) for _ in range(25)]
    filtered = [hand_filter.update(pts, i * 0.033) for i, pts in enumerate(noisy_seq)]
    raw_z_temporal_std = float(np.mean(np.std(np.array(noisy_seq)[10:, :, 2], axis=0)))
    filt_z_temporal_std = float(np.mean(np.std(np.array(filtered)[10:, :, 2], axis=0)))
    assert filt_z_temporal_std < raw_z_temporal_std * 0.65


def test_handedness_stabilizer_resists_single_frame_flip() -> None:
    stab = HandednessStabilizer()
    t = 0.0
    for _ in range(5):
        labels = stab.assign([(np.array([0.15, 0.0, -0.3]), "Right", 0.96)], t)
        assert labels == ["Right"]
        t += 0.033

    # Momentary mis-classification at identical wrist position with moderate confidence
    labels_noisy = stab.assign([(np.array([0.155, 0.002, -0.3]), "Left", 0.65)], t)
    assert labels_noisy == ["Right"]


def test_head_rotation_zeroes_translation_and_pipeline_serializes() -> None:
    angle = math.radians(25.0)
    mat = np.eye(4, dtype=np.float64)
    mat[:3, :3] = [
        [math.cos(angle), 0.0, math.sin(angle)],
        [0.0, 1.0, 0.0],
        [-math.sin(angle), 0.0, math.cos(angle)],
    ]
    mat[:3, 3] = [0.25, -0.15, -0.80]

    q = extract_head_rotation_quaternion(mat)
    assert q.shape == (4,)
    assert abs(float(np.linalg.norm(q)) - 1.0) < 1e-6

    smoother = QuaternionSmoother()
    q_s = smoother.update(q, 0.1)
    assert abs(float(np.linalg.norm(q_s)) - 1.0) < 1e-6

    pipeline = TrackingPipeline(toggles=RuntimeToggles(enable_head_tracking=True))
    local_hand = _make_synthetic_local_hand(pinch_index=True)
    uv = _project_pinhole(local_hand + np.array([0.0, 0.0, 0.55]))
    frame = pipeline.process_frame(
        hands=[HandDetectionInput(uv, local_hand, "Right", 0.98)],
        face_matrix=mat,
        aspect_ratio=16.0 / 9.0,
        timestamp_s=0.1,
    )
    assert frame["head"]["active"] is True
    assert frame["head"]["translation"] == [0.0, 0.0, 0.0]
    assert len(frame["hands"]) == 1
    assert len(frame["hands"][0]["joints"]) == 26
    assert frame["hands"][0]["pinch"]["index"] > 0.85

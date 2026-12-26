"""Camera hand and head tracking core package."""

from .filters import OneEuroFilter, QuaternionSmoother, SeparatedHandFilter
from .geometry import (
    OPENXR_HAND_CONNECTIONS,
    OPENXR_JOINT_NAMES,
    HandTrackingConfig,
    HandednessStabilizer,
    PoseEstimate,
    compute_openxr_joints_and_orientations,
    compute_pinch_strengths,
    estimate_hand_pose,
    extract_head_rotation_quaternion,
    landmarks_to_rays,
)

__all__ = [
    "OPENXR_HAND_CONNECTIONS",
    "OPENXR_JOINT_NAMES",
    "HandTrackingConfig",
    "HandednessStabilizer",
    "OneEuroFilter",
    "PoseEstimate",
    "QuaternionSmoother",
    "SeparatedHandFilter",
    "compute_openxr_joints_and_orientations",
    "compute_pinch_strengths",
    "estimate_hand_pose",
    "extract_head_rotation_quaternion",
    "landmarks_to_rays",
]

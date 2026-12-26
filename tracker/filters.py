"""Signal smoothing filters for real-time 3D hand and head tracking.

Implements:
- OneEuroFilter: adaptive low-pass filter supporting scalar and vectorized inputs
  with per-axis parameters (e.g., stronger smoothing on monocular depth Z).
- SeparatedHandFilter: filters the palm reference point and relative joint offsets
  separately, matching the smoothing strategy described in the reference article.
- QuaternionSmoother: shortest-arc exponential smoothing for unit quaternions.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Optional

import numpy as np


def _alpha(cutoff: np.ndarray | float, dt: float) -> np.ndarray | float:
    """Compute exponential smoothing factor from cutoff frequency (Hz) and dt (s)."""
    tau = 1.0 / (2.0 * math.pi * np.maximum(cutoff, 1e-6))
    return 1.0 / (1.0 + tau / max(dt, 1e-6))


class OneEuroFilter:
    """Adaptive One Euro filter supporting scalar or NumPy array states."""

    def __init__(
        self,
        min_cutoff: float | np.ndarray = 1.5,
        beta: float | np.ndarray = 0.05,
        d_cutoff: float | np.ndarray = 1.0,
    ) -> None:
        self.min_cutoff = np.asarray(min_cutoff, dtype=np.float64)
        self.beta = np.asarray(beta, dtype=np.float64)
        self.d_cutoff = np.asarray(d_cutoff, dtype=np.float64)
        self._x_prev: Optional[np.ndarray] = None
        self._dx_prev: Optional[np.ndarray] = None
        self._last_time: Optional[float] = None

    def reset(self) -> None:
        """Clear filter state."""
        self._x_prev = None
        self._dx_prev = None
        self._last_time = None

    def update(self, x: np.ndarray | float, timestamp_s: float) -> np.ndarray:
        """Filter a new observation `x` sampled at `timestamp_s` (seconds)."""
        x_arr = np.asarray(x, dtype=np.float64)
        if self._x_prev is None or self._last_time is None:
            self._x_prev = x_arr.copy()
            self._dx_prev = np.zeros_like(x_arr)
            self._last_time = float(timestamp_s)
            return x_arr.copy()

        dt = float(timestamp_s - self._last_time)
        if dt <= 1e-6:
            return self._x_prev.copy()
        self._last_time = float(timestamp_s)

        dx = (x_arr - self._x_prev) / dt
        a_d = _alpha(self.d_cutoff, dt)
        dx_hat = a_d * dx + (1.0 - a_d) * self._dx_prev

        cutoff = self.min_cutoff + self.beta * np.abs(dx_hat)
        a = _alpha(cutoff, dt)
        x_hat = a * x_arr + (1.0 - a) * self._x_prev

        self._x_prev = x_hat
        self._dx_prev = dx_hat
        return x_hat.copy()


@dataclass
class SeparatedHandFilter:
    """Separated One Euro filter for palm reference + relative hand landmarks.

    Separately smooths:
    1) Palm reference point (wrist / palm center) with independent depth (Z) tuning.
    2) Each landmark's offset relative to that palm reference (shape (21, 3)),
       also with independent depth (Z) tuning so bone lengths remain unconstrained.
    """

    palm_min_cutoff: np.ndarray = field(
        default_factory=lambda: np.array([2.2, 2.2, 1.1], dtype=np.float64)
    )
    palm_beta: np.ndarray = field(
        default_factory=lambda: np.array([0.09, 0.09, 0.035], dtype=np.float64)
    )
    rel_min_cutoff: np.ndarray = field(
        default_factory=lambda: np.array([3.2, 3.2, 1.8], dtype=np.float64)
    )
    rel_beta: np.ndarray = field(
        default_factory=lambda: np.array([0.14, 0.14, 0.06], dtype=np.float64)
    )
    d_cutoff: float = 1.0
    reset_gap_s: float = 0.35

    def __post_init__(self) -> None:
        self._palm_filter = OneEuroFilter(
            min_cutoff=self.palm_min_cutoff,
            beta=self.palm_beta,
            d_cutoff=self.d_cutoff,
        )
        self._rel_filter = OneEuroFilter(
            min_cutoff=self.rel_min_cutoff,
            beta=self.rel_beta,
            d_cutoff=self.d_cutoff,
        )
        self._last_seen_s: Optional[float] = None

    def reset(self) -> None:
        """Reset both palm and relative joint filters."""
        self._palm_filter.reset()
        self._rel_filter.reset()
        self._last_seen_s = None

    def update(self, landmarks_3d: np.ndarray, timestamp_s: float) -> np.ndarray:
        """Smooth `(21, 3)` camera/world landmarks with separated palm+relative filtering."""
        pts = np.asarray(landmarks_3d, dtype=np.float64)
        if pts.shape != (21, 3):
            raise ValueError(f"Expected landmarks shape (21, 3), got {pts.shape}")

        if self._last_seen_s is not None and (timestamp_s - self._last_seen_s) > self.reset_gap_s:
            self.reset()
        self._last_seen_s = float(timestamp_s)

        # Palm reference: midpoint of wrist (0) and middle MCP (9).
        palm_ref = 0.5 * (pts[0] + pts[9])
        rel_offsets = pts - palm_ref[None, :]

        filtered_palm = self._palm_filter.update(palm_ref, timestamp_s)
        filtered_rel = self._rel_filter.update(rel_offsets, timestamp_s)
        return filtered_palm[None, :] + filtered_rel


class QuaternionSmoother:
    """Shortest-arc exponential smoother for unit quaternions `[x, y, z, w]`."""

    def __init__(self, responsiveness: float = 14.0, reset_gap_s: float = 0.5) -> None:
        self.responsiveness = float(responsiveness)
        self.reset_gap_s = float(reset_gap_s)
        self._q_prev: Optional[np.ndarray] = None
        self._last_time: Optional[float] = None

    def reset(self) -> None:
        """Clear quaternion history."""
        self._q_prev = None
        self._last_time = None

    def update(self, q: np.ndarray, timestamp_s: float) -> np.ndarray:
        """Smooth unit quaternion `[x, y, z, w]` at `timestamp_s`."""
        q_arr = np.asarray(q, dtype=np.float64)
        norm = float(np.linalg.norm(q_arr))
        if norm < 1e-8:
            return np.array([0.0, 0.0, 0.0, 1.0], dtype=np.float64)
        q_arr = q_arr / norm

        if (
            self._q_prev is None
            or self._last_time is None
            or (timestamp_s - self._last_time) > self.reset_gap_s
        ):
            self._q_prev = q_arr.copy()
            self._last_time = float(timestamp_s)
            return q_arr.copy()

        dt = max(float(timestamp_s - self._last_time), 1e-6)
        self._last_time = float(timestamp_s)

        if float(np.dot(self._q_prev, q_arr)) < 0.0:
            q_arr = -q_arr

        alpha = 1.0 - math.exp(-self.responsiveness * dt)
        blended = (1.0 - alpha) * self._q_prev + alpha * q_arr
        b_norm = float(np.linalg.norm(blended))
        if b_norm < 1e-8:
            return self._q_prev.copy()
        self._q_prev = blended / b_norm
        return self._q_prev.copy()

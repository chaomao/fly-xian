"""Shared OpenCV + MediaPipe LIVE_STREAM camera worker and HTTP/WebSocket host."""

from __future__ import annotations

import asyncio
import contextlib
import http.server
import json
import mimetypes
import socketserver
import sys
import threading
import time
import webbrowser
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Protocol, Set, Tuple

import cv2
import mediapipe as mp
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision as mp_vision
from websockets.asyncio.server import ServerConnection, serve as ws_serve


class TrackingWorkerProtocol(Protocol):
    """Protocol expected by `run_http_and_ws_server`."""

    camera_index: int
    demo_mode: bool

    def start(self) -> None: ...
    def stop(self) -> None: ...
    def set_client_count(self, count: int) -> None: ...
    def handle_command(self, msg: Dict[str, Any]) -> None: ...
    def step_and_serialize(self) -> Tuple[Dict[str, Any], Optional[bytes]]: ...


class BaseMediaPipeCameraWorker:
    """Reusable OpenCV capture + MediaPipe Hand/Face LIVE_STREAM runner."""

    def __init__(
        self,
        models_dir: Path,
        camera_index: int = 0,
        demo_mode: bool = False,
        target_width: int = 1280,
        target_height: int = 720,
        preview_width: int = 320,
    ) -> None:
        self.models_dir = models_dir
        self.camera_index = camera_index
        self.demo_mode = demo_mode
        self.target_width = target_width
        self.target_height = target_height
        self.preview_width = preview_width

        self._lock = threading.Lock()
        self._stop_event = threading.Event()
        self._camera_switch_requested: Optional[int] = None
        self._thread: Optional[threading.Thread] = None

        self._latest_hand_result: Any = None
        self._latest_face_result: Any = None
        self._latest_aspect: float = 16.0 / 9.0
        self._latest_preview_jpeg: Optional[bytes] = None
        self._last_preview_encode_s: float = 0.0
        self._last_infer_ts_ms: int = 0

        self._camera_ok: bool = False
        self._status_message: str = "正在初始化摄像头与 MediaPipe 模型..."
        self._fps: float = 0.0
        self._active_clients: int = 0

    def set_client_count(self, count: int) -> None:
        with self._lock:
            self._active_clients = count

    def request_camera(self, index: int) -> None:
        with self._lock:
            self._camera_switch_requested = int(index)

    def wants_hand_tracking(self) -> bool:
        return True

    def wants_face_tracking(self) -> bool:
        return True

    def wants_preview(self) -> bool:
        return True

    def start(self) -> None:
        if self._thread is not None:
            return
        self._stop_event.clear()
        self._thread = threading.Thread(target=self._run_loop, name="mediapipe-cam-worker", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop_event.set()
        if self._thread is not None:
            self._thread.join(timeout=3.0)
            self._thread = None

    def _on_hand_result(self, result: Any, _image: Any, _ts_ms: int) -> None:
        with self._lock:
            self._latest_hand_result = result

    def _on_face_result(self, result: Any, _image: Any, _ts_ms: int) -> None:
        with self._lock:
            self._latest_face_result = result

    def _open_capture(self, index: int) -> Optional[cv2.VideoCapture]:
        backends = (cv2.CAP_DSHOW, cv2.CAP_ANY) if sys.platform == "win32" else (cv2.CAP_ANY,)
        for backend in backends:
            cap = cv2.VideoCapture(index, backend)
            if cap.isOpened():
                cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
                cap.set(cv2.CAP_PROP_FRAME_WIDTH, self.target_width)
                cap.set(cv2.CAP_PROP_FRAME_HEIGHT, self.target_height)
                cap.set(cv2.CAP_PROP_FPS, 30)
                ok, frame = cap.read()
                if ok and frame is not None:
                    return cap
            cap.release()
        return None

    def _run_loop(self) -> None:
        if self.demo_mode:
            with self._lock:
                self._camera_ok = True
                self._status_message = "演示模式运行中（未占用物理摄像头）"
            while not self._stop_event.is_set():
                time.sleep(0.03)
            return

        hand_model = (self.models_dir / "hand_landmarker.task").read_bytes()
        face_model = (self.models_dir / "face_landmarker.task").read_bytes()

        hand_opts = mp_vision.HandLandmarkerOptions(
            base_options=mp_python.BaseOptions(model_asset_buffer=hand_model),
            running_mode=mp_vision.RunningMode.LIVE_STREAM,
            num_hands=2,
            min_hand_detection_confidence=0.5,
            min_hand_presence_confidence=0.5,
            min_tracking_confidence=0.5,
            result_callback=self._on_hand_result,
        )
        face_opts = mp_vision.FaceLandmarkerOptions(
            base_options=mp_python.BaseOptions(model_asset_buffer=face_model),
            running_mode=mp_vision.RunningMode.LIVE_STREAM,
            num_faces=1,
            min_face_detection_confidence=0.5,
            min_face_presence_confidence=0.5,
            min_tracking_confidence=0.5,
            output_facial_transformation_matrixes=True,
            result_callback=self._on_face_result,
        )

        with (
            mp_vision.HandLandmarker.create_from_options(hand_opts) as hand_lm,
            mp_vision.FaceLandmarker.create_from_options(face_opts) as face_lm,
        ):
            cap: Optional[cv2.VideoCapture] = None
            fps_counter = 0
            fps_window_start = time.monotonic()

            try:
                while not self._stop_event.is_set():
                    with self._lock:
                        switch_idx = self._camera_switch_requested
                        self._camera_switch_requested = None
                        has_clients = self._active_clients > 0
                        need_hand = self.wants_hand_tracking()
                        need_face = self.wants_face_tracking()
                        need_preview = self.wants_preview()

                    if switch_idx is not None:
                        self.camera_index = switch_idx
                        if cap is not None:
                            cap.release()
                            cap = None

                    if cap is None:
                        with self._lock:
                            self._camera_ok = False
                            self._status_message = f"正在尝试连接摄像头 #{self.camera_index}..."
                        cap = self._open_capture(self.camera_index)
                        if cap is None:
                            with self._lock:
                                self._camera_ok = False
                                self._status_message = (
                                    f"摄像头 #{self.camera_index} 无法读取画面，可能正被其他程序或旧追踪窗口占用"
                                )
                            time.sleep(1.5)
                            continue
                        with self._lock:
                            self._camera_ok = True
                            self._status_message = f"摄像头 #{self.camera_index} 实时追踪中"
                        fps_counter = 0
                        fps_window_start = time.monotonic()

                    ok, frame_bgr = cap.read()
                    if not ok or frame_bgr is None:
                        cap.release()
                        cap = None
                        with self._lock:
                            self._camera_ok = False
                            self._status_message = "摄像头读取中断，正在尝试重新连接..."
                        time.sleep(0.5)
                        continue

                    h, w = frame_bgr.shape[:2]
                    aspect = float(w) / max(float(h), 1.0)
                    frame_rgb = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB)
                    mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=frame_rgb)

                    now_ms = int(time.monotonic() * 1000)
                    ts_ms = max(self._last_infer_ts_ms + 1, now_ms)
                    self._last_infer_ts_ms = ts_ms

                    if need_hand:
                        hand_lm.detect_async(mp_img, ts_ms)
                    if need_face:
                        face_lm.detect_async(mp_img, ts_ms)

                    now_s = time.monotonic()
                    preview_bytes: Optional[bytes] = None
                    if has_clients and need_preview and (now_s - self._last_preview_encode_s) >= 0.045:
                        mirrored = cv2.flip(frame_bgr, 1)
                        thumb = cv2.resize(
                            mirrored,
                            (self.preview_width, max(120, int(self.preview_width / aspect))),
                        )
                        ok_jpg, buf = cv2.imencode(".jpg", thumb, [cv2.IMWRITE_JPEG_QUALITY, 68])
                        if ok_jpg:
                            preview_bytes = buf.tobytes()
                            self._last_preview_encode_s = now_s

                    fps_counter += 1
                    elapsed = now_s - fps_window_start
                    if elapsed >= 0.5:
                        inst_fps = fps_counter / elapsed
                        fps_counter = 0
                        fps_window_start = now_s
                    else:
                        inst_fps = None

                    with self._lock:
                        self._latest_aspect = aspect
                        if preview_bytes is not None:
                            self._latest_preview_jpeg = preview_bytes
                        if inst_fps is not None:
                            self._fps = inst_fps
            finally:
                if cap is not None:
                    cap.release()


class _ThreadingHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def _make_static_handler(web_dir: Path, vendor_dir: Optional[Path] = None):
    """Build a static handler serving `web_dir` and optional `/vendor/` alias."""

    class _Handler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            super().__init__(*args, directory=str(web_dir), **kwargs)

        def translate_path(self, path: str) -> str:
            clean = path.split("?", 1)[0].split("#", 1)[0]
            if vendor_dir is not None and clean.startswith("/vendor/"):
                rel = clean[len("/vendor/"):].lstrip("/")
                target = (vendor_dir / rel).resolve()
                if str(target).startswith(str(vendor_dir.resolve())):
                    return str(target)
            return super().translate_path(path)

        def end_headers(self) -> None:
            self.send_header("Cache-Control", "no-store")
            super().end_headers()

        def guess_type(self, path: str) -> str:
            if path.endswith(".js") or path.endswith(".mjs"):
                return "application/javascript; charset=utf-8"
            if path.endswith(".css"):
                return "text/css; charset=utf-8"
            return super().guess_type(path)

        def log_message(self, format: str, *args: Any) -> None:
            return

    return _Handler


async def run_http_and_ws_server(
    worker: TrackingWorkerProtocol,
    web_dir: Path,
    http_port: int,
    ws_port: int,
    open_browser: bool = True,
    vendor_dir: Optional[Path] = None,
) -> None:
    """Host static frontend and broadcast WebSocket tracking + JPEG frames."""
    mimetypes.add_type("application/javascript", ".js")
    handler_cls = _make_static_handler(web_dir, vendor_dir=vendor_dir)
    httpd = _ThreadingHTTPServer(("127.0.0.1", http_port), handler_cls)
    http_thread = threading.Thread(target=httpd.serve_forever, name="http-static", daemon=True)
    http_thread.start()

    clients: Set[ServerConnection] = set()

    async def ws_handler(websocket: ServerConnection) -> None:
        clients.add(websocket)
        worker.set_client_count(len(clients))
        try:
            async for raw_msg in websocket:
                if not isinstance(raw_msg, str):
                    continue
                try:
                    msg = json.loads(raw_msg)
                except json.JSONDecodeError:
                    continue
                worker.handle_command(msg)
        finally:
            clients.discard(websocket)
            worker.set_client_count(len(clients))

    async def broadcast_loop() -> None:
        while True:
            if clients:
                payload, preview_jpeg = worker.step_and_serialize()
                text_msg = json.dumps(payload, separators=(",", ":"))
                dead: List[ServerConnection] = []
                for ws in list(clients):
                    try:
                        await ws.send(text_msg)
                        if preview_jpeg is not None:
                            await ws.send(preview_jpeg)
                    except Exception:
                        dead.append(ws)
                for ws in dead:
                    clients.discard(ws)
                worker.set_client_count(len(clients))
            await asyncio.sleep(1.0 / 33.0)

    worker.start()
    url = f"http://127.0.0.1:{http_port}/?wsPort={ws_port}"
    print(f"Web UI ready: {url}")
    print(f"WebSocket endpoint: ws://127.0.0.1:{ws_port}")
    print("Press Ctrl+C to stop.")

    if open_browser:
        webbrowser.open(url)

    async with ws_serve(ws_handler, "127.0.0.1", ws_port):
        broadcaster = asyncio.create_task(broadcast_loop())
        try:
            await asyncio.Future()
        finally:
            broadcaster.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await broadcaster
            worker.stop()
            httpd.shutdown()
            httpd.server_close()

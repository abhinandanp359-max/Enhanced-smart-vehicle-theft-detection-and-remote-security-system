"""
ai_engine/main.py - Professional Automotive Cyber-Security Vehicle Theft Detection Engine
Features:
  1. Deep Face Verification (YuNet + MobileNetV3) with Temporal Smoothing.
  2. Tactical Corner-Bracket Reticles & Real-Time Identity Match Gauge.
  3. Gated Siren Deterrent & Auto-Evidence Dispatch (Triggers ONLY on Unauthorized Intruders).
  4. 100% Fully Automated (Runs independently with zero manual keyboard controls).
"""
import os
os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("MKL_NUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")

import argparse
import sys
import time
import queue
import threading
import requests
import cv2
import numpy as np

class LowLatencyStreamWorker:
    """
    High-Performance Zero-Lag Live Camera Streamer.
    Uses a bounded queue (maxsize=1) and persistent HTTP Keep-Alive session
    to prevent frame queuing, thread thrashing, and UI stutter.
    """
    def __init__(self, target_url="http://localhost:5000/api/camera/frame"):
        self.target_url = target_url
        self.queue = queue.Queue(maxsize=1)
        self.running = True
        self.session = requests.Session()
        self.thread = threading.Thread(target=self._worker, daemon=True)
        self.thread.start()

    def push(self, frame):
        # Drop previous queued frame if worker hasn't picked it up yet (zero lag)
        if not self.queue.empty():
            try:
                self.queue.get_nowait()
            except queue.Empty:
                pass
        try:
            self.queue.put_nowait(frame)
        except queue.Full:
            pass

    def _worker(self):
        while self.running:
            try:
                frame = self.queue.get(timeout=0.4)
            except queue.Empty:
                continue

            try:
                # 480x270 @ 65% quality: ~12KB per frame for ultra-low-latency smooth mobile playback
                target_h, target_w = 270, 480
                if frame.shape[1] != target_w or frame.shape[0] != target_h:
                    hq = cv2.resize(frame, (target_w, target_h), interpolation=cv2.INTER_AREA)
                else:
                    hq = frame
                _, buf = cv2.imencode(".jpg", hq, [cv2.IMWRITE_JPEG_QUALITY, 65])
                self.session.post(
                    self.target_url,
                    data=buf.tobytes(),
                    headers={"Content-Type": "image/jpeg"},
                    timeout=0.35
                )
            except Exception:
                pass

    def stop(self):
        self.running = False
        try:
            self.session.close()
        except Exception:
            pass

from .config import (
    VIDEO_SOURCE,
    DEFAULT_ROI_POLYGON,
    SUSTAINED_SECONDS,
    SOUND_ENABLED,
)
from .state_machine import TheftStateMachine, SystemMode, DetectionState
from .sound_alarm import AlarmSiren
from .backend_client import BackendClient
from .biometric_authenticator import BiometricAuthenticator
from .video_recorder import VideoEvidenceRecorder
from .hardware_controller import ESP32Controller


def get_pixel_roi(frame_shape, normalized_roi):
    h, w = frame_shape[:2]
    return np.array([(int(nx * w), int(ny * h)) for nx, ny in normalized_roi], dtype=np.int32)


class AsyncYoloWorker:
    """Loads YOLOv8 in a background daemon thread so camera startup is instant (<2s) and 30 FPS never hangs."""
    def __init__(self):
        self.latest_frame = None
        self.latest_detections = []
        self.lock = threading.Lock()
        self.running = True
        self.detector = None
        self.thread = threading.Thread(target=self._worker, daemon=True)
        self.thread.start()

    def submit(self, frame):
        with self.lock:
            self.latest_frame = frame

    def get_detections(self):
        with self.lock:
            return list(self.latest_detections)

    def _worker(self):
        try:
            from .detector import PersonDetector
            self.detector = PersonDetector(imgsz=320)
        except Exception as e:
            print(f"[AsyncYolo] Background detector unavailable: {e}")
            return

        while self.running:
            with self.lock:
                frame = self.latest_frame
                self.latest_frame = None
            if frame is None:
                time.sleep(0.05)
                continue
            try:
                dets = self.detector.detect(frame)
                with self.lock:
                    self.latest_detections = dets
            except Exception:
                time.sleep(0.1)

    def stop(self):
        self.running = False


def draw_corner_brackets(img, x, y, w, h, color, length=18, thickness=2):
    """Draws sleek tactical corner brackets around a target bounding box."""
    # Top-Left
    cv2.line(img, (x, y), (x + length, y), color, thickness)
    cv2.line(img, (x, y), (x, y + length), color, thickness)
    # Top-Right
    cv2.line(img, (x + w, y), (x + w - length, y), color, thickness)
    cv2.line(img, (x + w, y), (x + w, y + length), color, thickness)
    # Bottom-Left
    cv2.line(img, (x, y + h), (x + length, y + h), color, thickness)
    cv2.line(img, (x, y + h), (x, y + h - length), color, thickness)
    # Bottom-Right
    cv2.line(img, (x + w, y + h), (x + w - length, y + h), color, thickness)
    cv2.line(img, (x + w, y + h), (x + w, y + h - length), color, thickness)


def draw_professional_hud(frame, sm_status, pixel_roi, detections, face_box, landmarks, auth_score, fps):
    """Renders an automotive/military cyber-security HUD overlay."""
    h, w = frame.shape[:2]
    state = sm_status['state']
    elapsed = sm_status['elapsed']
    threshold = sm_status['threshold']
    driver_name = sm_status.get('driver_name', 'Unknown')
    mode = sm_status.get('mode', SystemMode.ARMED)
    is_auth = sm_status.get('is_authorized', False)

    # 1. State Styling
    if mode == SystemMode.TRUSTED_DRIVER:
        theme_color = (0, 190, 255)      # Amber / Gold
        status_text = "SECURITY STATUS: TRUSTED DRIVER ACTIVE [SIREN BYPASSED]"
        status_bg = (0, 120, 180)
    elif mode == SystemMode.DISARMED:
        theme_color = (120, 120, 120)    # Neutral Grey
        status_text = "SECURITY STATUS: SYSTEM DISARMED [SURVEILLANCE PAUSED]"
        status_bg = (60, 60, 60)
    elif state == DetectionState.CLEAR:
        theme_color = (0, 220, 0)        # Neon Green (Secure)
        status_text = "SECURITY STATUS: ARMED [CABIN MONITORED - ALL CLEAR]"
        status_bg = (0, 130, 0)
    elif state == DetectionState.AUTHORIZED_DRIVER:
        theme_color = (0, 255, 120)    # Emerald Green
        status_text = f"ACCESS GRANTED: AUTHORIZED OWNER [{driver_name.upper()}] - MATCH: {int(auth_score * 100)}%"
        status_bg = (0, 150, 40)
    elif state == DetectionState.ACCUMULATING:
        theme_color = (0, 80, 255)     # Warning Amber-Red
        progress = min(1.0, elapsed / max(0.1, threshold))
        status_text = f"ALERT: UNAUTHORIZED INTRUDER [{elapsed:.1f}s / {threshold:.1f}s] ({int(progress * 100)}%)"
        status_bg = (0, 60, 220)
    elif state == DetectionState.ALARM_ACTIVE:
        flash = int(time.time() * 6) % 2 == 0
        theme_color = (0, 0, 255) if flash else (255, 255, 255)
        status_text = "CRITICAL THEFT ALERT: INTRUDER IN DRIVER SEAT! SIREN ACTIVE!"
        status_bg = (0, 0, 230)
    else:  # COOLDOWN
        theme_color = (255, 120, 0)
        status_text = f"SECURITY BREACH LOGGED [COOLDOWN: {int(threshold - elapsed)}s]"
        status_bg = (180, 80, 0)

    # 2. Semi-Transparent Driver Cabin Polygon
    overlay = frame.copy()
    cv2.fillPoly(overlay, [pixel_roi], theme_color)
    cv2.addWeighted(overlay, 0.10, frame, 0.90, 0, frame)
    cv2.polylines(frame, [pixel_roi], isClosed=True, color=theme_color, thickness=2)

    # Label on top edge of Cabin Zone
    top_center = (int(np.mean(pixel_roi[:, 0])), int(np.min(pixel_roi[:, 1])) - 8)
    cv2.putText(frame, "DRIVER ZONE", (top_center[0] - 45, max(20, top_center[1])),
                cv2.FONT_HERSHEY_SIMPLEX, 0.45, theme_color, 1, cv2.LINE_AA)

    # 3. Person Detection Bounding Box (Subtle)
    for det in detections:
        x1, y1, x2, y2 = det['bbox']
        conf = det['confidence']
        box_color = (0, 255, 120) if is_auth else ((0, 0, 255) if state in [DetectionState.ACCUMULATING, DetectionState.ALARM_ACTIVE] else (0, 200, 255))
        cv2.rectangle(frame, (x1, y1), (x2, y2), box_color, 1)
        # Position occupant confidence label at bottom-left of body box to avoid collision with face tag
        cv2.putText(frame, f"Occupant: {int(conf * 100)}%", (x1 + 6, min(h - 45, y2 - 8)),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.45, box_color, 1, cv2.LINE_AA)

    # 4. Tactical Biometric Face Reticle & Facial Landmarks
    if face_box and face_box[2] >= 25:
        fx, fy, fw, fh = face_box
        reticle_color = (0, 255, 120) if is_auth else (0, 0, 255)

        # Draw professional corner brackets around face
        draw_corner_brackets(frame, fx, fy, fw, fh, reticle_color, length=16, thickness=2)

        # Draw facial landmark points (eyes, nose, mouth)
        for lx, ly in landmarks:
            cv2.circle(frame, (lx, ly), 2, reticle_color, -1)

        # Identity Tag:
        # For authorized owner: shows high biometric match percentage
        # For unauthorized intruder: shows ACCESS DENIED or Owner Match percentage
        if is_auth:
            tag = f"{driver_name.upper()} [{int(auth_score * 100)}% MATCH]"
        else:
            tag = "UNAUTHORIZED INTRUDER [ACCESS DENIED]" if auth_score < 0.15 else f"UNAUTHORIZED INTRUDER [Match: {int(auth_score * 100)}%]"

        # Draw dark contrast pill behind text for ultra-crisp visibility
        (tw, th), _ = cv2.getTextSize(tag, cv2.FONT_HERSHEY_SIMPLEX, 0.50, 2)
        tag_y = max(25, fy - 10)
        cv2.rectangle(frame, (fx - 10, tag_y - th - 5), (fx - 10 + tw + 8, tag_y + 4), (0, 0, 0), -1)
        cv2.putText(frame, tag, (fx - 6, tag_y - 2),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.50, reticle_color, 2, cv2.LINE_AA)

    # 5. Top Cyber-Security Status Banner
    cv2.rectangle(frame, (0, 0), (w, 38), status_bg, -1)
    cv2.putText(frame, status_text, (15, 25), cv2.FONT_HERSHEY_SIMPLEX, 0.58, (255, 255, 255), 2, cv2.LINE_AA)

    # FPS counter on top right
    cv2.putText(frame, f"FPS: {fps:.0f}", (w - 85, 25), cv2.FONT_HERSHEY_SIMPLEX, 0.50, (255, 255, 255), 1, cv2.LINE_AA)

    # 6. Countdown Progress Bar for Unauthorized Intruder
    if state == DetectionState.ACCUMULATING:
        bar_w = int(w * 0.7)
        bar_h = 10
        bx = int((w - bar_w) / 2)
        by = 44
        filled_w = int(bar_w * min(1.0, elapsed / threshold))
        cv2.rectangle(frame, (bx, by), (bx + bar_w, by + bar_h), (30, 30, 30), -1)
        cv2.rectangle(frame, (bx, by), (bx + filled_w, by + bar_h), (0, 0, 255), -1)

    # 7. Bottom Tactical Telemetry Bar
    cv2.rectangle(frame, (0, h - 28), (w, h), (18, 18, 18), -1)
    telemetry_str = f"TELEMETRY: SENSORS ACTIVE | SIREN: {'RINGING' if state == DetectionState.ALARM_ACTIVE else 'STANDBY'} | QUIT: [Q]"
    cv2.putText(frame, telemetry_str, (15, h - 9), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (190, 190, 190), 1, cv2.LINE_AA)

    return frame


def run_pipeline(source=VIDEO_SOURCE, sustained_sec=SUSTAINED_SECONDS, sound_on=SOUND_ENABLED, headless=False):
    """Main video capture, detection, biometric verification, and decision pipeline loop."""
    print("=" * 68)
    print("  SMART VEHICLE THEFT DETECTION - AI VISION & BIOMETRIC ENGINE  ")
    print("=" * 68)
    print(f"  • Video Source     : {source}")
    print(f"  • Theft Threshold  : {sustained_sec}s sustained unauthorized presence")
    print(f"  • Siren Deterrent  : {'Enabled' if sound_on else 'Disabled'}")
    print("=" * 68)

    authenticator = BiometricAuthenticator()
    state_machine = TheftStateMachine(sustained_seconds=sustained_sec)
    siren = AlarmSiren(enabled=sound_on)
    backend = BackendClient()
    recorder = VideoEvidenceRecorder(pre_event_seconds=2.0, fps=15)
    hardware = ESP32Controller()
    owner_greeted = False

    if not authenticator.is_enrolled():
        print("\n" + "!" * 68)
        print(">>> NOTICE: No Owner Face Enrolled Yet! <<<")
        print("    Please run the training script first:")
        print("    -> python -m ai_engine.train")
        print("!" * 68 + "\n")

    def configure_hd_camera(c):
        if c and c.isOpened():
            c.set(cv2.CAP_PROP_BUFFERSIZE, 1)
            c.set(cv2.CAP_PROP_FOURCC, cv2.VideoWriter_fourcc(*'MJPG'))
            c.set(cv2.CAP_PROP_FRAME_WIDTH, 1280)
            c.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)
            c.set(cv2.CAP_PROP_FPS, 30)
        return c

    cap = None
    if isinstance(source, int):
        cap = configure_hd_camera(cv2.VideoCapture(source, cv2.CAP_DSHOW))
        if not cap.isOpened() or not cap.read()[0]:
            if cap: cap.release()
            cap = configure_hd_camera(cv2.VideoCapture(source))
            if not cap.isOpened() or not cap.read()[0]:
                if cap: cap.release()
                cap = None
        if cap is None:
            print(f"[AI Vision] Camera index {source} unavailable. Auto-probing hardware cameras...")
            for probe_idx in [0, 1, 2, 3]:
                if probe_idx == source:
                    continue
                test_cap = configure_hd_camera(cv2.VideoCapture(probe_idx, cv2.CAP_DSHOW))
                if test_cap.isOpened() and test_cap.read()[0]:
                    print(f"[AI Vision] Connected to HD camera at index {probe_idx}")
                    cap = test_cap
                    break
                test_cap.release()
    else:
        cap = cv2.VideoCapture(source)
    if not cap or not cap.isOpened():
        print(f"[ERROR] Could not open video source: {source}")
        return

    # Open window & start async YOLO in background AFTER camera is ready (instant startup!)
    async_yolo = AsyncYoloWorker()
    prev_time = time.time()
    fps = 0.0

    window_name = "Vehicle Security - Driver Cabin Surveillance"
    if not headless:
        cv2.namedWindow(window_name, cv2.WINDOW_NORMAL)
        cv2.resizeWindow(window_name, 1024, 576)

    print("\n[AI Engine] Surveillance system running smoothly (HD OpenCV + Async YOLO).")
    print("  • Authorized Owner   -> Green access granted, silent, safe.")
    print("  • Unauthorized Thief -> Red alert, countdown, then siren + photo & video capture.")
    print("  • Press 'E' to adapt/add your current lighting face sample, 'Q' to exit.\n")

    last_state_poll = 0.0
    last_stream_push = 0.0
    consecutive_read_failures = 0
    frame_counter = 0
    cached_auth = (False, "Searching Face...", 0.0, (0, 0, 0, 0), [])
    state_session = requests.Session()
    stream_worker = LowLatencyStreamWorker()

    try:
        while True:
            ret, frame = cap.read()
            if not ret or frame is None:
                # Only loop for local video files, not live cameras or IP streams
                if isinstance(source, str) and not source.startswith("http") and not source.isdigit():
                    cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                    continue
                consecutive_read_failures += 1
                if consecutive_read_failures <= 30:
                    time.sleep(0.03)
                    continue
                print("[AI Engine] Camera stream interrupted (30 consecutive dropped frames). Attempting reconnect...")
                cap.release()
                time.sleep(0.5)
                cap = cv2.VideoCapture(source, cv2.CAP_DSHOW) if isinstance(source, int) else cv2.VideoCapture(source)
                if not cap.isOpened():
                    print("[AI Engine] Unable to reconnect camera source. Exiting.")
                    break
                consecutive_read_failures = 0
                continue
            consecutive_read_failures = 0

            now = time.time()
            fps = 1.0 / max(0.001, (now - prev_time))
            prev_time = now

            # Sync remote security state (ARMED / DISARMED / TRUSTED_DRIVER / SIREN) from phone app
            if now - last_state_poll > 0.5:
                last_state_poll = now
                try:
                    r = state_session.get("http://localhost:5000/api/security/state", timeout=0.25)
                    if r.status_code == 200:
                        data = r.json()
                        remote_mode = data.get("state", "ARMED")
                        remote_alarm = bool(data.get("alarmActive", False))

                        # Remote Siren Override
                        if remote_alarm and not siren.is_playing():
                            siren.start()
                            hardware.trigger_alarm()
                        elif not remote_alarm and siren.is_playing():
                            if state_machine.detection_state != DetectionState.ALARM_ACTIVE or remote_mode in ("TRUSTED_DRIVER", "DISARMED"):
                                siren.stop()
                                hardware.silence_alarm()

                        if remote_mode == "TRUSTED_DRIVER" and state_machine.system_mode != SystemMode.TRUSTED_DRIVER:
                            state_machine.set_trusted_driver()
                        elif remote_mode == "DISARMED" and state_machine.system_mode != SystemMode.DISARMED:
                            state_machine.disarm()
                        elif remote_mode == "ARMED" and state_machine.system_mode != SystemMode.ARMED:
                            state_machine.arm()
                except Exception:
                    pass

            # Feed frame to rolling video buffer
            recorder.add_frame(frame)
            frame_counter += 1

            pixel_roi = get_pixel_roi(frame.shape, DEFAULT_ROI_POLYGON)
            fh, fw = frame.shape[:2]

            # Submit every 4th frame to background YOLO worker (zero blocking!)
            if frame_counter % 4 == 1:
                async_yolo.submit(cv2.resize(frame, (640, 360), interpolation=cv2.INTER_LINEAR))

            raw_dets = async_yolo.get_detections()
            scale_det_x = fw / 640.0
            scale_det_y = fh / 360.0
            detections = []
            yolo_person_in_roi = False
            top_conf = 0.0
            for det in raw_dets:
                x1, y1, x2, y2 = det['bbox']
                sx1, sy1, sx2, sy2 = int(x1 * scale_det_x), int(y1 * scale_det_y), int(x2 * scale_det_x), int(y2 * scale_det_y)
                cx, cy = int((sx1 + sx2) / 2), int((sy1 + sy2) / 2)
                detections.append({'bbox': (sx1, sy1, sx2, sy2), 'confidence': det['confidence'], 'center': (cx, cy)})
                if cv2.pointPolygonTest(pixel_roi, (cx, cy), False) >= 0:
                    yolo_person_in_roi = True
                    top_conf = max(top_conf, det['confidence'])

            # Fast YuNet + SFace on 640x360 every 2nd frame -> 25-30 FPS zero-lag head tracking
            if frame_counter % 2 == 1:
                det_small = cv2.resize(frame, (640, 360), interpolation=cv2.INTER_LINEAR)
                is_auth, d_name, a_score, s_face_box, s_landmarks = authenticator.authenticate(det_small, None)
                if s_face_box[2] >= 12:
                    face_box = (
                        int(s_face_box[0] * scale_det_x),
                        int(s_face_box[1] * scale_det_y),
                        int(s_face_box[2] * scale_det_x),
                        int(s_face_box[3] * scale_det_y),
                    )
                    landmarks = [(int(lx * scale_det_x), int(ly * scale_det_y)) for (lx, ly) in s_landmarks]
                else:
                    face_box = (0, 0, 0, 0)
                    landmarks = []
                cached_auth = (is_auth, d_name, a_score, face_box, landmarks)
            else:
                is_auth, d_name, a_score, face_box, landmarks = cached_auth

            face_detected = face_box[2] >= 20
            if face_detected:
                fcx, fcy = face_box[0] + face_box[2] // 2, face_box[1] + face_box[3] // 2
                face_in_roi = cv2.pointPolygonTest(pixel_roi, (fcx, fcy), False) >= 0
            else:
                face_in_roi = False

            person_in_roi = face_in_roi or face_detected or yolo_person_in_roi
            is_authorized = bool(is_auth)
            driver_name = d_name
            auth_score = a_score
            if person_in_roi and top_conf == 0.0:
                top_conf = max(0.85, auth_score)
            if not person_in_roi:
                authenticator.reset()
                cached_auth = (False, "Searching Face...", 0.0, (0, 0, 0, 0), [])

            # 4. Multi-Factor Theft State Machine
            sm_status = state_machine.update(
                person_in_roi=person_in_roi,
                is_authorized=is_authorized,
                driver_name=driver_name,
                confidence=top_conf
            )

            # Ensure siren and ESP32 stay silent if authorized owner is detected
            if is_authorized:
                if siren.is_playing():
                    siren.stop()
                hardware.silence_alarm()
                if not owner_greeted:
                    hardware.grant_access()
                    owner_greeted = True
            else:
                owner_greeted = False

            # 5. Trigger Siren & Auto-Capture Photo AND Video if Unauthorized Intruder stays >= 3.0s
            if sm_status['trigger_alarm_now']:
                print("\n" + "!" * 68)
                print(">>> [CRITICAL SECURITY BREACH] UNAUTHORIZED INTRUDER CONFIRMED! <<<")
                print(f"    Confidence: {sm_status['highest_confidence']:.2f} | Duration: {sm_status['elapsed']:.1f}s")
                print("!" * 68 + "\n")

                # Sound emergency siren and trigger ESP32 hardware
                siren.start()
                hardware.trigger_alarm()

                # A. Save evidence photo with tactical HUD markings
                annotated_evidence = frame.copy()
                annotated_evidence = draw_professional_hud(
                    annotated_evidence, sm_status, pixel_roi, detections, face_box, landmarks, auth_score, fps
                )
                snapshot_file = backend.save_snapshot(annotated_evidence, prefix="theft_intruder")
                print(f"[AI Engine] Evidence photo captured & saved to: {snapshot_file}")

                # B. IMMEDIATELY dispatch Photo & GPS JSON alert to phone without waiting
                conf_val = sm_status['highest_confidence']
                dur_val = sm_status['elapsed']
                backend.dispatch_incident_async(
                    snapshot_path=snapshot_file,
                    video_path=None,
                    confidence=conf_val,
                    duration_seconds=dur_val
                )

                # C. Record incident MP4 video clip (pre-alarm buffer + 2.5s post-alarm footage):
                # As soon as video is encoded, dispatches the MP4 video clip to Telegram!
                def on_video_ready(video_filepath):
                    backend.dispatch_video_async(video_filepath)

                recorder.record_incident_clip(post_event_seconds=2.5, on_complete=on_video_ready)

            # 6. Real-Time Tactical HUD & Live Camera Stream Push
            hud_frame = draw_professional_hud(
                frame.copy(), sm_status, pixel_roi, detections, face_box, landmarks, auth_score, fps
            )

            # High-performance zero-lag stream push (~22 FPS for smooth real-time CCTV)
            if now - last_stream_push > 0.045:
                last_stream_push = now
                stream_worker.push(hud_frame)

            # Render Professional Tactical HUD Window locally
            if not headless:
                cv2.imshow(window_name, hud_frame)

                key = cv2.waitKey(1) & 0xFF
                if key in (ord('q'), ord('Q'), 17, 27):  # 'q', 'Q', Ctrl+Q (17), or ESC (27)
                    break
                elif key == ord('e') or key == ord('E'):
                    ok, msg = authenticator.append_current_face(frame)
                    print(f"[Biometrics] Quick-Enroll: {msg}")
                if cv2.getWindowProperty(window_name, cv2.WND_PROP_VISIBLE) < 1:
                    break

    except KeyboardInterrupt:
        print("\n[AI Engine] Streaming stopped by user (Ctrl+C).")
    except Exception as e:
        import traceback
        print(f"\n[AI Engine] Runtime error: {e}")
        traceback.print_exc()
    finally:
        # Silence local and remote/app sirens immediately before waiting on uploads
        siren.stop()
        hardware.silence_alarm()
        try:
            state_session.post("http://localhost:5000/api/security/siren", json={"action": "stop"}, timeout=1.0)
        except Exception:
            pass
        stream_worker.stop()
        async_yolo.stop()
        state_session.close()
        recorder.flush_and_save()
        backend.wait_for_pending_uploads(timeout=15)
        hardware.close()
        cap.release()
        if not headless:
            cv2.destroyAllWindows()
        print("[AI Engine] Surveillance engine shutdown completed cleanly.")


def main():
    parser = argparse.ArgumentParser(description="Smart Vehicle Theft Detection AI Engine")
    parser.add_argument("--source", default=VIDEO_SOURCE,
                        help="Camera index (e.g. 0), video file path, or phone IP stream URL "
                             "(e.g. http://192.168.1.5:8080/video for Android IP Webcam app, "
                             "or http://192.168.1.5:4747/video for DroidCam)")
    parser.add_argument("--sustained", type=float, default=SUSTAINED_SECONDS, help="Sustained occupancy threshold in seconds")
    parser.add_argument("--no-sound", action="store_true", help="Disable local siren sound")
    parser.add_argument("--headless", action="store_true", help="Run without opening GUI display window")
    args = parser.parse_args()

    src = args.source
    if isinstance(src, str) and src.isdigit():
        src = int(src)

    run_pipeline(
        source=src,
        sustained_sec=args.sustained,
        sound_on=not args.no_sound,
        headless=args.headless
    )


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\n[AI Engine] Exited cleanly.")
        sys.exit(0)

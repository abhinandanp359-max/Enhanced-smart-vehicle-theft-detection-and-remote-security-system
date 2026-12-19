"""
ai_engine/web_biometric_service.py
Persistent multi-model OpenCV YuNet + SFace JSON-line worker for real-time website camera
verification and instant in-browser biometric model training/storage.
"""
import os
os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("MKL_NUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")

import sys
import json
import time
import base64
import cv2
import numpy as np

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.dirname(BASE_DIR)
MODELS_DIR = os.path.join(BASE_DIR, "models")
FACES_DIR = os.path.join(BASE_DIR, "authorized_faces")
MODELS_NPY_DIR = os.path.join(FACES_DIR, "models_npy")
DB_JSON_PATH = os.path.join(FACES_DIR, "biometric_models_db.json")
OWNER_PROFILE_PATH = os.path.join(FACES_DIR, "owner_sface_biometrics.npy")
OWNER_PHOTO_PATH = os.path.join(FACES_DIR, "owner_reference.jpg")
DEALER_FLEET_PATH = os.path.join(PROJECT_DIR, "backend", "dealer_fleet.json")
AUTH_DRIVERS_PATH = os.path.join(PROJECT_DIR, "backend", "authorized_drivers.json")

YUNET_PATH = os.path.join(MODELS_DIR, "face_detection_yunet_2023mar.onnx")
SFACE_PATH = os.path.join(MODELS_DIR, "face_recognition_sface_2021dec.onnx")

SFACE_COSINE_THRESHOLD = 0.363
SFACE_L2_THRESHOLD = 1.128


def log_err(msg):
    sys.stderr.write(f"[WebBiometricService] {msg}\n")
    sys.stderr.flush()


def decode_base64_image(data_str):
    if not data_str or not isinstance(data_str, str):
        return None
    if "," in data_str:
        data_str = data_str.split(",", 1)[1]
    try:
        raw = base64.b64decode(data_str)
        arr = np.frombuffer(raw, dtype=np.uint8)
        img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        return img
    except Exception:
        return None


class MultiModelBiometricEngine:
    def __init__(self):
        os.makedirs(FACES_DIR, exist_ok=True)
        os.makedirs(MODELS_NPY_DIR, exist_ok=True)

        if not os.path.exists(YUNET_PATH) or not os.path.exists(SFACE_PATH):
            # Fallback to BiometricAuthenticator download logic if needed
            from ai_engine.biometric_authenticator import BiometricAuthenticator
            _ = BiometricAuthenticator()

        self.face_detector = cv2.FaceDetectorYN.create(
            model=YUNET_PATH,
            config="",
            input_size=(640, 480),
            score_threshold=0.48,
            nms_threshold=0.3,
            top_k=5,
        )
        self.recognizer = cv2.FaceRecognizerSF.create(
            model=SFACE_PATH,
            config="",
        )

        self.models_meta = []
        self.loaded_vectors = {}  # modelId -> { "templates": [...], "centroid": np.ndarray }
        self.load_all_models()

    def _normalize_vec(self, vec):
        if vec is None or vec.size != 128:
            return None
        v = vec.reshape(1, 128).astype(np.float32)
        v /= (np.linalg.norm(v) + 1e-7)
        return v

    def _extract_all_faces(self, bgr_img):
        if bgr_img is None or bgr_img.size == 0:
            return []
        h, w = bgr_img.shape[:2]
        if w < 20 or h < 20:
            return []
        self.face_detector.setInputSize((w, h))
        _, faces = self.face_detector.detect(bgr_img)
        if faces is None or len(faces) == 0:
            return []

        results = []
        for f in faces:
            fx, fy, fw, fh = int(f[0]), int(f[1]), int(f[2]), int(f[3])
            if fw < 18 or fh < 18:
                continue
            landmarks = [[int(f[i]), int(f[i + 1])] for i in range(4, 14, 2)]
            try:
                aligned = self.recognizer.alignCrop(bgr_img, f)
                emb = self.recognizer.feature(aligned)
                norm_emb = self._normalize_vec(emb)
                if norm_emb is not None:
                    results.append({
                        "bbox": [fx, fy, fw, fh],
                        "landmarks": landmarks,
                        "embedding": norm_emb,
                        "area": fw * fh,
                    })
            except Exception:
                continue

        results.sort(key=lambda item: item["area"], reverse=True)
        return results

    def _extract_primary_embeddings(self, bgr_img, augment_flip=False):
        if bgr_img is None:
            return []
        embs = []
        faces = self._extract_all_faces(bgr_img)
        if faces:
            embs.append(faces[0]["embedding"])
        if augment_flip:
            flipped = cv2.flip(bgr_img, 1)
            f_faces = self._extract_all_faces(flipped)
            if f_faces:
                embs.append(f_faces[0]["embedding"])
        return embs

    def _save_db(self):
        with open(DB_JSON_PATH, "w", encoding="utf-8") as f:
            json.dump(self.models_meta, f, indent=2)

    def _npy_path(self, model_id):
        safe_id = "".join(c if c.isalnum() or c in ("_", "-") else "_" for c in str(model_id))
        return os.path.join(MODELS_NPY_DIR, f"{safe_id}.npy")

    def _store_vectors(self, model_id, templates):
        cleaned = [self._normalize_vec(t) for t in templates if self._normalize_vec(t) is not None]
        if not cleaned:
            return 0
        stacked = np.vstack(cleaned)
        centroid = np.mean(stacked, axis=0, keepdims=True).astype(np.float32)
        centroid /= (np.linalg.norm(centroid) + 1e-7)

        filtered = [
            t for t in cleaned
            if float(self.recognizer.match(t, centroid, cv2.FaceRecognizerSF_FR_COSINE)) >= 0.40
        ]
        final_templates = filtered if len(filtered) >= 3 else cleaned
        np.save(self._npy_path(model_id), {
            "templates": final_templates,
            "centroid": centroid,
        })
        self.loaded_vectors[model_id] = {
            "templates": final_templates,
            "centroid": centroid,
        }
        return len(final_templates)

    def load_all_models(self):
        self.models_meta = []
        self.loaded_vectors = {}

        if os.path.exists(DB_JSON_PATH):
            try:
                with open(DB_JSON_PATH, "r", encoding="utf-8") as f:
                    loaded = json.load(f)
                    if isinstance(loaded, list):
                        self.models_meta = loaded
            except Exception as e:
                log_err(f"Error reading {DB_JSON_PATH}: {e}")

        # Load existing vector files for saved metadata
        valid_meta = []
        for entry in self.models_meta:
            mid = entry.get("modelId")
            npy_file = self._npy_path(mid)
            if mid and os.path.exists(npy_file):
                try:
                    data = np.load(npy_file, allow_pickle=True).item()
                    templates = [self._normalize_vec(t) for t in data.get("templates", [])]
                    templates = [t for t in templates if t is not None]
                    centroid = self._normalize_vec(data.get("centroid"))
                    if templates:
                        if centroid is None:
                            centroid = np.mean(np.vstack(templates), axis=0, keepdims=True).astype(np.float32)
                            centroid /= (np.linalg.norm(centroid) + 1e-7)
                        self.loaded_vectors[mid] = {"templates": templates, "centroid": centroid}
                        entry["templateCount"] = len(templates)
                        valid_meta.append(entry)
                except Exception as e:
                    log_err(f"Error loading vectors for {mid}: {e}")
        self.models_meta = valid_meta

        changed = False

        # 1. Auto-import primary owner_sface_biometrics.npy if present
        if os.path.exists(OWNER_PROFILE_PATH) and not any(m.get("modelId") == "owner_primary" for m in self.models_meta):
            try:
                data = np.load(OWNER_PROFILE_PATH, allow_pickle=True).item()
                raw_templates = data.get("templates", [])
                count = self._store_vectors("owner_primary", raw_templates)
                if count > 0:
                    self.models_meta.insert(0, {
                        "modelId": "owner_primary",
                        "ownerName": data.get("name") or "Primary Owner",
                        "plate": "KA-19-MG-2026",
                        "vehicleId": "FLEET_01",
                        "vehicleModel": "Modern Luxury SUV",
                        "role": "Primary Owner (CLI/Trained)",
                        "photo": "owner_reference.jpg" if os.path.exists(OWNER_PHOTO_PATH) else None,
                        "templateCount": count,
                        "source": "sface_profile",
                        "trainedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                    })
                    changed = True
            except Exception as e:
                log_err(f"Could not auto-import owner_sface_biometrics.npy: {e}")

        # 2. Auto-import registered fleet vehicles & authorized drivers photos if not yet embedded
        candidate_sources = []
        if os.path.exists(DEALER_FLEET_PATH):
            try:
                with open(DEALER_FLEET_PATH, "r", encoding="utf-8") as f:
                    for v in json.load(f):
                        if v.get("photo"):
                            candidate_sources.append({
                                "modelId": f"veh_{v.get('id', v.get('plate', 'unknown'))}",
                                "ownerName": v.get("ownerName") or "Vehicle Owner",
                                "plate": v.get("plate") or "UNASSIGNED",
                                "vehicleId": v.get("id") or "",
                                "vehicleModel": v.get("model") or v.get("name") or "Registered Vehicle",
                                "role": "Registered Owner",
                                "photo": v.get("photo"),
                                "trainedAt": v.get("registeredAt") or time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                            })
            except Exception as e:
                log_err(f"Fleet sync notice: {e}")

        if os.path.exists(AUTH_DRIVERS_PATH):
            try:
                with open(AUTH_DRIVERS_PATH, "r", encoding="utf-8") as f:
                    for d in json.load(f):
                        if d.get("photo"):
                            candidate_sources.append({
                                "modelId": d.get("id") or f"drv_{d.get('name', 'driver')}",
                                "ownerName": d.get("name") or "Authorized Driver",
                                "plate": d.get("plate") or "ALL VEHICLES",
                                "vehicleId": d.get("vehicleId") or "",
                                "vehicleModel": d.get("role") or "Authorized Driver",
                                "role": d.get("role") or "Authorized Driver",
                                "photo": d.get("photo"),
                                "trainedAt": d.get("enrolledAt") or time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                            })
            except Exception as e:
                log_err(f"Drivers sync notice: {e}")

        existing_ids = {m.get("modelId") for m in self.models_meta}
        existing_photos = {m.get("photo") for m in self.models_meta if m.get("photo")}

        for src in candidate_sources:
            mid = src["modelId"]
            photo_name = src["photo"]
            if mid in existing_ids:
                continue
            # Avoid duplicating exact same photo if already imported under primary/fleet
            if photo_name in existing_photos and mid.startswith("auth_"):
                continue
            photo_path = os.path.join(FACES_DIR, photo_name)
            if not os.path.exists(photo_path):
                continue
            img = cv2.imread(photo_path)
            embs = self._extract_primary_embeddings(img, augment_flip=True)
            if embs:
                cnt = self._store_vectors(mid, embs)
                if cnt > 0:
                    self.models_meta.append({
                        **src,
                        "templateCount": cnt,
                        "source": "auto_synced_photo",
                    })
                    existing_ids.add(mid)
                    existing_photos.add(photo_name)
                    changed = True

        if changed or not os.path.exists(DB_JSON_PATH):
            self._save_db()

    def enroll(self, payload):
        model_id = payload.get("modelId") or f"model_{int(time.time() * 1000)}"
        owner_name = (payload.get("ownerName") or "Authorized Driver").strip()
        plate = (payload.get("plate") or "UNASSIGNED").strip().upper()
        vehicle_id = payload.get("vehicleId") or ""
        vehicle_model = payload.get("vehicleModel") or "Registered Vehicle"
        role = payload.get("role") or "Registered Owner"
        photo_filename = payload.get("photo") or None
        images_b64 = payload.get("imagesBase64") or []

        all_embs = []
        augment = len(images_b64) < 3
        for img_b64 in images_b64:
            img = decode_base64_image(img_b64)
            embs = self._extract_primary_embeddings(img, augment_flip=augment)
            all_embs.extend(embs)

        if not all_embs and photo_filename:
            p_path = os.path.join(FACES_DIR, photo_filename)
            if os.path.exists(p_path):
                all_embs.extend(self._extract_primary_embeddings(cv2.imread(p_path), augment_flip=True))

        if not all_embs:
            return {
                "ok": False,
                "error": "No clear face detected in the captured images. Ensure good lighting and face the camera.",
                "modelCount": len(self.models_meta),
            }

        # Merge with existing templates if updating the same modelId
        if payload.get("append") and model_id in self.loaded_vectors:
            all_embs = list(self.loaded_vectors[model_id]["templates"]) + all_embs

        cnt = self._store_vectors(model_id, all_embs)
        if cnt == 0:
            return {"ok": False, "error": "Failed to generate SFace embeddings.", "modelCount": len(self.models_meta)}

        entry = {
            "modelId": model_id,
            "ownerName": owner_name,
            "plate": plate,
            "vehicleId": vehicle_id,
            "vehicleModel": vehicle_model,
            "role": role,
            "photo": photo_filename,
            "templateCount": cnt,
            "source": payload.get("source") or "web_biometric_studio",
            "trainedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        }

        idx = next((i for i, m in enumerate(self.models_meta) if m.get("modelId") == model_id), -1)
        if idx >= 0:
            if not entry["photo"]:
                entry["photo"] = self.models_meta[idx].get("photo")
            self.models_meta[idx] = entry
        else:
            self.models_meta.insert(0, entry)

        self._save_db()
        return {
            "ok": True,
            "model": entry,
            "models": self.models_meta,
            "modelCount": len(self.models_meta),
        }

    def delete_model(self, model_id):
        if not model_id:
            return {"ok": False, "error": "modelId required"}
        self.models_meta = [m for m in self.models_meta if m.get("modelId") != model_id]
        self.loaded_vectors.pop(model_id, None)
        npy_file = self._npy_path(model_id)
        if os.path.exists(npy_file):
            try:
                os.remove(npy_file)
            except Exception:
                pass
        self._save_db()
        return {"ok": True, "models": self.models_meta, "modelCount": len(self.models_meta)}

    def verify_frame(self, payload):
        img = decode_base64_image(payload.get("imageBase64"))
        if img is None:
            return {"ok": False, "error": "Invalid image frame"}

        h, w = img.shape[:2]
        detected_faces = self._extract_all_faces(img)

        if not detected_faces:
            return {
                "ok": True,
                "frameWidth": w,
                "frameHeight": h,
                "faceDetected": False,
                "authorized": False,
                "summary": "NO_FACE",
                "trainedModelCount": len(self.models_meta),
                "faces": [],
            }

        out_faces = []
        any_authorized = False

        for df in detected_faces[:3]:
            curr_emb = df["embedding"]
            best_match = None
            best_cos = -1.0
            best_l2 = 999.0

            for meta in self.models_meta:
                mid = meta.get("modelId")
                vec_bundle = self.loaded_vectors.get(mid)
                if not vec_bundle:
                    continue
                templates = vec_bundle["templates"]
                centroid = vec_bundle["centroid"]

                cos_scores = [
                    float(self.recognizer.match(t, curr_emb, cv2.FaceRecognizerSF_FR_COSINE))
                    for t in templates
                ]
                l2_scores = [
                    float(self.recognizer.match(t, curr_emb, cv2.FaceRecognizerSF_FR_NORM_L2))
                    for t in templates
                ]
                max_cos = max(cos_scores) if cos_scores else 0.0
                min_l2 = min(l2_scores) if l2_scores else 999.0
                centroid_sim = float(self.recognizer.match(centroid, curr_emb, cv2.FaceRecognizerSF_FR_COSINE))

                # Allow slightly more flexible centroid for 1-4 web photo captures vs 148 CLI samples
                centroid_req = 0.32 if len(templates) >= 10 else 0.30
                is_model_match = (
                    max_cos >= SFACE_COSINE_THRESHOLD and
                    min_l2 <= SFACE_L2_THRESHOLD and
                    centroid_sim >= centroid_req
                )

                score_rank = max_cos
                if is_model_match and score_rank > best_cos:
                    best_cos = max_cos
                    best_l2 = min_l2
                    best_match = meta
                elif best_match is None and score_rank > best_cos:
                    best_cos = max_cos
                    best_l2 = min_l2

            if best_match is not None:
                any_authorized = True
                disp_conf = round(min(0.99, max(0.82, 0.72 + (best_cos - 0.36) * 0.75)), 3)
                out_faces.append({
                    "bbox": df["bbox"],
                    "landmarks": df["landmarks"],
                    "authorized": True,
                    "status": "AUTHORIZED",
                    "matchedName": best_match.get("ownerName", "Authorized Driver"),
                    "matchedPlate": best_match.get("plate", ""),
                    "matchedModelId": best_match.get("modelId", ""),
                    "confidence": disp_conf,
                    "cosineScore": round(best_cos, 3),
                })
            else:
                disp_conf = round(min(0.45, max(0.04, max(0.0, best_cos) * 0.65)), 3)
                out_faces.append({
                    "bbox": df["bbox"],
                    "landmarks": df["landmarks"],
                    "authorized": False,
                    "status": "UNAUTHORIZED",
                    "matchedName": "Unknown Person",
                    "matchedPlate": "",
                    "matchedModelId": None,
                    "confidence": disp_conf,
                    "cosineScore": round(max(0.0, best_cos), 3),
                })

        return {
            "ok": True,
            "frameWidth": w,
            "frameHeight": h,
            "faceDetected": True,
            "authorized": any_authorized,
            "summary": "AUTHORIZED" if any_authorized else "UNAUTHORIZED",
            "trainedModelCount": len(self.models_meta),
            "faces": out_faces,
        }

    def handle_request(self, req):
        action = req.get("action")
        if action == "ping":
            return {"ok": True, "modelCount": len(self.models_meta), "models": self.models_meta}
        if action == "list_models":
            return {"ok": True, "modelCount": len(self.models_meta), "models": self.models_meta}
        if action == "reload":
            self.load_all_models()
            return {"ok": True, "modelCount": len(self.models_meta), "models": self.models_meta}
        if action == "enroll":
            return self.enroll(req)
        if action == "delete_model":
            return self.delete_model(req.get("modelId"))
        if action == "verify_frame":
            return self.verify_frame(req)
        return {"ok": False, "error": f"Unknown action: {action}"}


def main():
    try:
        engine = MultiModelBiometricEngine()
        # Signal readiness to parent Node process
        sys.stdout.write(json.dumps({"ready": True, "modelCount": len(engine.models_meta)}) + "\n")
        sys.stdout.flush()
    except Exception as exc:
        log_err(f"Fatal initialization error: {exc}")
        sys.stdout.write(json.dumps({"ready": False, "error": str(exc)}) + "\n")
        sys.stdout.flush()
        return

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        req_id = None
        try:
            req = json.loads(line)
            req_id = req.get("reqId")
            res = engine.handle_request(req)
            if req_id is not None:
                res["reqId"] = req_id
        except Exception as exc:
            res = {"ok": False, "error": str(exc)}
            if req_id is not None:
                res["reqId"] = req_id
        sys.stdout.write(json.dumps(res) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()

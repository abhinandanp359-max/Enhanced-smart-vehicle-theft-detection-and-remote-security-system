import os
import sys

# Ensure root is in sys.path
root_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if root_dir not in sys.path:
    sys.path.insert(0, root_dir)

from ai_engine.backend_client import BackendClient
import ai_engine.config as config

print(f"Telegram Token configured: {bool(config.TELEGRAM_BOT_TOKEN)}")
print(f"Telegram Chat ID: {config.TELEGRAM_CHAT_ID}")

client = BackendClient(backend_url="http://localhost:5000/api/incidents", vehicle_id="veh_01")

# Find a snapshot file if any exists in evidence dir
evidence_dir = config.EVIDENCE_DIR
snapshots = [os.path.join(evidence_dir, f) for f in os.listdir(evidence_dir) if f.endswith(('.jpg', '.png'))] if os.path.exists(evidence_dir) else []
snapshot_path = snapshots[0] if snapshots else None

print(f"Using snapshot: {snapshot_path}")

client.dispatch_incident_async(
    snapshot_path=snapshot_path,
    video_path=None,
    confidence=0.96,
    duration_seconds=3.0
)

# Wait for background thread
import time
time.sleep(4)
print("Incident alert dispatch completed.")

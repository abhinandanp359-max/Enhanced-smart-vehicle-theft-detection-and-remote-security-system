import json
import os
import cv2
import numpy as np

with open(os.path.join(os.path.dirname(__file__), 'qr_data.json'), 'r') as f:
    data = json.load(f)

size = data['size']
matrix = np.array(data['matrix'], dtype=np.uint8).reshape((size, size))

# 4 modules white border (standard quiet zone)
border = 4
full_size = size + 2 * border
grid = np.ones((full_size, full_size), dtype=np.uint8) * 255

# matrix has 1 for black, 0 for white
grid[border:border+size, border:border+size] = np.where(matrix == 1, 0, 255)

# Scale up to 400x400
scale = 12
img = cv2.resize(grid, (full_size * scale, full_size * scale), interpolation=cv2.INTER_NEAREST)

base_dir = os.path.dirname(os.path.dirname(__file__))
p1 = os.path.join(base_dir, 'VehicleGuardAI_Mobile_New', 'expo_qr.png')
p2 = os.path.join(base_dir, 'backend', 'public', 'expo_qr.png')

cv2.imwrite(p1, img)
cv2.imwrite(p2, img)
print(f"PNG written successfully to {p1} and {p2} with dimensions {img.shape}")

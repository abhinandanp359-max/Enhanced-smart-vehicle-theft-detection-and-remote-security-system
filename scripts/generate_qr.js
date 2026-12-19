const fs = require('fs');
const path = require('path');
const { toQR } = require('../VehicleGuardAI_Mobile_New/node_modules/toqr');

// Current Expo Go URL
const url = 'exp://10.237.4.170:8081';
const matrix = toQR(url);
const size = Math.round(Math.sqrt(matrix.length)); // 25
const border = 4;
const fullSize = size + border * 2; // 33

// 1. Generate SVG
const scale = 10;
let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${fullSize * scale} ${fullSize * scale}" width="${fullSize * scale}" height="${fullSize * scale}" shape-rendering="crispEdges">
  <rect width="100%" height="100%" fill="#ffffff"/>
`;

for (let y = 0; y < size; y++) {
  for (let x = 0; x < size; x++) {
    if (matrix[y * size + x] === 1) {
      svg += `  <rect x="${(x + border) * scale}" y="${(y + border) * scale}" width="${scale}" height="${scale}" fill="#000000"/>\n`;
    }
  }
}
svg += '</svg>';

fs.writeFileSync(path.join(__dirname, '..', 'VehicleGuardAI_Mobile_New', 'expo_qr.svg'), svg);
fs.writeFileSync(path.join(__dirname, '..', 'backend', 'public', 'expo_qr.svg'), svg);

// 2. Output 2D array json for python to render high-res PNG
const data = {
  url,
  size,
  matrix: Array.from(matrix)
};
fs.writeFileSync(path.join(__dirname, 'qr_data.json'), JSON.stringify(data));
console.log('SVG generated successfully for URL:', url);

FROM node:20-slim

WORKDIR /app

COPY backend/package*.json ./backend/
RUN cd backend && npm install --omit=dev

COPY backend ./backend
RUN mkdir -p /app/ai_engine/evidence /app/backend/data /app/backend/authorized_faces /app/backend/vehicle_images

WORKDIR /app/backend
ENV NODE_ENV=production
EXPOSE 5000

CMD ["node", "server.js"]

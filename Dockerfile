FROM node:24-slim AS build
WORKDIR /src
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ .
RUN npm run build
FROM python:3.14-slim
WORKDIR /homeapp
COPY backend/requirements.txt backend/
RUN pip install --no-cache-dir -r backend/requirements.txt
COPY backend/app backend/app
COPY backend/config backend/config
COPY sql sql
COPY model/两室一厅一厨一卫.json model/
COPY launch.py .
COPY --from=build /src/dist frontend/dist
CMD ["python","launch.py"]

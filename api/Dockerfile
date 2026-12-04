FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
# Ảnh đánh giá ghi vào uploads/: gắn volume vào /app/uploads để không mất khi dựng lại image.
RUN useradd --create-home app && mkdir uploads && chown app uploads
USER app
# Image dùng để chạy thật: thiếu khoá băm thì dừng. IP người gọi chỉ do app/services/identity.py
# đọc theo TRUSTED_PROXIES, nên tắt phần tự đọc tiêu đề proxy của uvicorn.
ENV APP_ENV=production
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --no-access-log --no-proxy-headers"]

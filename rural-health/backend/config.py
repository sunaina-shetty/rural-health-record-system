"""
Configuration loader for the Unified Rural Health Record Management System.
Reads values from environment variables or a local .env file.
"""
import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")
ENV_FILE = BASE_DIR / ".env"
load_dotenv(ENV_FILE, override=True)


class Config:
    # Flask session & security settings
    SECRET_KEY = os.getenv("SECRET_KEY", "rural-health-dev-secret-change-in-prod")
    DEBUG = os.getenv("FLASK_DEBUG", "True").lower() in ("1", "true", "yes")
    PORT = int(os.getenv("FLASK_PORT", "5000"))

    # Cookie settings suitable for localhost React <-> Flask session auth
    SESSION_COOKIE_NAME = "rural_health_session"
    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SAMESITE = "Lax"
    SESSION_COOKIE_SECURE = os.getenv("SESSION_COOKIE_SECURE", "False").lower() == "true"

    # CORS settings
    FRONTEND_ORIGIN = os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")

    # MySQL database settings
    DB_HOST = os.getenv("DB_HOST", "127.0.0.1")
    DB_PORT = int(os.getenv("DB_PORT", "3306"))
    DB_USER = os.getenv("DB_USER", "root")
    DB_HOST = os.getenv("DB_HOST", "127.0.0.1").strip()
    DB_PORT = int(os.getenv("DB_PORT", "3306").strip())
    DB_USER = os.getenv("DB_USER", "root").strip()
    DB_PASSWORD = os.getenv("DB_PASSWORD", "")
    DB_NAME = os.getenv("DB_NAME", "rural_health_db")
    DB_NAME = os.getenv("DB_NAME", "rural_health_db").strip()
    DB_POOL_NAME = "rural_health_pool"
    DB_POOL_SIZE = max(15, min(32, int(os.getenv("DB_POOL_SIZE", "20"))))

    # File upload settings
    UPLOAD_FOLDER = str((BASE_DIR / os.getenv("UPLOAD_FOLDER", "uploads")).resolve())
    MAX_CONTENT_LENGTH = int(os.getenv("MAX_CONTENT_LENGTH_MB", "10")) * 1024 * 1024
    ALLOWED_EXTENSIONS = {"png", "jpg", "jpeg", "webp", "tif", "tiff", "bmp"}

    # Tesseract OCR executable path
    TESSERACT_CMD = os.getenv(
        "TESSERACT_CMD", r"C:\Program Files\Tesseract-OCR\tesseract.exe"
    )


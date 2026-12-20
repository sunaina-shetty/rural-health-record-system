"""
app.py - Main Flask application entry point for the
Unified Rural Health Record Management System.

Data flow:
  React Form -> JavaScript (fetch) -> Flask API -> db.py -> MySQL Database
"""
import os
from flask import Flask, jsonify, redirect, request
from flask_cors import CORS
from mysql.connector import Error as MySQLError

from config import Config
import db

from routes.auth import auth_bp
from routes.patients import patients_bp
from routes.visits import visits_bp
from routes.prescriptions import prescriptions_bp
from routes.consent import consent_bp
from routes.emergency import emergency_bp
from routes.ocr import ocr_bp
from routes.sync import sync_bp
from routes.admin import admin_bp
from routes.sql_lab import sql_lab_bp


def create_app():
    app = Flask(__name__)
    app.config["SECRET_KEY"] = Config.SECRET_KEY
    app.config["SESSION_COOKIE_NAME"] = Config.SESSION_COOKIE_NAME
    app.config["SESSION_COOKIE_HTTPONLY"] = Config.SESSION_COOKIE_HTTPONLY
    app.config["SESSION_COOKIE_SAMESITE"] = Config.SESSION_COOKIE_SAMESITE
    app.config["SESSION_COOKIE_SECURE"] = Config.SESSION_COOKIE_SECURE
    app.config["MAX_CONTENT_LENGTH"] = Config.MAX_CONTENT_LENGTH

    # Ensure uploads directory exists
    os.makedirs(Config.UPLOAD_FOLDER, exist_ok=True)

    # Allow credentialed cross-origin requests from the React Vite dev server
    CORS(
        app,
        supports_credentials=True,
        origins=[
            Config.FRONTEND_ORIGIN,
            "http://127.0.0.1:5173",
            "http://localhost:5173",
        ],
    )

    # Register modular route blueprints
    app.register_blueprint(auth_bp)
    app.register_blueprint(patients_bp)
    app.register_blueprint(visits_bp)
    app.register_blueprint(prescriptions_bp)
    app.register_blueprint(consent_bp)
    app.register_blueprint(emergency_bp)
    app.register_blueprint(ocr_bp)
    app.register_blueprint(sync_bp)
    app.register_blueprint(admin_bp)
    app.register_blueprint(sql_lab_bp)

    @app.route("/", methods=["GET"])
    def index():
        # Redirect browser visitors from Flask root to the React frontend app
        return redirect(Config.FRONTEND_ORIGIN, code=302)

    @app.route("/favicon.ico", methods=["GET"])
    def favicon():
        return "", 204

    @app.route("/api/health", methods=["GET"])
    def health():
        return jsonify({"status": "ok", "service": "Unified Rural Health Record Management System"})

    @app.route("/api/db-test", methods=["GET"])
    def db_test():
        result = db.test_connection()
        return jsonify(result), (200 if result["connected"] else 500)

    @app.errorhandler(MySQLError)
    def handle_mysql_error(err):
        if getattr(err, "errno", None) == 1045:
            return jsonify({
                "error": "Database authentication failed. Please set your MySQL DB_PASSWORD in backend/.env and restart the backend."
            }), 503
        if getattr(err, "errno", None) == 1049:
            return jsonify({
                "error": "Database 'rural_health_db' not found. Please run backend/schema.sql and backend/seed.sql in MySQL first."
            }), 503
        return jsonify({"error": f"Database error: {err.msg}"}), 500

    @app.errorhandler(413)
    def file_too_large(_err):
        return jsonify({"error": "File is too large. Maximum allowed upload size is 10 MB."}), 413

    @app.errorhandler(404)
    def not_found(_err):
        if request.path.startswith("/api/"):
            return jsonify({"error": "API endpoint not found."}), 404
        return redirect(Config.FRONTEND_ORIGIN, code=302)

    @app.errorhandler(500)
    def server_error(_err):
        return jsonify({"error": "Internal server error. Check that MySQL is configured in backend/.env."}), 500

    return app


app = create_app()

if __name__ == "__main__":
    # Safe startup DB connection check (never prints DB_PASSWORD)
    db_status = db.test_connection()
    if db_status["connected"]:
        print(
            f"[DB CHECK OK] Connected to MySQL {db_status['mysql_version']} "
            f"({Config.DB_USER}@{Config.DB_HOST}:{Config.DB_PORT}/{Config.DB_NAME}) "
            f"with {len(db_status['tables'])} base tables."
        )
    else:
        print(
            f"[DB CHECK FAILED] {Config.DB_USER}@{Config.DB_HOST}:{Config.DB_PORT}/{Config.DB_NAME} "
            f"(DB_PASSWORD set={bool(Config.DB_PASSWORD)}) -> {db_status['error']}"
        )
    app.run(host="0.0.0.0", port=Config.PORT, debug=Config.DEBUG)


"""
db.py - Centralized MySQL Connector/Python database layer.

Data flow:
  React Form -> JavaScript (fetch) -> Flask API -> db.py -> MySQL Database

Features:
  - Connection pooling (mysql.connector.pooling)
  - Parameterized query helpers (fetch_all, fetch_one, execute, execute_many)
  - Transaction context manager (commit on success, rollback on error)
  - Standalone connection test: `python db.py --test`
"""
import argparse
import sys
import threading
import time
from contextlib import contextmanager
from decimal import Decimal
from datetime import date, datetime, timedelta
import json

import mysql.connector
from mysql.connector import Error, PoolError, pooling

from config import Config

_pool = None
_pool_lock = threading.Lock()


def get_pool():
    """Lazily initialize and return a thread-safe MySQL connection pool."""
    global _pool
    if _pool is None:
        with _pool_lock:
            if _pool is None:
                _pool = pooling.MySQLConnectionPool(
                    pool_name=Config.DB_POOL_NAME,
                    pool_size=Config.DB_POOL_SIZE,
                    pool_reset_session=True,
                    host=Config.DB_HOST,
                    port=Config.DB_PORT,
                    user=Config.DB_USER,
                    password=Config.DB_PASSWORD,
                    database=Config.DB_NAME,
                    charset="utf8mb4",
                    collation="utf8mb4_unicode_ci",
                    autocommit=False,
                )
    return _pool


def get_connection(retries=30, delay=0.1):
    """Borrow a connection from the pool, waiting briefly if all slots are busy."""
    last_err = None
    for _ in range(retries):
        try:
            return get_pool().get_connection()
        except PoolError as err:
            last_err = err
            time.sleep(delay)
    raise last_err if last_err else PoolError("Failed getting connection; pool exhausted")


def serialize_row(row):
    """Convert MySQL types (datetime, date, Decimal, bytes, timedelta) for JSON."""
    if row is None:
        return None
    if isinstance(row, dict):
        result = {}
        for k, v in row.items():
            if isinstance(v, datetime):
                result[k] = v.strftime("%Y-%m-%d %H:%M:%S")
            elif isinstance(v, date):
                result[k] = v.strftime("%Y-%m-%d")
            elif isinstance(v, timedelta):
                result[k] = str(v)
            elif isinstance(v, Decimal):
                result[k] = float(v)
            elif isinstance(v, (bytes, bytearray)):
                result[k] = v.decode("utf-8", errors="replace")
            else:
                result[k] = v
        return result
    return row


def fetch_all(query, params=None):
    """Execute a parameterized SELECT query and return all rows as dicts."""
    conn = get_connection()
    cursor = None
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute(query, params or ())
        rows = cursor.fetchall()
        return [serialize_row(r) for r in rows]
    finally:
        if cursor:
            cursor.close()
        conn.close()


def fetch_one(query, params=None):
    """Execute a parameterized SELECT query and return the first row as a dict."""
    conn = get_connection()
    cursor = None
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute(query, params or ())
        row = cursor.fetchone()
        return serialize_row(row)
    finally:
        if cursor:
            cursor.close()
        conn.close()


def execute(query, params=None, return_lastrowid=True):
    """Execute a parameterized INSERT/UPDATE/DELETE and commit immediately."""
    conn = get_connection()
    cursor = None
    try:
        cursor = conn.cursor()
        cursor.execute(query, params or ())
        conn.commit()
        return cursor.lastrowid if return_lastrowid else cursor.rowcount
    except Exception:
        conn.rollback()
        raise
    finally:
        if cursor:
            cursor.close()
        conn.close()


def execute_with_rowcount(query, params=None):
    """Execute a parameterized DML statement and return (lastrowid, rowcount)."""
    conn = get_connection()
    cursor = None
    try:
        cursor = conn.cursor()
        cursor.execute(query, params or ())
        conn.commit()
        return cursor.lastrowid, cursor.rowcount
    except Exception:
        conn.rollback()
        raise
    finally:
        if cursor:
            cursor.close()
        conn.close()


def call_procedure(proc_name, args=()):
    """Call a MySQL stored procedure safely and return its result sets."""
    conn = get_connection()
    cursor = None
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.callproc(proc_name, args)
        rows = []
        for result in cursor.stored_results():
            rows.extend([serialize_row(r) for r in result.fetchall()])
        return rows
    finally:
        if cursor:
            cursor.close()
        conn.close()


@contextmanager
def transaction():
    """
    Context manager for atomic multi-statement MySQL transactions.

    Usage:
        with transaction() as (conn, cursor):
            cursor.execute("INSERT INTO Visits ...", (...))
            visit_id = cursor.lastrowid
            cursor.execute("INSERT INTO Diagnoses ...", (visit_id, ...))
        # Automatically commits on clean exit, rolls back on any exception.
    """
    conn = get_connection()
    cursor = conn.cursor(dictionary=True)
    try:
        conn.start_transaction()
        yield conn, cursor
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        cursor.close()
        conn.close()


def fetch_raw_columns_and_rows(query, params=None):
    """Execute a query and return (columns, rows) for SQL Query Lab."""
    conn = get_connection()
    cursor = None
    try:
        cursor = conn.cursor(dictionary=True)
        cursor.execute(query, params or ())
        if cursor.description:
            columns = [desc[0] for desc in cursor.description]
            rows = [serialize_row(r) for r in cursor.fetchall()]
            return columns, rows, cursor.rowcount
        conn.commit()
        return [], [], cursor.rowcount
    finally:
        if cursor:
            cursor.close()
        conn.close()


def test_connection():
    """Verify MySQL connectivity, database presence, tables, and row counts."""
    info = {
        "host": Config.DB_HOST,
        "port": Config.DB_PORT,
        "user": Config.DB_USER,
        "database": Config.DB_NAME,
        "connected": False,
        "mysql_version": None,
        "tables": [],
        "table_counts": {},
        "error": None,
    }
    try:
        conn = mysql.connector.connect(
            host=Config.DB_HOST,
            port=Config.DB_PORT,
            user=Config.DB_USER,
            password=Config.DB_PASSWORD,
            database=Config.DB_NAME,
        )
        cursor = conn.cursor()
        cursor.execute("SELECT VERSION()")
        info["mysql_version"] = cursor.fetchone()[0]
        cursor.execute("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'")
        tables = [row[0] for row in cursor.fetchall()]
        info["tables"] = tables
        for tbl in tables:
            cursor.execute(f"SELECT COUNT(*) FROM `{tbl}`")
            info["table_counts"][tbl] = cursor.fetchone()[0]
        info["connected"] = True
        cursor.close()
        conn.close()
    except Error as err:
        info["error"] = str(err)
    return info


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="MySQL Database Helper & Test")
    parser.add_argument("--test", action="store_true", help="Test MySQL connection")
    args = parser.parse_args()

    if args.test or len(sys.argv) == 1:
        result = test_connection()
        print(json.dumps(result, indent=2))
        sys.exit(0 if result["connected"] else 1)


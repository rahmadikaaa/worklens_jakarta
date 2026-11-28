"""Usage: python -m import_api [--port 8100] [--host 127.0.0.1]

The database comes from WORKLENS_DB (never guessed). Without it the server runs, the preview shows what would
happen, and the import action stays disabled. Uploads live in a private temporary folder that is removed on exit.
"""
from __future__ import annotations

import argparse
import json
import logging
import sys

from .server import make_server
from .service import ImportService


class _JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        data = {"level": record.levelname, "msg": record.getMessage()}
        data.update({k: v for k, v in record.__dict__.items() if k in ("event", "upload_id", "job_id", "code", "error", "size")})
        return json.dumps(data)


def main() -> int:
    parser = argparse.ArgumentParser(prog="import_api")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8100)
    args = parser.parse_args()
    handler = logging.StreamHandler(sys.stderr)
    handler.setFormatter(_JsonFormatter())
    logging.getLogger("worklens").addHandler(handler)
    logging.getLogger("worklens").setLevel(logging.INFO)
    service = ImportService()
    state = service.status()["database"]["state"]
    try:
        server = make_server(service, args.host, args.port)
    except OSError:
        service.close()
        print(f"Port {args.port} is already in use. Another WorkLens import service may be running. "
              "Stop it first (Ctrl+C in its terminal), or choose another port with --port.", file=sys.stderr)
        return 1
    print(f"WorkLens import API on http://{args.host}:{args.port}  (database: {state})", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        service.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())

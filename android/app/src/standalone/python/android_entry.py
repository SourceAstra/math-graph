"""Android Chaquopy entrypoint: starts desktop/server.py in-process on 127.0.0.1."""
from __future__ import annotations

import os
import socket
import sys
import threading
from pathlib import Path

_LOCK = threading.Lock()
_STARTED_PORT: int = 0


def _pick_port(preferred: int = 8765) -> int:
    for port in (preferred, 0):
        try:
            with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
                sock.bind(("127.0.0.1", port))
                return int(sock.getsockname()[1])
        except OSError:
            continue
    raise RuntimeError("无法在 127.0.0.1 上分配可用监听端口")


def start_server(data_dir: str, app_dir: str, log_file: str) -> int:
    global _STARTED_PORT
    with _LOCK:
        if _STARTED_PORT > 0:
            return _STARTED_PORT

        os.environ["MATH_ATLAS_DATA"] = data_dir
        os.environ["MATH_ATLAS_APP_DIR"] = app_dir
        os.environ["MATH_ATLAS_LOG_FILE"] = log_file

        here = str(Path(__file__).resolve().parent)
        if here not in sys.path:
            sys.path.insert(0, here)

        import uvicorn
        import server

        port = _pick_port(8765)
        config = uvicorn.Config(
            server.app,
            host="127.0.0.1",
            port=port,
            log_level="warning",
            loop="asyncio",
            http="h11",
            access_log=False,
        )
        srv = uvicorn.Server(config)
        # Running inside a daemon thread: disable signal.signal() registration.
        srv.install_signal_handlers = lambda: None

        thread = threading.Thread(target=srv.run, name="math-graph-uvicorn", daemon=True)
        thread.start()
        _STARTED_PORT = port
        return port

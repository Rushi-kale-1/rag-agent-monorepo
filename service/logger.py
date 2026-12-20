"""Process-wide service logging, scoped to one application lifespan."""

import logging
import os
from pathlib import Path
from threading import RLock


class _SafeFormatter(logging.Formatter):
    def formatException(self, exc_info):
        # External libraries can include credentials, URLs or document data in errors.
        return f"{exc_info[0].__name__} (details omitted)"


class ServiceLogger:
    _instance = None
    _lock = RLock()

    def __new__(cls):
        with cls._lock:
            if cls._instance is None:
                cls._instance = super().__new__(cls)
                cls._instance.logger = logging.getLogger("rag_service")
                cls._instance.logger.setLevel(logging.INFO)
                cls._instance.logger.propagate = False
                cls._instance.path = None
                cls._instance.handler = None
            return cls._instance

    def start(self, directory=None):
        with self._lock:
            if self.handler is not None:
                return
            directory = Path(directory) if directory else Path(__file__).resolve().parent / "logs"
            directory.mkdir(parents=True, exist_ok=True)
            # An uncatchable termination cannot run shutdown cleanup. Remove logs
            # belonging to processes that no longer exist on the next startup.
            for old in directory.glob("service-*.log"):
                try:
                    pid = int(old.stem.removeprefix("service-"))
                    os.kill(pid, 0)
                except ProcessLookupError:
                    old.unlink(missing_ok=True)
                except (ValueError, PermissionError):
                    continue
            self.path = directory / f"service-{os.getpid()}.log"
            handler = logging.FileHandler(self.path, mode="w", encoding="utf-8")
            os.chmod(self.path, 0o600)
            handler.setFormatter(_SafeFormatter("%(asctime)s %(levelname)s [%(threadName)s] %(message)s"))
            self.logger.addHandler(handler)
            self.handler = handler

    def stop(self):
        with self._lock:
            if self.handler is None:
                return
            self.logger.removeHandler(self.handler)
            self.handler.close()
            self.handler = None
            self.path.unlink(missing_ok=True)
            self.path = None


def get_logger():
    return ServiceLogger().logger

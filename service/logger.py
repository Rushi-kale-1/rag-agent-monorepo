"""Process-wide Loguru logging, scoped to one application lifespan."""

import logging
import os
import sys
from pathlib import Path
from threading import RLock

from loguru import logger as loguru

# Replace Loguru's default sink with lifespan-managed sinks below.
loguru.remove(0)


class _LoguruHandler(logging.Handler):
    def emit(self, record):
        message = record.getMessage()
        if record.exc_info:
            # Exception messages from external libraries may contain secrets.
            message += f"\n{record.exc_info[0].__name__} (details omitted)"
        loguru.bind(worker=record.threadName, service_log=True).log(record.levelname, "{}", message)


class ServiceLogger:
    _instance = None
    _lock = RLock()

    def __new__(cls):
        with cls._lock:
            if cls._instance is None:
                cls._instance = super().__new__(cls)
                instance = cls._instance
                instance.logger = logging.getLogger("rag_service")
                instance.logger.setLevel(logging.INFO)
                instance.logger.propagate = False
                instance.path = None
                instance.handler = None
                instance.sinks = []
            return cls._instance

    def start(self, directory=None):
        with self._lock:
            if self.handler is not None:
                return
            directory = Path(directory) if directory else Path(__file__).resolve().parent / "logs"
            directory.mkdir(parents=True, exist_ok=True)
            for old in directory.glob("service-*.log"):
                try:
                    os.kill(int(old.stem.removeprefix("service-")), 0)
                except ProcessLookupError:
                    old.unlink(missing_ok=True)
                except (ValueError, PermissionError):
                    continue
            self.path = directory / f"service-{os.getpid()}.log"
            fd = os.open(self.path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            os.fchmod(fd, 0o600)
            self.file = os.fdopen(fd, "w", encoding="utf-8")
            fmt = "{time:YYYY-MM-DD HH:mm:ss.SSS} {level: <8} [{extra[worker]}] {message}"
            filter_service = lambda record: record["extra"].get("service_log", False)
            try:
                self.sinks.append(loguru.add(self.file, format=fmt, filter=filter_service, colorize=False))
                self.sinks.append(loguru.add(sys.stderr, format=fmt, filter=filter_service, colorize=sys.stderr.isatty()))
                self.handler = _LoguruHandler()
                self.logger.addHandler(self.handler)
            except Exception:
                for sink in self.sinks:
                    loguru.remove(sink)
                self.sinks = []
                self.file.close()
                self.path.unlink(missing_ok=True)
                self.path = None
                raise

    def stop(self):
        with self._lock:
            if self.handler is None:
                return
            self.logger.removeHandler(self.handler)
            self.handler.close()
            self.handler = None
            for sink in self.sinks:
                loguru.remove(sink)
            self.sinks = []
            self.file.close()
            self.path.unlink(missing_ok=True)
            self.path = None


def get_logger():
    return ServiceLogger().logger

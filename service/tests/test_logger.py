import tempfile
import unittest
from contextlib import redirect_stderr
from io import StringIO
from pathlib import Path
from unittest.mock import patch

from service.logger import ServiceLogger, get_logger


class ServiceLoggerTests(unittest.TestCase):
    def tearDown(self):
        ServiceLogger().stop()

    def test_singleton_writes_current_run_and_removes_file(self):
        with tempfile.TemporaryDirectory() as directory:
            manager = ServiceLogger()
            self.assertIs(manager, ServiceLogger())
            manager.start(directory)
            path = manager.path
            get_logger().info("worker received document")
            self.assertIn("worker received document", path.read_text())
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
            manager.stop()
            self.assertFalse(path.exists())
            manager.start(directory)
            self.assertNotIn("worker received document", manager.path.read_text())

    def test_exception_details_are_not_logged_and_stale_logs_are_removed(self):
        with tempfile.TemporaryDirectory() as directory:
            stale = Path(directory) / "service-99999999.log"
            stale.write_text("old run")
            manager = ServiceLogger()
            with patch("service.logger.os.kill", side_effect=ProcessLookupError):
                manager.start(directory)
            self.assertFalse(stale.exists())
            try:
                raise ValueError("sensitive detail")
            except ValueError:
                get_logger().exception("Operation failed")
            text = manager.path.read_text()
            self.assertIn("ValueError", text)
            self.assertNotIn("sensitive detail", text)

    def test_worker_activity_is_visible_in_service_terminal(self):
        with tempfile.TemporaryDirectory() as directory, redirect_stderr(StringIO()) as terminal:
            manager = ServiceLogger()
            manager.start(directory)
            get_logger().info("worker received document")
            self.assertIn("worker received document", terminal.getvalue())
            manager.stop()
            self.assertEqual(len(manager.logger.handlers), 0)


if __name__ == "__main__":
    unittest.main()

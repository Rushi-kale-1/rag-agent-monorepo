"""Start the local API and UI, and stop their process groups together."""
import os
import signal
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
processes = []
stopping = False
exit_signal = None


def stop(signum, _frame):
    global stopping, exit_signal
    stopping = True
    if exit_signal is None:
        exit_signal = signum
    signal_groups(signum)


def signal_groups(signum):
    for process in processes:
        try:
            os.killpg(process.pid, signum)
        except ProcessLookupError:
            pass
        except PermissionError:
            if process.poll() is None:
                process.send_signal(signum)


def main():
    signal.signal(signal.SIGINT, stop)
    signal.signal(signal.SIGTERM, stop)
    try:
        processes.append(subprocess.Popen(
            [sys.executable, "-m", "uvicorn", "service.main:app", "--workers", "1"],
            cwd=ROOT, start_new_session=True,
        ))
        if stopping:
            return 128 + exit_signal
        processes.append(subprocess.Popen(
            [str(ROOT / "ui/node_modules/.bin/next"), "dev"],
            cwd=ROOT / "ui", start_new_session=True,
        ))
        print("Starting API on http://localhost:8000 and UI on http://localhost:3000. Press Ctrl+C to stop both.", flush=True)
        while not stopping:
            for process in processes:
                if process.poll() is not None:
                    print("A service stopped; stopping the other.", file=sys.stderr, flush=True)
                    return process.returncode or 1
            time.sleep(0.2)
        return 128 + exit_signal
    finally:
        signal_groups(signal.SIGTERM)
        deadline = time.monotonic() + 10
        for process in processes:
            try:
                process.wait(timeout=max(0, deadline - time.monotonic()))
            except subprocess.TimeoutExpired:
                pass
        for process in processes:
            # A process group may still contain children after its leader exits.
            try:
                os.killpg(process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            except PermissionError:
                if process.poll() is None:
                    process.kill()
        for process in processes:
            process.wait()


if __name__ == "__main__":
    sys.exit(main())

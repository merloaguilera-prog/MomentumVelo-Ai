"""Retry only Maven HTTP 429; preserve every Android build and lint check."""
import subprocess
import sys
import time
from pathlib import Path

COMMAND = ['bash', 'gradlew', '--no-daemon', '--console=plain', '--max-workers=2',
           'assembleDebug', 'bundleRelease', 'lintRelease']

def build(run=subprocess.run, sleep=time.sleep):
    for attempt in range(3):
        result = run(COMMAND, cwd=Path(__file__).resolve().parent,
                     stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        print(result.stdout or '', end='', flush=True)
        if result.returncode == 0:
            return 0
        if 'Received status code 429 from server' not in (result.stdout or '') or attempt == 2:
            return result.returncode
        delay = 15 * (attempt + 1)
        print(f'Maven rate limit; retry {attempt + 2}/3 in {delay}s. Checks remain unchanged.', flush=True)
        sleep(delay)
    return 1

if __name__ == '__main__':
    sys.exit(build())

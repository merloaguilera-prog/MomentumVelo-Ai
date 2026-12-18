"""Verify an AAB against the expected Play upload certificate, without signing it."""
import argparse
import re
import subprocess
import sys
from pathlib import Path

def verify(bundle, expected, run=subprocess.run):
    expected = expected.replace(':', '').strip().upper()
    if not re.fullmatch(r'[0-9A-F]{64}', expected):
        raise ValueError('Expected SHA-256 fingerprint must contain 64 hex digits')
    if not Path(bundle).is_file():
        raise ValueError('Bundle does not exist')
    result = run(['jarsigner', '-verify', '-verbose', '-certs', str(bundle)],
                 capture_output=True, text=True, env={'PATH': __import__('os').environ['PATH'], 'LC_ALL': 'C'})
    output = result.stdout + result.stderr
    if result.returncode or 'jar verified.' not in output or 'unsigned entries' in output.lower():
        raise ValueError('Bundle signature missing, invalid or incomplete')
    cert = run(['keytool', '-J-Duser.language=en', '-J-Duser.country=US',
                '-printcert', '-jarfile', str(bundle)], capture_output=True, text=True)
    fingerprints = re.findall(r'SHA256:\s*([0-9A-Fa-f:]+)', cert.stdout)
    if cert.returncode or not fingerprints or fingerprints[0].replace(':', '').upper() != expected:
        raise ValueError('Upload certificate does not match expected fingerprint')
    return True

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('bundle')
    parser.add_argument('expected_sha256')
    args = parser.parse_args()
    try:
        verify(args.bundle, args.expected_sha256)
        print('Bundle signature and expected upload certificate verified.')
    except (ValueError, OSError) as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)

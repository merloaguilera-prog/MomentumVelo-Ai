import importlib.util
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

spec = importlib.util.spec_from_file_location('verify_bundle', Path(__file__).with_name('verify-release-bundle.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class SignatureTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.bundle = Path(self.temp.name) / 'test.aab'
        self.bundle.touch()
        self.expected = 'AB' * 32

    def result(self, stdout='', returncode=0):
        return SimpleNamespace(stdout=stdout, stderr='', returncode=returncode)

    def test_matching_certificate(self):
        run = Mock(side_effect=[self.result('jar verified.'), self.result('SHA256: ' + ':'.join(['AB'] * 32))])
        self.assertTrue(module.verify(self.bundle, self.expected, run))
        self.assertEqual(run.call_count, 2)

    def test_unsigned_or_invalid(self):
        for result in [self.result('jar is unsigned.'), self.result('jar verified. unsigned entries'), self.result('jar verified.', 1)]:
            run = Mock(return_value=result)
            with self.assertRaises(ValueError):
                module.verify(self.bundle, self.expected, run)
            self.assertEqual(run.call_count, 1)

    def test_wrong_certificate(self):
        run = Mock(side_effect=[self.result('jar verified.'), self.result('SHA256: ' + 'CD' * 32)])
        with self.assertRaises(ValueError):
            module.verify(self.bundle, self.expected, run)

    def test_invalid_fingerprint(self):
        run = Mock()
        with self.assertRaises(ValueError):
            module.verify(self.bundle, 'invalid', run)
        run.assert_not_called()

    def test_missing_bundle(self):
        run = Mock()
        with self.assertRaises(ValueError):
            module.verify(self.bundle.with_name('missing.aab'), self.expected, run)
        run.assert_not_called()

if __name__ == '__main__':
    unittest.main()

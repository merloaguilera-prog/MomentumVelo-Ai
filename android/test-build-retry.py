import importlib.util
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

spec = importlib.util.spec_from_file_location('build_retry', Path(__file__).with_name('build-with-retry.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class RetryTests(unittest.TestCase):
    def test_rate_limit_then_success(self):
        run = Mock(side_effect=[SimpleNamespace(returncode=1, stdout='Received status code 429 from server'), SimpleNamespace(returncode=0, stdout='BUILD SUCCESSFUL')])
        sleep = Mock()
        self.assertEqual(module.build(run, sleep), 0)
        self.assertEqual(run.call_count, 2)
        sleep.assert_called_once_with(15)
        self.assertEqual(run.call_args.args[0][-3:], ['assembleDebug', 'bundleRelease', 'lintRelease'])
    def test_compilation_error_fails_without_retry(self):
        run = Mock(return_value=SimpleNamespace(returncode=7, stdout='Compilation failed'))
        sleep = Mock()
        self.assertEqual(module.build(run, sleep), 7)
        self.assertEqual(run.call_count, 1)
        sleep.assert_not_called()
    def test_persistent_rate_limit_stays_failed(self):
        run = Mock(return_value=SimpleNamespace(returncode=1, stdout='Received status code 429 from server'))
        sleep = Mock()
        self.assertEqual(module.build(run, sleep), 1)
        self.assertEqual(run.call_count, 3)
        self.assertEqual([x.args[0] for x in sleep.call_args_list], [15, 30])

if __name__ == '__main__':
    unittest.main()

"""Exercise installation/update only in temporary fake simulator folders."""
import pathlib
import struct
import subprocess
import tempfile
import unittest

INSTALL = pathlib.Path(__file__).resolve().parents[1] / 'plugin/scripts/install.sh'


class PluginInstallTests(unittest.TestCase):
    def test_install_update_backup_and_preserve_proof(self):
        with tempfile.TemporaryDirectory(prefix='bm-install-') as temp:
            root = pathlib.Path(temp)
            sim = root / 'Fake X-Plane'
            package = root / 'package'
            (sim / 'Resources/plugins').mkdir(parents=True)
            (sim / 'X-Plane-x86_64').write_text('fixture only')
            for sub in ['lin_x64', 'assets', 'profiles']:
                (package / sub).mkdir(parents=True)
            binary = package / 'lin_x64/BMAirPassengers.xpl'
            header = bytearray(20)
            header[:6] = b'\x7fELF\x02\x01'
            struct.pack_into('<HH', header, 16, 3, 62)
            binary.write_bytes(header + b'old fixture only')
            (package / 'assets/seated-passenger.obj').write_text('fixture')
            (package / 'profiles/c172-sp-1244.json').write_text('{}')
            def run(mode):
                return subprocess.run(['bash', str(INSTALL), str(sim), str(package), mode], capture_output=True, text=True)
            self.assertEqual(run('--update').returncode, 1)
            result = run('--install')
            self.assertEqual(result.returncode, 0, result.stderr)
            destination = sim / 'Resources/plugins/BMAirPassengers'
            old = (destination / 'lin_x64/BMAirPassengers.xpl').read_bytes()
            self.assertEqual(run('--install').returncode, 1)
            (destination / 'proof.mode').touch()
            (destination / 'simple-model.mode').touch()
            binary.write_bytes(header + b'new fixture only')
            result = run('--update')
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertTrue((destination / 'proof.mode').is_file())
            self.assertTrue((destination / 'simple-model.mode').is_file())
            self.assertEqual((destination / 'lin_x64/BMAirPassengers.xpl').read_bytes(), binary.read_bytes())
            backups = list((sim / 'Output/BMAirPassengers-backups').glob('update.*/BMAirPassengers'))
            self.assertEqual(len(backups), 1)
            self.assertEqual((backups[0] / 'lin_x64/BMAirPassengers.xpl').read_bytes(), old)
            (destination / 'BM-AIR-PASSENGERS.txt').write_text('unrelated plugin')
            self.assertEqual(run('--update').returncode, 1)
            self.assertEqual((destination / 'lin_x64/BMAirPassengers.xpl').read_bytes(), binary.read_bytes())


if __name__ == '__main__':
    unittest.main()

import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import urllib.request
import venv

home = Path(os.environ.get("TEMPO_KOKORO_HOME", Path.home() / ".tempo" / "kokoro"))
home.mkdir(parents=True, exist_ok=True)
venv.EnvBuilder(with_pip=True).create(home / "venv")
python = home / "venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
subprocess.run([python, "-m", "pip", "install", "kokoro-onnx==0.6.1", "langdetect==1.0.9"], check=True)
base = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/"
for name, digest in {
    "kokoro-v1.0.int8.onnx": "6e742170d309016e5891a994e1ce1559c702a2ccd0075e67ef7157974f6406cb",
    "voices-v1.0.bin": "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d",
}.items():
    dest = home / name
    if dest.exists() and hashlib.sha256(dest.read_bytes()).hexdigest() == digest:
        continue
    with tempfile.NamedTemporaryFile(dir=home, delete=False) as output:
        tmp = Path(output.name)
    try:
        urllib.request.urlretrieve(base + name, tmp)
        if hashlib.sha256(tmp.read_bytes()).hexdigest() != digest:
            sys.exit("Invalid download: " + name)
        tmp.replace(dest)
    finally:
        tmp.unlink(missing_ok=True)
shutil.copyfile(Path(__file__).with_name("speak.py"), home / "speak.py")

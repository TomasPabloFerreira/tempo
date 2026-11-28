# Tempo

Tempo is an open-source chess analysis workspace in development. It is an independent fork of [T3 Code](https://github.com/pingdotgg/t3code), unaffiliated with T3 Tools, Inc.

Tempo stores local server data in `~/.tempo`. An explicit `TEMPO_HOME` or `--base-dir` selects another directory.

Game reviews can narrate each coaching note locally with [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M). One-time setup on the Tempo server uses Python 3.11 and the command `python3.11 scripts/kokoro/setup.py`. This downloads the runtime, model and voices into `~/.tempo/kokoro`. Set `TEMPO_KOKORO_HOME` for both setup and the server to use a different location. **Play game review** starts narration automatically. The speaker button mutes it.

[FAQ](docs/user/faq.md) · [MIT license](LICENSE) · [Upstream trademark notice](TRADEMARK.md)

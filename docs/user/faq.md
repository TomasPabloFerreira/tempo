# Tempo FAQ

## Can Tempo and T3 Code use the same computer?

Yes. Tempo keeps its local server data in `~/.tempo`. T3 Code uses `~/.t3`. Each app has its own conversations and settings by default.

## Where does Tempo store my conversations?

The server stores its database under `~/.tempo/userdata` by default. To choose a different location, Tempo accepts `TEMPO_HOME` or an explicit `--base-dir`.

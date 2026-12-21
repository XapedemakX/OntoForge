# OntoForge on your PC {#pc}

OntoForge runs on your computer with no account, no key and no Internet once installed: double-click `OntoForge.exe` (Windows) and the browser opens on a ready-to-query example. It is the same application as the online version: editor, conformance, SHACL, analysis and arbitration, exports (OGS included), queries (guided, Guess game), single Krakie, local triplestore.

## Requirements {#pc-prerequis}

- **Windows 10 or 11** (64-bit): nothing else to install. No Python, no Docker, no Java (a minimal Java is bundled for the reasoner).
- A recent browser (Edge, Chrome, Firefox). About 300 to 400 MB of disk for the program folder (Java included; 273 MB measured on Linux), plus your data.
- Linux and macOS: no executable provided; see [Linux and macOS](#pc-linux-macos).
- OWL 2 DL reasoner ("Reason with HermiT" button): it uses the Java **bundled** in the program folder (`jre`), before any Java installed on the PC; the Windows PATH is not modified.

## Where to find the executable {#pc-ou-trouver}

The Windows application is a **folder** (`OntoForge.exe` and its files, Java included), with no zip, stored in the repository under `dist/windows/` with **Git LFS**. Install Git LFS (`git lfs install`), clone or update the repository: the folder is complete. Without LFS you only get small "pointer" files. Size: about 300 to 400 MB.

As long as `dist/windows/` only holds `LISEZMOI.md`, no executable has been built: it is built on Windows, on demand (manual workflow "Build OntoForge.exe (Windows)", `commit_to_repo` box, on the `build/windows-exe` branch). Nothing is committed without that action. GitHub's Git LFS storage and bandwidth quotas: TO BE VERIFIED before regular publishing.

## Start in 3 steps {#pc-lancer}

1. Get the application folder (see [Where to find the executable](#pc-ou-trouver)) and put it wherever you like (for example `C:\Tools\OntoForge`). No zip to unpack.
2. Double-click `OntoForge.exe`. A black window opens: it is the engine, leave it open. On first launch Windows may ask you to allow the program (see [SmartScreen warning](#pc-smartscreen)). The firewall should ask nothing: OntoForge only listens on this machine (TO BE VERIFIED on a real Windows machine).
3. The browser opens by itself on the project **AutoMaint (exemple sur ce PC)**, Queries screen. If not, the address is shown in the window (`http://127.0.0.1:` followed by the port).

The port is the first free one from 8088. To force one: `OntoForge.exe --port 9000`.

## The example, step by step {#pc-exemple}

The AutoMaint project (car maintenance: 24 classes, SHACL shapes) is created on first launch, with its demo data (40 vehicles, 120 repair orders) already loaded in the project's local triplestore.

1. **Queries**: type "vehicles repaired by Camille"; the guided sentence appears; pick the project's local triplestore as the source; run. Compare the SPARQL, Cypher and Curiosity versions. The Guess tab is on.
2. **Conformance** then **SHACL**: validate the triplestore data (no violation expected on the demo set).
3. **Analysis**: pick Neo4j or Curiosity, read the "auto / to arbitrate / lost" findings. **Exports**: Cypher DDL, OGS export, `Schema.cs`.
4. Then create your own project (**Projects**, "New project"): it lives next to the example.

## Where is my data {#pc-donnees}

Everything is in one folder, `OntoForge` in your home folder (`C:\Users\<you>\OntoForge`). To change it: `OntoForge.exe --home D:\MyData\OntoForge` (or the `ONTOFORGE_HOME` variable).

| Subfolder | Content |
|---|---|
| `data` | projects, versions, settings |
| `keys` | key that encrypts saved secrets (for example an API key you add yourself) |
| `triplestore` | local triplestore; it rebuilds itself, no need to back it up |
| `run`, `logs` | state of the running instance, log |

**Backup**: close OntoForge, copy `data` and `keys` (or the whole folder) elsewhere. To restore, put them back. No telemetry: nothing leaves your machine; the assistant runs in `mock` mode (no key, no network) until you add a provider yourself in Settings.

## Stop {#pc-arret}

- Close the black window, or type `q` then Enter in it, or Ctrl+C. The stop is clean: data is written before exit.
- From another window: `OntoForge.exe --stop` (it drops a stop signal, it kills no process).
- `OntoForge.exe --status` tells whether the instance runs. A second double-click while it runs just reopens the browser.

## Update {#pc-maj}

Update the repository (`git pull`, with Git LFS installed) then replace your application folder with the new `dist/windows/` (or put it next to the old one), after closing OntoForge. Your data is not in the program folder: it is found as it was. Copy `data` before a major update.

## Windows troubleshooting {#pc-depannage}

| Symptom | What to do |
|---|---|
| "Windows protected your PC" | see [SmartScreen warning](#pc-smartscreen) |
| The window closes at once | run `OntoForge.exe` from PowerShell (`cd` to the folder, then `.\OntoForge.exe`) to read the message; also check `logs\ontoforge.log` |
| "Port N is already in use" | you asked for `--port N`: pick another, or drop the option |
| The browser does not open | open the address shown in the window |
| The antivirus quarantines the program | unsigned executable built with PyInstaller (false positives are common): add the folder to the exclusions; do not turn the antivirus off |
| Slow first start (10 to 30 s) | normal: the antivirus scans the files; later launches are faster |
| The triplestore looks empty | close and relaunch: the example reloads its data when needed |
| The HermiT reasoner is "unavailable" | the `jre` folder next to `OntoForge.exe` was deleted or quarantined by the antivirus: restore it, or fetch the folder again |

## SmartScreen warning {#pc-smartscreen}

The executable is not signed (code signing is paid). On first launch Windows SmartScreen may show "Windows protected your PC". That message is expected for any unsigned, little-used program. Check where the file comes from (your own build, or the version published by the team), then "More info" and "Run anyway". If you downloaded the workflow artifact (GitHub serves it as a zip), you can also right-click, Properties, "Unblock" before unzipping.

## Security {#pc-securite}

- OntoForge listens on **127.0.0.1 only**: no other device on the network can connect. The API also refuses any request whose address is not `127.0.0.1`, `localhost` or `[::1]` with the right port, any write request coming from another website and any API request (`/api/…`, reads included) triggered by another website (protection against a visited website aiming at your local instance; a link from another website to the OntoForge page still opens normally); inherited environment variables that would open the instance (public mode, authentication, CORS, proxies) are ignored; `/docs` is closed. There is no login page, because only your machine reaches it; anyone else using your Windows session can open the instance while it runs.
- The application's network protections stay on for the SPARQL endpoints and LLM providers you declare.
- The bundled Java is only started by the HermiT reasoner, on ontologies you load yourself; keep it up to date by rebuilding the package when Temurin ships a fix.
- Windows-specific limit: the memory and CPU-time caps on isolated computations (SHACL, local triplestore queries) are not applied (the maximum delay still is). On Linux and macOS they are.

## Build the executable {#pc-construire}

For the team: the executable is built **on Windows** (PyInstaller does not cross-compile). Either the GitHub workflow "Build OntoForge.exe (Windows)" (manual run), or:

```powershell
py -3.12 -m venv .venv-pc ; .\.venv-pc\Scripts\activate
pip install -c backend\constraints.txt "backend[reasoner]" -r deploy\pc\requirements-build.txt
python deploy\pc\make_jre.py --out jre-pc
python deploy\pc\build_exe.py --jre jre-pc
```

Result: `dist-pc\OntoForge\OntoForge.exe` (folder, fast start). `--onefile` produces a single `OntoForge.exe`: handier to hand over, but each launch must first extract itself (slower, more antivirus false positives). `make_jre.py` downloads Eclipse Temurin 21 (GPLv2 with Classpath exception, redistribution allowed), **checks its SHA-256** given by the Adoptium API (response format: TO BE VERIFIED), then builds a minimal Java with `jlink` (about 55 MB); the licence text (`jre\legal`) stays with the distributed folder. Node.js 22 is needed to build the front. The build is **on demand**: nothing is published. Check: `python tools\recette\l91_pc.py --exe dist-pc\OntoForge\OntoForge.exe --reason` (really runs HermiT with the bundled Java).

Code signing (planned for later, not done): buy a code-signing certificate, then sign `OntoForge.exe` with `signtool sign /fd SHA256 /tr <timestamp> /td SHA256 /f <certificate>` after the build, never putting the certificate in the repository (workflow secret). The SmartScreen warning then fades gradually as the file earns reputation.

## Linux and macOS {#pc-linux-macos}

From the sources: `./deploy/pc/ontoforge-pc.sh` (Python 3.11 or later, and Node.js 22 on first launch; Internet needed that once). Same options, same `~/OntoForge` folder, stop with `./deploy/pc/ontoforge-pc.sh stop`. Optional variables: `ONTOFORGE_PC_VENV` (the script's Python environment, default `~/OntoForge/venv`), `ONTOFORGE_PC_JRE` (folder of a Java to use for HermiT) and `ONTOFORGE_PORT`. Alternative: Docker, see the README (`docker compose up --build`, http://localhost:8088).

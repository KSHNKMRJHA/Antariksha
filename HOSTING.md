# Live & Free Hosting Guide for Antariksha v1.0

Antariksha pairs a **Python 3 backend (`server.py`)** (SPICE DE430 / Kepler ephemerides, SGP4 satellite propagation, 34 catalog parsers, astronomy coordinate math, `/health`) with an interactive **Three.js + WebGL2 frontend**.

Because of that architecture, Antariksha needs a **Python/Docker web host** (not a static-only HTML host like GitHub Pages or Netlify). You can deploy Antariksha in two sizes:

1. **Full Curated Standalone (`final/v1.0` · ~1.25 GB)**: Includes JPL `de430.bsp` SPICE ephemeris, all 34 Digital Universe catalogs (`sdss.speck` 277 MB, `MilkyWayPoints.off` 201 MB), `tiangong.glb` (131 MB), `ISS.fbx` (23 MB), high-res planetary/sky textures, and constellation artwork.
2. **Lite Cloud Edition (Git `main` or `--profile lite` · ~75–130 MB)**: Uses built-in **Keplerian fallback (`1800–2050`)**, procedural/standard 3D planets, belts, moons, and smaller catalogs/feeds—automatically selected by `server.py` when `de430.bsp` is absent, and easily inside **512 MB RAM** free-tier containers.

---

## Side-by-Side Comparison of Free Hosting Options

| Platform | Free Compute & RAM | Storage / Repo Limit | Bandwidth / Quota | Sleep / Idle Policy | Card Required? | Best Antariksha Mode |
|---|---|---|---|---|---|---|
| **1. Hugging Face Spaces (Docker)** | **2 vCPU · 16 GB RAM** | **50 GB** ephemeral disk (~1 GB Space Git limit; pull >1 GB assets from HF Dataset) | Generous fair-use | Sleeps after **48h** idle | **No** | **Full 1.25 GB Bundle** (best zero-card RAM/CPU) |
| **2. Oracle Cloud Always Free (VPS)** | **2 ARM OCPUs · 12 GB RAM** (or 2× 1 GB AMD VMs) | **200 GB** persistent Block Storage | **10 TB/month** egress | **Never sleeps (24/7)** (avoid total inactivity) | Card / Identity check ($0 Always Free) | **Full 1.25 GB or Raw 15 GB** (best always-on) |
| **3. Render (Web Service)** | `<1` shared CPU · **512 MB RAM** | Ephemeral deploy | **750 hrs/mo** · **5 GB/mo** egress | Sleeps after **15 min** idle | **No** | **Lite Mode** via `render.yaml` |
| **4. Koyeb (Docker / Web)** | `0.1` vCPU · **512 MB RAM** | **2 GB SSD** (no persistent volumes) | Free tier included | Scales to zero after **1h** idle | **Yes** (~$29 temp hold) | **Lite Mode** (longest no-sleep window on 512 MB) |
| **5. Railway (Free Plan)** | Trial `$5/30d` -> **`$5/mo` Free credit** (`0.5 GB` RAM, `1` vCPU/svc) | **0.5 GB volume + 10 GB bucket** | Metered inside `$5/mo` credit | Sleeps after **5–10 min** idle | **No** | **Lite Mode** |
| **6. Fly.io (Free Allowance)** | Up to 3 `shared-cpu-1x` Machines (`$5/mo` credit w/ card) | Volumes up to **5 GB** | Inside `$5/mo` credit | Stops in 5m without card; runs continuously within `$5` w/ card | **Yes** (after 7-day `$1` trial) | **Lite / Custom Docker** |
| **7. Google Cloud Run** | Serverless (up to 32 GB RAM configurable) | Stateless container image | **2M req/mo**, 180k vCPU-s, **1 GB NA egress/mo** | Scale-to-zero (cold starts) | **Yes** (GCP Billing) | **Lite** or **R2-backed Full** |
| **8. Cloudflare R2 (Asset CDN)** | Object Storage (pair with #3–#7) | **10 GB/mo** Standard | **Unlimited ZERO egress fees**, 10M reads/mo | Always on (`custom domain` recommended over `r2.dev`) | **No** (card only if exceeding free/add-on) | Hosts large textures/GLB/FBX for free |
| **9. Cloudflare Quick Tunnel / PC** | Your local CPU/RAM | Your full local `final/v1.0` or 15 GB folder | Unlimited local | Live while your PC runs | **No** | **Full Live Demos** in 30 seconds |

### Why NOT GitHub Pages, Netlify, Vercel Static, or PythonAnywhere Free?
- **GitHub Pages / Cloudflare Pages / Vercel Static**: Serve static HTML/CSS/JS only and cannot run Antariksha's Python HTTP API (`server.py` SPICE/Kepler/SGP4/catalog engine) without porting the backend APIs into static pre-generated JSON or WebAssembly.
- **PythonAnywhere Beginner Free**: Limited to **512 MiB total disk**, WSGI-only web apps, outbound domain whitelist, and monthly manual renewal—too constrained for Antariksha's `ThreadingHTTPServer`, large textures, and binary `.glb`/`.fbx` models.

---

## Step-by-Step Deployment Guides

### Option A — Hugging Face Spaces (Recommended Zero-Card Free Full Demo)

Hugging Face Spaces `CPU Basic` gives **16 GB RAM and 50 GB runtime disk** for free using the included `Dockerfile` (`PORT=7860`, non-root UID `1000`).

1. Create a new Space on <https://huggingface.co/new-space>:
   - **SDK**: `Docker` (Blank template)
   - **Hardware**: `CPU basic (free)`
2. Because Space Git repositories cap around ~1 GB while `final/v1.0` is ~1.25 GB, either:
   - **Split Data cleanly (Recommended)**: Upload `final/v1.0/data/openspace-0.22.1` to a free public Hugging Face **Dataset** repo, add a small download step in `Dockerfile` (or `start.sh`) at container start, and push the lightweight app code (`~75 MB`) to your Space repo!
   - **Or Trim Under 1 GB**: Omit the 2 largest optional catalog files (`sdss.speck` 277 MB + `MilkyWayPoints.off` 201 MB) so the curated `final/v1.0` folder is **~775 MB**, initialize `git lfs track "*.bsp" "*.glb" "*.fbx" "*.png" "*.jpg" "*.speck"`, and `git push` straight to the Space!

---

### Option B — Oracle Cloud Always Free ARM VPS (Best 24/7 Always-On Full Hosting)

1. Provision an **Ubuntu 24.04 ARM (`VM.Standard.A1.Flex`, 2 OCPUs / 12 GB RAM)** or AMD Micro instance in your home region (`Always Free` eligible).
2. Open TCP ports `80` / `443` in Oracle Security List + `ufw`.
3. Upload `final/v1.0/` via `scp`/`rsync` (or clone + copy `data/openspace-0.22.1`), then run with Docker or `systemd`:
   ```bash
   cd v1.0
   docker build -t antariksha:v1.0 .
   docker run -d --restart unless-stopped -p 8000:7860 --name antariksha antariksha:v1.0
   ```
4. Place **Caddy** or **Nginx** in front for automatic free **Let's Encrypt HTTPS**.

---

### Option C — Render (`render.yaml`, 1-Click Free GitHub Auto-Deploy — Lite Mode)

1. Push your `Antariksha` repository to GitHub.
2. In the Render Dashboard, choose **New + -> Blueprint** and select `KSHNKMRJHA/Antariksha`.
3. Render reads [`render.yaml`](render.yaml) automatically:
   - **Runtime**: Python `3.12.8`
   - **Build**: `pip install -r requirements.txt`
   - **Start**: `python server.py` (auto-binds `0.0.0.0:$PORT`)
   - **Health Check**: `/health`
4. Notice: Since GitHub excludes `data/openspace-0.22.1`, `server.py` automatically starts in **Kepler Fallback Mode** (`1800–2050`), fitting easily within Render's 512 MB free RAM.

---

### Option D — Instant Live Demo From Your Windows PC (Cloudflare Tunnel)

Need to share your exact **full local workstation observatory** (all 34 catalogs, ISS/Tiangong 3D, DE430 SPICE, Indian observatories) live in 30 seconds with zero upload?

1. Double-click `final/v1.0/Launch_Antariksha.bat` (or run `python server.py` in `final/v1.0`).
2. Install `cloudflared` (`winget install Cloudflare.cloudflared`) and run:
   ```powershell
   cloudflared tunnel --url http://127.0.0.1:8000
   ```
3. Share the generated `https://*.trycloudflare.com` URL immediately!

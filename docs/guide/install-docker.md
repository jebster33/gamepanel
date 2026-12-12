# Install with Docker

A ready-made image is published at `ghcr.io/jebster33/gamepanel` for x86 and ARM, so there is nothing to build. The panel runs in one container and starts each game server as a sibling container through the Docker socket.

```bash
mkdir gamepanel && cd gamepanel
curl -fsSLO https://raw.githubusercontent.com/jebster33/gamepanel/main/docker-compose.yml
sudo mkdir -p /var/lib/gamepanel
docker compose up -d
```

Image tags:

- `latest`: the newest code on main.
- A version, like `2.5.0` or `2.5`: a release. Put it in the compose file's `image:` line to stay on it.

The same image works without Compose:

```bash
docker run -d --name gamepanel --restart unless-stopped --network host \
  -v /var/lib/gamepanel:/var/lib/gamepanel \
  -v /var/run/docker.sock:/var/run/docker.sock \
  ghcr.io/jebster33/gamepanel:latest
```

Open **http://&lt;this machine&gt;:8420** and create your admin account ([First setup](first-setup.md)).

## Read this first

- **The Docker socket.** The compose file mounts `/var/run/docker.sock` because that is how the panel starts games. Whoever controls the panel then controls Docker on the host, which is the same as root. Keep admin accounts to people you trust and turn on two-factor sign-in.
- **Same path inside and outside.** The data folder is mounted at the same path on both sides (`/var/lib/gamepanel`). Game containers are started by the host's Docker, which resolves a server folder by its host path. If you change one side, change the other and `GP_DATA_DIR`.
- **Host networking.** `network_mode: host` (Linux) makes every game port work without listing it. On Docker Desktop (Windows, macOS) host networking does not behave the same way: publish the ports you need instead, and expect to open them by hand.
- **No Docker socket?** Remove the mount and the panel runs games as plain processes inside its own container. That works but gives up per-server isolation and limits, and the container only has the tools in the image.
- **Updating:** `docker compose pull && docker compose up -d`. Your data folder is untouched. Update by pulling the image rather than from the panel's Settings, since a container starts again from its image.
- **Building it yourself:** clone the repository, replace the compose file's `image:` line with `build: .`, and run `docker compose up -d --build`.
- This is not a replacement for the normal installer on a dedicated Linux box ([install on Linux](install-linux.md)), which is simpler and gives the firewall integration.

Platform guides built on this: [Unraid](install-unraid.md), [TrueNAS SCALE](install-truenas.md), [Proxmox](install-proxmox.md). None of these were tested on live systems here.

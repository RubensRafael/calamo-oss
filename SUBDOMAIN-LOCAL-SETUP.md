# Local Development: Subdomain Routing Setup

Calamo now uses **subdomain-based routing** exclusively. Every project is accessed
via `{project-slug}.{base-domain}` instead of `/{project-slug}/api/...`.

In production this works automatically (e.g. `myteam-myproject.calamo.dev`).
In local development you need to configure your environment so that wildcard
subdomains of `localhost` resolve to `127.0.0.1`.

---

## Manual steps

### 1. Configure environment variables

**`apps/hawk/.env`**

Set `NODE_ENV=development`. hawk resolves the project slug from the trusted
`x-project-slug` header (injected by nginx in prod) and only falls back to
parsing the `*.localhost` subdomain when `NODE_ENV=development`. With any other
value that fallback is disabled and local subdomain requests resolve to nothing.

`HAWK_PUBLIC_URL=http://localhost:3001` is fine — project URLs build as
`http://{slug}.localhost:3001`.

**`apps/macaw/.env.local`**

Replace (or add) the API base domain variable:

```bash
# Remove (or leave empty):
# NEXT_PUBLIC_API_URL=http://localhost:3001

# Add:
NEXT_PUBLIC_API_BASE_DOMAIN=localhost:3001
```

Macaw will now build project URLs as `http://{slug}.localhost:3001/api/...`.

---

### 2. Enable wildcard subdomains on Linux / WSL

By default, only `localhost` resolves to `127.0.0.1`. Subdomains like
`myteam-myproject.localhost` do **not** resolve without extra configuration.

#### Option A — `dnsmasq` (recommended for Linux / WSL 2)

`dnsmasq` is a lightweight DNS server that can resolve all `.localhost`
subdomains to `127.0.0.1`.

```bash
# Install
sudo apt-get update && sudo apt-get install -y dnsmasq

# Add a wildcard rule
echo "address=/.localhost/127.0.0.1" | sudo tee /etc/dnsmasq.d/localhost-wildcard.conf

# Restart the service
sudo systemctl restart dnsmasq
```

> **WSL 2 extra step** — WSL uses its own `/etc/resolv.conf`. Add `127.0.0.1`
> as the first nameserver so queries hit dnsmasq before falling through to the
> Windows resolver:
>
> ```bash
> # Disable auto-generation of resolv.conf
> echo "[network]" | sudo tee -a /etc/wsl.conf
> echo "generateResolvConf = false" | sudo tee -a /etc/wsl.conf
>
> # Write a custom resolv.conf
> sudo tee /etc/resolv.conf <<EOF
> nameserver 127.0.0.1
> nameserver 8.8.8.8
> EOF
> ```
>
> Restart WSL (`wsl --shutdown` from Windows, then reopen).

Verify:

```bash
ping -c 1 myteam-myproject.localhost
# Should resolve to 127.0.0.1
```

#### Option B — `/etc/hosts` entries (quick-and-dirty, no wildcard)

If you only have a few project slugs and don't want to install dnsmasq, add
them manually to `/etc/hosts`:

```
127.0.0.1  myteam-myproject.localhost
127.0.0.1  anotherteam-anotherproject.localhost
```

This is tedious because every new project slug requires a new entry.

#### Option C — `mkcert` + a local proxy (advanced)

For HTTPS in local dev you can combine a wildcard certificate from `mkcert`
with a reverse proxy such as `caddy` or `nginx`:

```bash
# Install mkcert
sudo apt-get install -y libnss3-tools
curl -Lo /usr/local/bin/mkcert https://github.com/FiloSottile/mkcert/releases/latest/download/mkcert-v*-linux-amd64
sudo chmod +x /usr/local/bin/mkcert
mkcert -install

# Create a wildcard cert for localhost
mkcert "*.localhost"
```

Then configure Caddy or nginx to terminate TLS and proxy to hawk on port 3001.
This is only needed if your MCP client requires `https://`.

---

### 3. Test that routing works

Once wildcard DNS is set up:

```bash
# Hawk must be running on port 3001
curl -H "Authorization: ******" \
  http://myteam-myproject.localhost:3001/api/widgets
```

In macaw, project API calls and the MCP endpoint URL shown in the UI will use
the subdomain form automatically once `NEXT_PUBLIC_API_BASE_DOMAIN` is set.

---

### 4. Running hawk e2e tests

The e2e tests do **not** need wildcard DNS. They use the `x-project-slug` HTTP
header to pass the slug directly to hawk, bypassing subdomain resolution.
Tests run against `localhost` without any DNS changes:

```bash
npm run test:backend --workspace apps/hawk
```

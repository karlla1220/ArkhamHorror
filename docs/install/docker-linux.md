# Installing with Docker on Linux

Install [Docker](https://www.docker.com/), then run:

```
curl -fsSL https://raw.githubusercontent.com/karlla1220/ArkhamHorror/main/install.sh | bash
```

This creates an `arkham-horror/` directory, downloads the required files, generates
a database password, and starts the app. Open http://localhost:3000 when it's done.

The script will ask if you want to download game images (~2.9 GB). If you skip
this step, cards show without art until you run the `fetch-images` service. To load
them from upstream's server instead, end the command with `| ARKHAM_IMAGE_CDN=1 bash`.

The [README](../../README.md#i-just-want-to-try-this-out-on-my-computer)
has the other ways to install it.

# Share it publicly

You can turn your family into a website for any web host, publish it with GitHub
Pages, or show it at a family gathering with no internet connection.

> **A static site is public.** (Static means the site is plain files, with no program behind it.) Anyone
> who has its address can see it, and addresses get forwarded, bookmarked and
> found. Before you publish, read [Living people](living.md) and check
> what the site contains. If only your family should see it, [share it
> privately](share-private.md) instead.

## Build the site

```sh
kinlight site my-family --out marsh-sky
```

This writes a complete website into the folder `marsh-sky`: the viewer, your
family in its shared form, and a small settings file. Everything in it is meant to
be published. Nothing else from your family folder is in it: no original pictures,
no hidden photo information, and no details withheld from living people.

Each page says "Made with Kinlight" in a corner, with a link to Kinlight's source
code. [The license](#the-license) is why.

If you have published before, read [Publish again](#publish-again) first. Then
upload the *contents* of `marsh-sky` to any host that serves plain files. The site
needs no server program and no database.

Open the site through a web address, not by double-clicking `index.html`. Browsers
do not let a page opened straight from disk load the files the sky is made of.

## GitHub Pages

GitHub Pages can build and publish the site every time you commit to your family's
repository. These steps need the family repository set up in [Keep your data](keeping.md), with its `flake.nix`.

> **Check who can see the repository.** GitHub's free plan only publishes Pages
> from a *public* repository. A public repository shows everyone your whole family
> folder: original pictures with their hidden location data, research notes, and
> every detail of the living. It also shows its whole history, so anything you take
> out of the sky later can still be read there.
>
> Keep the family repository private. Either use a GitHub plan that publishes Pages
> from private repositories, or build the site yourself and push only the built
> site to a separate public repository.

With a private repository on a plan that allows it:

1. In the repository on GitHub, open **Settings**, then **Pages**, and set the
   source to **GitHub Actions**.
2. Add this file to the repository as `.github/workflows/sky.yml`:

   ```yaml
   name: Publish the sky
   on:
     push:
       branches: [main]
     workflow_dispatch:
   permissions:
     contents: read
     id-token: write
     pages: write
   jobs:
     deploy:
       runs-on: ubuntu-latest
       environment:
         name: github-pages
         url: ${{ steps.deployment.outputs.page_url }}
       steps:
         - uses: actions/checkout@v4
           with:
             lfs: true
         - uses: cachix/install-nix-action@v31
         - run: nix run .#check
         - run: nix run .#site -- --out _site
         - uses: actions/upload-pages-artifact@v3
           with:
             path: _site
         - id: deployment
           uses: actions/deploy-pages@v4
   ```

3. Commit and push. The **Actions** tab shows the run. When it finishes, the
   **Pages** settings page shows the site's address.

If `kinlight check` finds an error, the run stops before anything is published.

## Other hosts

Any host that serves a folder of files works, such as Netlify, Cloudflare Pages, a
university web space or a home server. Build the site, then upload the contents of
the output folder. Follow the host's own instructions for uploading a folder.

## Publish again

**Replace the whole site. Do not copy the new files over the old ones.** The
pictures and the family's data in `bundle/` are named after their contents, so a
changed sky has files with new names. If you copy them over the old site, the
earlier files stay. The sky no longer uses those, but anyone who has their
addresses can still open them: everything the earlier sky said about someone, and
every picture you have since taken out.

- **If you copy files to the host yourself**, by FTP or into a folder, first empty
  the site's folder there, or at least its `bundle/` folder. Then upload.
- **On your own computer**, `kinlight site` replaces the folder for you.
- **Other hosts** take a whole folder in one step. This guide cannot promise which
  of them remove what the last upload left, so test yours:

  1. Before you build again, note the name of the file in `bundle/` that starts
     with `data.`.
  2. Change something in a person's file, build and upload.
  3. In a private window, open the old name, as in
     `https://sky.example/bundle/data.4f1a9c2e7b30.json`. The host should say that
     it is not found. If the file opens, delete the old files on the host.

This matters most after you take out something about a living person. It does not
reach copies that people have saved.

## The license

Your family's folder is yours. Its people, stories and pictures are not part of
Kinlight, and Kinlight's license asks nothing of them.

The viewer you publish with them is Kinlight's, under the [GNU Affero General
Public License](https://github.com/jmoo/kinlight/blob/master/LICENSE), version 3
or later. It asks that people who use the viewer can get its source code:

- **Keep the "Made with Kinlight" link.** `kinlight site` puts it on every site.
- **If you change the viewer, publish your changes** under the same license, and
  build the site with the address of your version:

  ```sh
  kinlight site my-family --out marsh-sky --repo https://example.org/our-kinlight
  ```

Writing your family's files, choosing settings and adding pictures do not count as
changing the viewer.

## Family gatherings

You do not need the internet to show the sky.

**On your laptop.** Before you leave home, run this once while you are online, so
Nix has everything it needs:

```sh
kinlight serve my-family --open
```

On the day, run the same command. The sky opens in the laptop's browser and needs
nothing from outside. Connect the laptop to a television, and everyone can look
together.

**On relatives' phones.** The laptop and the phones must be on the same local
network. That can be the house's Wi-Fi router, with or without an internet
connection, or a hotspot from the laptop or a phone. Then run:

```sh
kinlight serve my-family --host 0.0.0.0
```

Everyone on that network can then open `http://<laptop address>:4747`. The laptop
address is the one in your computer's network settings: numbers, such as
`192.168.1.20`. Anyone on that network can see the sky, so stop the command when
you are done.

**On a USB stick.** To leave a copy with someone, build the site onto the stick:

```sh
kinlight site my-family --out /path/to/usb-stick/marsh-sky
```

It opens on any computer that can serve a folder over a local address. For
example, on a computer with Python:

```sh
python3 -m http.server --directory /path/to/usb-stick/marsh-sky 8000
```

Then open `http://127.0.0.1:8000/` in a browser on that computer.

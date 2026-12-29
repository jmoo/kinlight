# Share it privately

This page shows how to put your family's sky on the web behind a sign-in, so
that only the people on a list you keep can open it. It uses Cloudflare Access,
a sign-in page that stands in front of a website, and walks through the setup
from start to finish.

If a [public site](share-static.md) or a laptop at a family gathering is enough,
you need none of this.

## How it works

Kinlight itself has no accounts and no passwords. `kinlight site` writes a
folder of plain files, and anyone who can reach those files can read them. So
the sign-in has to come from the place that serves them.

- Your sky is uploaded to Cloudflare, a web hosting company, at an address of
  your own such as `family.example.com`.
- Cloudflare Access stands in front of that address. Before it hands over
  anything, it asks the visitor for an email address.
- If the address is on your list, Cloudflare sends it a message with a one-time
  code and a link that does the same. The visitor types the code, and the sky
  opens. There is no password to choose or forget.
- Their browser stays signed in for as long as you allow, up to a month.

Everything is behind the sign-in: the page, the family's names and stories, and
every picture. An address that points at a person or a constellation still
works. The visitor signs in and lands where the link pointed.

## What it costs you

- **Money.** Cloudflare's free plan covers it at the time of writing, for up to
  50 people. Cloudflare asks for a payment method even for the free Zero Trust
  plan. You also need a domain name, which you rent by the year.
- **Your relatives' patience.** Each person signs in by email on each device
  they use, about once a month.
- **Some puzzled messages.** Someone whose address is not on the list sees the
  same "a code has been sent" page as everyone else, and no message ever
  arrives. When a relative says the code never came, first check which address
  they typed, then their spam folder.
- **A list to keep.** You add and remove people yourself, in Cloudflare's
  dashboard.

## What it does and does not protect

- It keeps out everyone who is not on the list, including search engines and
  people who guess the address.
- Forwarding the address gives nothing away. The person it is forwarded to has
  to sign in too.
- It does not stop someone on the list from saving a picture or photographing
  the screen.
- Cloudflare stores the files, so it can read them. So can anyone who can sign
  in to your Cloudflare account. Turn on two-factor sign-in for it.
- The name of the address is public, because web addresses are recorded in
  public lists. Do not put anything private in the name itself.

The [living-people policy](living.md) applies as it does to any other sky. A
sign-in is not a reason to publish more about someone than they agreed to.

## Before you start

You need:

- a family folder that passes [`kinlight check`](checking.md);
- a free [Cloudflare account](https://dash.cloudflare.com/sign-up);
- a domain name that is
  [set up in that account](https://developers.cloudflare.com/fundamentals/manage-domains/add-site/).
  You can buy one from Cloudflare or move an existing one there. The sky can
  live at a name under it, such as `family.example.com`, and leaves the rest of
  the domain alone;
- `wrangler`, Cloudflare's upload tool. With Nix, this opens a shell that has
  it alongside Kinlight:

  ```sh
  nix shell github:jmoo/kinlight nixpkgs#wrangler
  ```

  Without Nix, [install it with npm](https://developers.cloudflare.com/workers/wrangler/install-and-update/).

Cloudflare changes the wording of its dashboard now and then. The names of menus
and buttons below are the ones in use at the time of writing.

**Follow the steps in order.** The address is made with an empty page, the
sign-in is turned on and checked, and only then is the family uploaded. In any
other order there is a time when the family is public.

## 1. Describe the site

In your family folder, make a file called `wrangler.jsonc`. Change the name and
the address to your own:

```json
{
  "name": "marsh-family-sky",
  "compatibility_date": "2026-12-01",
  "workers_dev": false,
  "preview_urls": false,
  "routes": [{ "pattern": "family.example.com", "custom_domain": true }],
  "assets": { "directory": "./_site" }
}
```

This tells Cloudflare to serve the files in `_site` at that one address, and to
run no program of any kind.

The two lines that say `false` matter. Without them Cloudflare may also serve
the same files at addresses of its own, ending in `workers.dev`. Those would not
be behind your sign-in: they would be an open back door.

If the folder is in git, add these lines to its `.gitignore`, if they are not
there already:

```text
_site/
.wrangler/
```

## 2. Create the address with an empty page

Make a page with nothing private in it, and upload it:

```sh
mkdir _site
echo "Nothing here yet." > _site/index.html
wrangler login
wrangler deploy
```

`wrangler login` opens your browser to approve the sign-in. `wrangler deploy`
uploads the page and creates the address. It can take a few minutes before
`https://family.example.com` shows "Nothing here yet."

## 3. Turn on the sign-in

This part is done in [Cloudflare's dashboard](https://dash.cloudflare.com/). The
sign-in you gave `wrangler` cannot change these settings.

**Start Zero Trust.** Choose **Zero Trust** in the menu. The first time, it asks
for a team name, which becomes part of the address of your sign-in page, and a
plan. Choose the free one.

**Turn on codes by email.** Go to **Integrations** > **Identity providers**. If
**One-time PIN** is not in the list, select **Add new identity provider** and
choose it. ([Cloudflare's page about one-time
PINs](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/one-time-pin/).)

**Write the list of people.** Go to **Access controls** > **Policies** and open
the **Rule groups** tab. Select **Add a group** and name it, for example,
`Family`. Add a rule of type **Include** with the selector **Emails**, and type
each person's email address. Put your own first. Save it. ([Cloudflare's page
about rule
groups](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/groups/).)

You could type the addresses straight into the policy below instead. A group
keeps one list that several sites can share.

**Put the sign-in in front of the address.**

1. Go to **Access controls** > **Applications** and select **Create new
   application**, then **Self-hosted and private**.
2. Select **Add public hostname** and enter the address from step 1,
   `family.example.com`. Leave the path empty, so that the whole site is covered.
3. Under **Access policies**, create a policy with the action **Allow**. Add an
   **Include** rule with the selector **Rule group** and choose `Family`.
4. Among the ways to sign in, choose **One-time PIN** and turn the others off.
5. Set **Session Duration** to one month, or shorter if you prefer.
6. Select **Create**.

([Cloudflare's page about protecting a
site](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/).)

> **If you used a one-click button instead.** The dashboard also offers to turn
> on Access for a site in one step. That dialog can let in everyone with an
> email address at one domain, but not a list of people. If you use it, edit the
> policy afterwards as in step 3 above. Never let in a whole domain such as
> `gmail.com`: that is everyone who has an address there.

Now open `https://family.example.com` in a private browser window. You should be
asked for your email address, and after typing the code you should see "Nothing
here yet." Try once more with an address that is not on the list, and see that
no code arrives.

## 4. Add a check that the door is shut

A changed setting could take the sign-in away without anything looking
different to you, because you are usually signed in. So before every upload, let
your computer ask for the files as a stranger would.

Save this in the family folder as `check-door.sh`, with your own address in the
first setting:

```bash
#!/usr/bin/env bash
# Asks for one file of each kind without signing in.
# Succeeds only if every one of them is sent to the sign-in page.
set -euo pipefail
cd "$(dirname "$0")"

site="https://family.example.com"

if [ ! -e _site/bundle/manifest.json ]; then
  echo "Build the sky first: kinlight site . --out _site"
  exit 1
fi

# Adds the first file it is given to the list of paths to ask for.
paths=(/ /index.html /bundle/manifest.json)
add() { if [ -e "$1" ]; then paths+=("${1#_site}"); fi; }
add _site/assets/*
add _site/bundle/data.*
add _site/bundle/streets/*
add _site/bundle/media/*

open=0
for path in "${paths[@]}"; do
  # The answer is a status number, then the address it redirects to, if any.
  answer=$(curl -s -o /dev/null --max-time 20 \
    -w '%{http_code} %{redirect_url}' "$site$path") || answer="no answer"
  host=${answer#302 https://}
  host=${host%%/*}
  if [[ $answer == "302 https://"* && $host == *.cloudflareaccess.com ]]; then
    echo "shut  $path"
  else
    echo "OPEN  $path  ($answer)"
    open=1
  fi
done

if [ "$open" -ne 0 ]; then
  echo "Not everything is behind the sign-in. Do not upload."
  exit 1
fi
echo "Everything is behind the sign-in."
```

It asks for several kinds of file because the page being protected does not
prove the pictures are. The answer it wants is `302`, which means "go somewhere
else first", with an address on `cloudflareaccess.com`, where the sign-in page
lives. Anything else counts as open, even an error.

## 5. Say how the files may be kept

Save this in the family folder as `_headers`, with no ending to its name:

```text
/*
  X-Robots-Tag: noindex, nofollow
  Cache-Control: private, no-cache

/bundle/media/*
  ! Cache-Control
  Cache-Control: private, max-age=86400
```

The first part asks search engines to stay away, and tells browsers to check for
a newer version each visit. The second takes that back for the pictures, which a
browser may keep for a day. `private` means only the visitor's own browser may
keep a copy.

Do not tell browsers to keep anything for longer, even though the pictures and
the viewer's own files are named after their contents and never change.
Cloudflare sends these lines with a "not found" answer too, and for some seconds
after an upload a file the new page asks for can be not found. A browser told to
keep the viewer's files for a year keeps that answer for a year, and the visitor
sees an empty page until they clear what the browser has kept for the site.

## 6. Upload the family

From the family folder:

```sh
rm -r _site
kinlight site . --out _site
cp _headers _site/
bash check-door.sh && wrangler deploy
```

`&&` means the upload runs only if the check succeeds. The first command clears
away the empty page and is needed only this once. After every later change, run
the other three.

Only files that changed are uploaded again. Cloudflare takes files of up to 25
MiB each, and up to 20,000 of them on the free plan. Pictures in a built sky are
far smaller than that.

After you take something out of the sky, make sure that the host no longer has
the earlier files. [When you publish
again](share-static.md#when-you-publish-again) says how to test it; sign in before
you try the old address. Files left behind are still behind the sign-in, but
everyone on your list could open them.

Open the address in a private window, sign in, and look around. Then send it to
your family.

## Telling your family

Send the plain address, and say what will happen: "Type the email address I
wrote to you at. You will get a message with a code. Type the code in, and the
sky opens. It will ask again in about a month." [Look around the
sky](../using/sky.md) is a page to send anyone who would like a tour.

An address can open at a chosen place. Adding `?c=` and a constellation's id
[opens that constellation](constellations.md#opening-at-a-particular-constellation),
and [copying the address](../using/share.md) while a person is chosen gives a
link to that person. Both survive the sign-in.

Everyone on the list sees the whole sky. Constellations arrange a sky; they do
not hide part of it. For two families who should not see each other's people,
keep two folders and give each its own address and its own list.

## Adding and removing people

To add someone, open the `Family` group and add their email address.

To remove someone, take their address out of the group. A browser that is
already signed in can stay signed in until its session ends, which may be a
month. To end it now, go to **Team & Resources** > **Users**, tick the person,
and choose **Action** > **Revoke**. Take them off the list first, or they can
sign straight back in.

Each person who signs in takes one of the plan's 50 places and keeps it until
you remove them from **Users**.

## Changing how the sign-in page looks

Under **Zero Trust** > **Reusable components** > **Custom pages**, you can give
the [sign-in
page](https://developers.cloudflare.com/cloudflare-one/reusable-components/custom-pages/access-login-page/)
a name, a color, a few words and a logo. One design serves your whole account,
not one site. The logo is given as an address, and the picture there must be
public, since people see it before they sign in. Do not use a family photograph.

## Other ways

Any sign-in that covers every file does the same job.

**Your own web host's password protection.** Many hosts can put a password on a
folder or a whole site. Check that it covers the pictures and the files in
`bundle/`, not only the page.

**A private network.** Tools such as [Tailscale](https://tailscale.com/) join
your family's devices into a network of their own, and a computer at home can
serve the sky there. Nothing is on the public web, but every relative has to
install the tool.

Without one of these, whatever `kinlight site` writes is public to anyone who
has the address, wherever you upload it. A long or secret-looking address is not
a lock.

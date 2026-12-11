# Gillian's Orchard — Apple Tree Google Tasks

A living botanical orchard hosted on GitHub Pages that visualizes your Google Tasks (`gillian@tabanag.com`) as unique apple trees:

- **15+ days left** → Young budding sapling
- **8–14 days left** → Apple blossoms opening
- **4–7 days left** → Crisp green apples growing
- **2–3 days left** → Apples blushing and ripening
- **Due today / tomorrow** → Plump glossy crimson apples ready to harvest
- **1–3 days overdue** → Apples bruising and beginning to drop
- **4–7 days overdue** → Rotting apples on the ground with hovering fruit flies
- **8–14 days overdue** → Withering canopy and falling autumn leaves
- **15+ days overdue** → Bare dead tree in cracked earth
- **Completed** → Harvested into a woven basket of apples at the roots
- **No deadline** → Calm evergreen perennial tree

## Features

- **Two-way Google Tasks sync** (read, add, edit due dates/notes, harvest/complete, replant, uproot/delete) across all task lists.
- **Interactive Demo Orchard** right out of the box, plus a **Time Preview slider** (`-20d` to `+20d`) so you can watch the orchard bloom, ripen, rot, and wither across time.
- **Zero-build static site** — pure HTML, CSS, and ES Modules hosted cleanly on GitHub Pages at `https://gilltab.github.io/shopping-list/`.

## Connecting Google Tasks (`gillian@tabanag.com`)

Because this is a static GitHub Pages site, Google Tasks connects directly from your browser via Google Identity Services (OAuth 2.0):

1. Open [Google Tasks API in Google Cloud Console](https://console.cloud.google.com/apis/library/tasks.googleapis.com) and click **Enable**.
2. Configure **APIs & Services → OAuth consent screen** (External) and add `gillian@tabanag.com` under **Test users**.
3. Under **Credentials → + Create Credentials → OAuth client ID → Web application**, add `https://gilltab.github.io` under **Authorized JavaScript origins**.
4. Copy the generated `...apps.googleusercontent.com` Client ID and paste it into the in-app **Connect Google Tasks** dialog (or save it permanently in `src/config.js` as `DEFAULT_GOOGLE_CLIENT_ID`).

## Local Preview

```sh
python3 -m http.server 8080
```

Then open `http://localhost:8080`.

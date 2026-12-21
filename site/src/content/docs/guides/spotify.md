---
title: Spotify playlist
description: One private playlist with the songs your live features are named after.
---

Superconductor can keep one private playlist in your Spotify, **Superconductor — Now Playing**, with the songs your live features and chats are named after. New features add their song within a few seconds; archived ones take theirs out. Set it up in Configure → Music & Jira → Spotify.

## Make the Spotify app (once)

1. Open <https://developer.spotify.com/dashboard> → **Create app**.
2. Give it any name and description, tick **Web API**, and add this **Redirect URI** (Configure shows it too, with a copy button):

   ```
   http://127.0.0.1:43017/spotify/callback
   ```

3. Save, open the app's **Settings** and copy its **Client ID**. No client secret is needed (Superconductor signs in with PKCE).

Spotify's development mode needs the app's owner to have **Spotify Premium**, and only the owner (and up to five users added under **User Management**) can sign in to it.

## Connect

Paste the Client ID in Configure and click **Connect**. Your browser opens Spotify's sign-in; allow the playlist access, and the page says it is connected. Superconductor makes the playlist and fills it at once.

- **Sync now** sends the playlist again (say, after you changed it by hand).
- **Open playlist** opens it in the Spotify app, or on open.spotify.com.
- **Disconnect** forgets the login; the playlist stays in Spotify and is used again on the next Connect.

The login (a refresh token) is kept in `superconductor.local.json`, encrypted with this machine's keychain, and never shown in the window. Songs Spotify has no track for are skipped and counted ("12 songs, 2 not found").

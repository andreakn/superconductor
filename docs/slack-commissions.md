# Setting up the Slack app for Commissions

This takes about 10 minutes and works on Slack's **free plan**, which allows up to 10 apps and integrations. You create the app once. Every Superconductor instance (every machine) then uses the same app and the same two tokens.

The app uses **Socket Mode**: each Superconductor opens an outbound connection to Slack. You need no public URL, no server and no relay, and it works beside a work VPN.

## 1. Create the app from a manifest

1. Open <https://api.slack.com/apps> and sign in to your workspace.
2. Click **Create New App** → **From a manifest**, and pick your workspace.
3. Choose **YAML**, replace what is there with the manifest below, then click **Next** → **Create**.

```yaml
display_information:
  name: Superconductor
  description: Commissions — changes Superconductor triages, builds, verifies and merges, from Slack.
  background_color: "#4a154b"
features:
  bot_user:
    display_name: Superconductor
    always_online: true
  slash_commands:
    - command: /commission
      description: Commission a change in this channel's repo
      usage_hint: "[what you want]"
      should_escape: false
oauth_config:
  scopes:
    bot:
      - channels:history   # read the Commissions channels (public)
      - channels:read
      - groups:history     # … and private ones
      - groups:read
      - chat:write         # post steps, questions, claims; update the status card
      - reactions:read     # see your ❌ (cancel) on a Commission
      - reactions:write    # the stage emoji on your message
      - files:read         # files you attach to a Commission
      - files:write        # screenshots it posts back
      - commands           # /commission
      - users:read
settings:
  event_subscriptions:
    bot_events:
      - message.channels
      - message.groups
      - reaction_added
  interactivity:
    is_enabled: true       # buttons: Fully answered, OK at Medium, Take over, Let go
  org_deploy_enabled: false
  socket_mode_enabled: true
  token_rotation_enabled: false
```

## 2. Install it and copy the bot token

1. In the app's settings sidebar, under **Features**, open **OAuth & Permissions**.
2. Click **Install to *your workspace*** → **Allow**. If you see no install button, the app is installed already.
3. At the top of that page, under **OAuth Tokens**, copy the **Bot User OAuth Token**. It starts with `xoxb-`.

> If that page only shows a *User* OAuth Token (`xoxp-…`), the app has no bot user. Open **App Manifest** in the sidebar, check it has `features: bot_user:` as above, save, and reinstall when Slack asks.

## 3. Make the app-level token (for Socket Mode)

1. Open **Basic Information** → **App-Level Tokens** → **Generate Token and Scopes**.
2. Name it, for example `socket`, add the scope **`connections:write`**, and click **Generate**.
3. Copy the token. It starts with `xapp-`.

## 4. One channel per repo

For each repo you want to commission work in:

1. Create a channel, for example `#sc-myapp`. Public or private both work.
2. In the channel, type `/invite @Superconductor`.
3. Copy the channel's ID: click the channel name → the ID (`C…`) is at the bottom of the **About** tab.

## 5. Your Slack member ID

Only people on Superconductor's allowlist can create, answer or approve Commissions; messages from anyone else are ignored. To find your ID: click your profile picture → **Profile** → **⋮** → **Copy member ID**. It starts with `U`.

## 6. Tell Superconductor

> The tokens are secrets: anyone holding them can post as the app. Superconductor stores them sealed with the machine's keychain.

- **Configure → Slack → Commissions:** the bot token (`xoxb-…`), the app-level token (`xapp-…`), and your member ID (`U…`). The tokens are sealed like your Jira token and never reach the window.
- **Configure → Orchestras → *orchestra* → Unsupervised:** switch **Work the wishlist unsupervised** on. Then in **Configure → Slack**, put the channel ID from step 4 in the repo's **Commissions channel**. Then **Save**, and **Save and check** under Commissions should say ✓ Connected.
- Do the same on every machine that should work Commissions. Slack spreads events across up to 10 connections. Which machine works a Commission is decided by the claim in its thread, as for wishes.

## 7. Try it

The repo must be on GitHub (PRs and merges happen there). Post a message in its channel, for example *"Add a dark mode toggle to settings."* Within about 30 seconds the bot replies in the thread:

1. a **status card** (stage and holder), kept up to date in place, plus a stage emoji on your message;
2. a **claim** by the machine working it;
3. triage's **plan**, or its **questions**. Answering is one reply in the thread, and it carries on;
4. **verification** with its rubric and merge risk: 🟢 Low merges by itself. At 🟠 Medium it says the PR **waits for you**: react 👍 to that message to mark it OK, and it merges once CI passes (or use **OK at Medium** in Superconductor). 🔴 High is yours to merge;
5. the **PR** link, then **merged**, and ✅ on your message.

To cancel a Commission, react ❌ to your own message.

`/commission` (in the manifest) is not handled: post a plain message instead. Replies and reactions do the steering, so there are no buttons.

## Good to know

- **90 days:** the free plan hides messages older than 90 days. A Commission still unresolved by then disappears, by design.
- **Rate limits:** each machine reads the channels about every 30 seconds, well within Slack's limits for one person.
- **Revoking:** regenerate the app-level token (Basic Information) or reinstall the app (Install App) to cut every machine off; then paste the new tokens in Configure.
- **The code still lives on GitHub:** PRs, CI and merging work as for wishes. A Commission only moves the conversation to Slack.

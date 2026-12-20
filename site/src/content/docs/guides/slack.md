---
title: "Slack: Commissions and reviewers"
description: Commission work from a Slack channel, and tell reviewers on Slack when a PR is theirs.
---

Superconductor talks to Slack in two ways, each with a Slack app of its own that you make once from a manifest.

## Commissions

A **Commission** is a wish carried by Slack instead of a GitHub issue: a message in a repo's Slack channel is triaged, built, verified, risk-graded and merged as a wish is, and everything about it is said in its thread: the plan, questions (one reply answers them and it carries on), verification, the PR, merged. A status card and an emoji on your message show where it stands; ❌ on your message cancels it; 👍 on a PR's "waits for you" message marks it OK at 🟠 Medium. Only the Slack members you list count.

The app uses **Socket Mode**: each Superconductor opens an outbound connection to Slack. You need no public URL, no server and no relay, and it works beside a work VPN. Setting it up takes about 10 minutes and works on Slack's free plan. Every instance uses the same app and the same two tokens.

### 1. Create the app from a manifest

1. Open <https://api.slack.com/apps> and sign in to your workspace.
2. **Create New App** → **From a manifest**, pick your workspace, choose **YAML** and paste the manifest below, then **Next** → **Create**.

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
      - channels:history
      - channels:read
      - groups:history
      - groups:read
      - chat:write
      - reactions:read
      - reactions:write
      - files:read
      - files:write
      - commands
      - users:read
settings:
  event_subscriptions:
    bot_events:
      - message.channels
      - message.groups
      - reaction_added
  interactivity:
    is_enabled: true
  org_deploy_enabled: false
  socket_mode_enabled: true
  token_rotation_enabled: false
```

### 2. Install it and copy the bot token

Under **Features** → **OAuth & Permissions**, click **Install to *your workspace*** → **Allow**. Under **OAuth Tokens**, copy the **Bot User OAuth Token** (`xoxb-…`).

:::note
If that page only shows a *User* OAuth Token (`xoxp-…`), the app has no bot user. Open **App Manifest**, check it has `features: bot_user:` as above, save, and reinstall when Slack asks.
:::

### 3. Make the app-level token

**Basic Information** → **App-Level Tokens** → **Generate Token and Scopes**: name it (`socket`), add the scope `connections:write`, **Generate**, and copy the token (`xapp-…`).

### 4. One channel per repo

Create a channel (`#sc-myapp`, public or private), `/invite @Superconductor` in it, and copy its ID: click the channel name → the ID (`C…`) is at the bottom of the **About** tab.

### 5. Your Slack member ID

Only people on the allowlist can create, answer or approve Commissions. Click your profile picture → **Profile** → **⋮** → **Copy member ID** (`U…`).

### 6. Tell Superconductor

- **Configure → Slack → Commissions:** the bot token, the app-level token and your member ID. The tokens are sealed with the machine's keychain, like the Jira token, and never reach the window.
- **Configure → Orchestras → *orchestra* → Unsupervised:** switch **Work the wishlist unsupervised** on. Then in **Configure → Slack**, put the channel ID in the repo's **Commissions channel**. **Save**, and **Save and check** under Commissions should say ✓ Connected.
- Do the same on every machine that should work Commissions. Which machine works one is decided by the claim in its thread, as for wishes.

### 7. Try it

The repo must be on GitHub (PRs and merges happen there). Post a message in its channel, for example *"Add a dark mode toggle to settings."* Within about 30 seconds the bot replies in the thread:

1. a **status card** (stage and holder), kept up to date in place, plus a stage emoji on your message;
2. a **claim** by the machine working it;
3. triage's **plan**, or its **questions**: one reply in the thread answers them;
4. **verification** with its rubric and merge risk: 🟢 Low merges by itself. At 🟠 Medium the PR **waits for you**: react 👍 to mark it OK, and it merges once CI passes (or **OK at Medium** in Superconductor). 🔴 High is yours to merge;
5. the **PR** link, then **merged**, and ✅ on your message.

`/commission` is not handled: post a plain message instead. Replies and reactions do the steering.

### Good to know

- The free plan hides messages older than 90 days. A Commission still unresolved by then disappears, by design.
- Each machine reads the channels about every 30 seconds, well within Slack's limits for one person.
- Regenerate the app-level token or reinstall the app to cut every machine off; then paste the new tokens in Configure.

## Telling reviewers

When you ask people to review a PR (the 👤 beside it), Superconductor can tell them on Slack, in a DM or in a channel, chosen for each reviewer every time. Each orchestra has its own Slack workspace, and the messages go out as you.

### Make the app (once per workspace)

1. <https://api.slack.com/apps> → **Create New App** → **From a manifest**, in the orchestra's workspace, with this manifest:

   ```yaml
   display_information:
     name: Review requests
     description: Tells reviewers on Slack when they are asked to review a PR.
   oauth_config:
     scopes:
       user:
         - chat:write
         - im:write
         - users:read
   settings:
     org_deploy_enabled: false
     socket_mode_enabled: false
     token_rotation_enabled: false
   ```

2. **Install to Workspace** (admins may have to approve it), and copy the **User OAuth Token** (`xoxp-…`) under **OAuth & Permissions**.
3. Configure → Orchestras → the orchestra → Slack: the workspace (`acme` of acme.slack.com), the token, **Save and test**. The token is sealed with the OS keychain.

### Linking people and nudging

The first time you tell a GitHub user, choose **Link to a Slack person…** and type their name; Superconductor remembers the link for that orchestra and offers **DM <name>** from then on. In a channel, every linked reviewer sent there is @-mentioned in one message; type a channel as `#name` or paste its link.

While at least one person is asked to review a PR, a Slack icon sits beside its 👤: whom each is linked to, how often they were nudged and how long ago, and **Nudge**, which DMs them. The message comes from the orchestra's **Nudge template** (`{pr}`, `{title}`, `{repo}` and `{number}` fill in; empty, it is `{pr} 👀 🙏`). The review wizard's **Tell them on Slack** step starts from the same template. A PR's nudge counts are forgotten 60 days after its last nudge.

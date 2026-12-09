# Telling reviewers on Slack

When you ask people to review a PR (the 👤 beside it), Superconductor can tell
them on Slack: in a DM, or in a channel, chosen for each reviewer every time.
Each orchestra has its own Slack workspace (Configure → Orchestras → Slack),
and the messages go out as you.

## Make the Slack app (once per workspace)

1. Open <https://api.slack.com/apps> → **Create New App** → **From a manifest**,
   and pick the orchestra's workspace.
2. Paste this manifest:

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

3. **Install to Workspace** (your workspace's admins may have to approve it).
4. Under **OAuth & Permissions**, copy the **User OAuth Token** (`xoxp-…`).
5. In Superconductor: Configure → Orchestras → the orchestra → Slack. Type the
   workspace (`acme` of acme.slack.com), paste the token, and **Save and test**.

The token is sealed with the OS keychain, like the Jira token, and never reaches
the window.

## Linking people

The first time you tell a GitHub user, choose **Link to a Slack person…** and
type their name. Superconductor remembers the link for that orchestra (in its
local state) and offers **DM <name>** from then on. **unlink** forgets it.

In a channel, every linked reviewer sent there is @-mentioned in one message.
You can type a channel as `#name` or paste its link (Copy link in Slack). The
channels you used last are offered first.

## Nudging

While at least one person (not a team) is asked to review a PR, a Slack icon
sits beside its 👤. It lists each of them: whom they are linked to (with **link…**,
**relink…** and **unlink**), how often they were nudged about this PR and how long
ago, and a **Nudge** button that DMs them the message below the list.

The message comes from the orchestra's **Nudge template** (Configure → Orchestras
→ Slack): `{pr}` is the PR's link, and `{title}`, `{repo}` and `{number}` fill in
too. Left empty, it is `{pr} 👀 🙏`. The review wizard's **Tell them on Slack**
step starts from the same template, so the first message and later nudges read
alike (you can still edit it before sending; that first send is not counted as a
nudge). Nudge counts are kept per PR in the local state; a PR's are forgotten
60 days after its last nudge.

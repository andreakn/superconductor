---
title: Azure tenants
description: Programs signed in to more than one Azure tenant at once, each with its own CLI store.
---

Programs that sign in to Azure (`az`, `AzureCliCredential`) in more than one tenant: list an orchestra's tenants in Configure → Orchestras, each with a name, the tenant id or domain, and optionally its store (default `~/.azure-tenant-<name>`).

Each tenant has its own Azure CLI store, so you can be signed in to all of them at once:

- In the Run tab, each program picks its tenant and starts with that store as `AZURE_CONFIG_DIR`. A repo terminal whose programs all use one tenant gets it too. A repo can fix the tenant of each of its run scripts (`azure` in Configure → Repositories, by run script id).
- The Run tab also shows each tenant's sign-in: signed in (as whom), expired (the account is there but `az` can no longer get a token, after a conditional-access limit, say), or not signed in, with a button that runs `az login --tenant …` into that store.

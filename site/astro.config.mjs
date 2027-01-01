// @ts-check
import { defineConfig } from "astro/config";
import starlight from "@astrojs/starlight";

// The site is served by GitHub Pages at https://andreakn.github.io/superconductor/ (.github/workflows/site.yml).
// A custom domain (say, through Cloudflare) sets SITE_URL and SITE_BASE=/ in the workflow instead.
const site = process.env.SITE_URL ?? "https://andreakn.github.io";
const base = process.env.SITE_BASE ?? "/superconductor";

export default defineConfig({
  site,
  base,
  trailingSlash: "always",
  integrations: [
    starlight({
      title: "Superconductor",
      description: "Run coding agents side by side, each in its own git worktree, from the first prompt to the merged PR.",
      logo: { src: "./src/assets/logo.svg", alt: "Superconductor" },
      favicon: "/favicon.png",
      social: [{ icon: "github", label: "GitHub", href: "https://github.com/andreakn/superconductor" }],
      editLink: { baseUrl: "https://github.com/andreakn/superconductor/edit/main/site/" },
      lastUpdated: true,
      customCss: ["./src/styles/custom.css"],
      sidebar: [
        { label: "Why Superconductor", link: "/why/" },
        {
          label: "Getting started",
          items: [
            { label: "Install and run", link: "/getting-started/install/" },
            { label: "Your first feature", link: "/getting-started/first-feature/" },
            { label: "The vocabulary", link: "/getting-started/vocabulary/" },
          ],
        },
        {
          label: "Guides",
          items: [
            { label: "Features, sizes and movements", link: "/guides/features/" },
            { label: "Chats and agents", link: "/guides/chats/" },
            { label: "Repositories and scripts", link: "/guides/repositories/" },
            { label: "Changes, PRs and merging", link: "/guides/pull-requests/" },
            { label: "Wishlist: unsupervised work", link: "/guides/wishlist/" },
            { label: "Autopilot", link: "/guides/autopilot/" },
            { label: "Automations: prompts on a schedule", link: "/guides/automations/" },
            { label: "Auditions: reviewing PRs", link: "/guides/auditions/" },
            { label: "Coda: lessons that stick", link: "/guides/coda/" },
            { label: "Playbill and Tuning", link: "/guides/playbill/" },
            { label: "Halls, Board, Timeline, Todo", link: "/guides/halls/" },
            { label: "Liner notes", link: "/guides/liner-notes/" },
            { label: "Usage and cost", link: "/guides/usage/" },
            { label: "Stream Deck", link: "/guides/stream-deck/" },
            { label: "Jira", link: "/guides/jira/" },
          ],
        },
        {
          label: "Advanced setup",
          items: [
            { label: "Remote access: Offstage", link: "/guides/remote-access/" },
            { label: "Ether: your own relay", link: "/guides/ether/" },
            { label: "Several machines", link: "/guides/several-machines/" },
            { label: "Slack: Commissions and reviewers", link: "/guides/slack/" },
            { label: "Local LLMs", link: "/guides/local-llms/" },
            { label: "ACP agents", link: "/guides/acp-agents/" },
            { label: "Azure tenants", link: "/guides/azure/" },
            { label: "Spotify playlist", link: "/guides/spotify/" },
          ],
        },
        {
          label: "Reference",
          items: [
            { label: "Configuration file", link: "/reference/configuration/" },
            { label: ".devtools in a repo", link: "/reference/devtools/" },
            { label: "Keyboard shortcuts", link: "/reference/shortcuts/" },
            { label: "Agent tools", link: "/reference/agent-tools/" },
            { label: "HTTP API and CLI", link: "/reference/api/" },
          ],
        },
        { label: "FAQ", link: "/faq/" },
        { label: "About this site", link: "/about/" },
      ],
    }),
  ],
});

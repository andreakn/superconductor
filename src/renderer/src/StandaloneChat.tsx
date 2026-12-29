import { useState } from "react";
import { QuotaResumesChip } from "./Quota.tsx";
import type { Chat } from "../../shared/chat.ts";
import { type Feature, featureTheme, type Terminal } from "../../shared/types.ts";
import { ChatArea } from "./Chat.tsx";
import { useCommand } from "./commands.ts";
import { useReportPlace, useRestorePlace } from "./viewHistory.ts";
import { OpenAppButton } from "./Menu.tsx";
import { tell } from "./Dialog.tsx";
import { TerminalPanel, useTerminalDrawer } from "./Terminals.tsx";
import { ArtifactsView, AttachmentsView, useArtifacts, useAttachments } from "./Artifacts.tsx";
import { SongName } from "./SongName.tsx";
import { FeatureTitle } from "./FeatureView.tsx";
import { PlateButton } from "./Picture.tsx";

const api = window.superconductor;

/**
 * A standalone chat: its one chat, what its agent made (Artifacts) and the files attached to it
 * (Attachments), the terminal drawer (shells in the chat's folder), and the ways it ends (promoted
 * to a feature, archived, deleted). No Plan, To do, Run or Musicians: those need repos or a
 * feature's files.
 */
export function StandaloneChatView(props: {
  f: Feature;
  chats: Chat[];
  terminals: Terminal[];
  onPromote: () => void;
  onRetire: (mode: "archive" | "delete") => void;
}) {
  const { f } = props;
  const [tab, setTab] = useState<"chat" | "artifacts" | "attachments">("chat");
  const artifacts = useArtifacts(f, tab === "artifacts");
  const attachments = useAttachments(f, tab === "attachments");
  const drawer = useTerminalDrawer(f);
  // Its tab is part of the place on screen: for back and forward, and for the Stream Deck's keys.
  useReportPlace("view", { feature: f.id, scope: "feature", tab });
  useRestorePlace((p) => {
    if (p.screen === "feature" && p.feature === f.id && (p.tab === "chat" || p.tab === "artifacts" || p.tab === "attachments")) setTab(p.tab);
  });
  useCommand(async (c) => {
    if (c === "deckTab:chat" || c === "showChat") setTab("chat");
    if (c === "deckTab:artifacts") setTab("artifacts");
    if (c === "toggleTerminal") drawer.setOpen(!drawer.open);
    if (c === "newTerminal") {
      const r = await api.openShell(f.id);
      if (!r.ok) return void tell(r.error);
      drawer.show(r.value.id);
    }
  });
  return (
    <div className={`ws-view standalone-chat ${featureTheme(f)}`.trim()}>
      <header className="ws-header">
        <div>
          <h1>
            <PlateButton f={f} /> <SongName name={f.name} />
            <span className={`standalone-sub${f.title ? "" : " no-title"}`}>
              {" · "}
              <FeatureTitle f={f} placeholder="What is this chat about?" />
            </span>
          </h1>
          <div className="muted standalone-folder" title="The chat's folder: the agent works here, and keeps its notes in artifacts/">
            {f.folder}
          </div>
        </div>
        <div className="row standalone-actions">
          <QuotaResumesChip f={f} />
          <OpenAppButton path={f.folder} what="the chat's folder" />
          <button className="primary" onClick={props.onPromote} title="Make it a feature, in place: the folder and this conversation stay, and you add repos to it">
            Promote to feature…
          </button>
          <button onClick={() => props.onRetire("archive")} title="Move its folder and transcript to the archive">
            Archive
          </button>
          <button className="danger" onClick={() => props.onRetire("delete")} title="Throw away its folder and transcript">
            Delete
          </button>
        </div>
      </header>
      <div className="view-tabs">
        <button className={tab === "chat" ? "active" : ""} onClick={() => setTab("chat")}>
          Chat
        </button>
        <button className={tab === "artifacts" ? "active" : ""} onClick={() => setTab("artifacts")} title="What the agent made: notes, reports, analyses, diagrams, exports">
          Artifacts{artifacts.length > 0 && <span className="badge">{artifacts.length}</span>}
        </button>
        <button className={tab === "attachments" ? "active" : ""} onClick={() => setTab("attachments")} title="The files you attached to this chat's messages">
          Attachments{attachments.length > 0 && <span className="badge">{attachments.length}</span>}
        </button>
      </div>
      <div className="view-panel">
        <ChatArea ws={f} chats={props.chats} hidden={tab !== "chat"} />
        {tab === "artifacts" && <ArtifactsView f={f} list={artifacts} />}
        {tab === "attachments" && <AttachmentsView list={attachments} />}
      </div>
      <TerminalPanel
        ws={f}
        terminals={props.terminals}
        open={drawer.open}
        setOpen={drawer.setOpen}
        activeId={drawer.activeId}
        setActiveId={drawer.setActiveId}
      />
    </div>
  );
}

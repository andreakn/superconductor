// Offstage's phone layout: the desktop's own components, one screen at a time (phoneNav.ts), on the same store.
// It follows a hall of its own (hall.ts) and leaves out what is muted (shared/offstage.ts). Loaded instead of App by
// main.tsx under phone/, so a phone never downloads the desktop's shell, terminals, speech or Configure.
import { useEffect, useMemo, useRef, useState } from "react";
import { needsYou, phoneLists, phoneTab, type PhoneTab, phoneTitle } from "../../../shared/offstage.ts";
import { anyAutoHandled } from "../../../shared/panes.ts";
import { nameLabel } from "../../../shared/songs.ts";
import { type ConfigInfo, type Feature, isChat, type RetireMode } from "../../../shared/types.ts";
import { runOfWish } from "../../../shared/wishes.ts";
import { afterWish, type FailedWish, wishClosed, wishFailed, type WishForm } from "../../../shared/wishsubmit.ts";
import { activityOf, useActivityVersion } from "../activity.ts";
import { AddWish } from "../AddWish.tsx";
import { SingleChat } from "../Chat.tsx";
import { useCommand } from "../commands.ts";
import { askChoice, DialogHost, tell } from "../Dialog.tsx";
import { retireReport } from "../hiding.ts";
import { instanceSwitched } from "../instance.ts";
import { repoLabel, setRepoLabels } from "../labels.ts";
import { RetireDialog } from "../Retire.tsx";
import { useAuditions, useTodoList } from "../screenData.ts";
import { appState, setAppState, shallowEqual, useAppState } from "../store.ts";
import { WishlistView } from "../Wishlist.tsx";
import { WishNeedsYou } from "../WishNeedsYou.tsx";
import { useOffstage } from "./hall.ts";
import { keep, kept } from "./kept.ts";
import { wishAnswers } from "./offstage.ts";
import { MuteButton, PhoneFeature } from "./PhoneFeature.tsx";
import { PhoneHome } from "./PhoneHome.tsx";
import { PhoneNewFeature } from "./PhoneNewFeature.tsx";
import { labelOf, PhoneBar } from "./parts.tsx";
import { go, goInstead, usePlace } from "./phoneNav.ts";
import "./phone.css";

const api = window.superconductor;
const TAB = "sc-remote-tab";
const openFeature = (id: string) => go({ at: "feature", id });
const openChat = (id: string) => go({ at: "chat", id });

/**
 * The page is as high as what the on-screen keyboard leaves (the visual viewport), so the composer stays above it: iOS
 * lays the keyboard over the page, whatever the page's height. A chat read at its end stays at its end.
 */
function useKeyboard(): void {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const fit = () => {
      const list = document.querySelector(".messages");
      const atEnd = list && list.scrollHeight - list.scrollTop - list.clientHeight < 40;
      const root = document.documentElement.style;
      root.setProperty("--ph-height", `${vv.height}px`);
      root.setProperty("--ph-top", `${vv.offsetTop}px`);
      // The keyboard covers the home bar: no room kept for it then.
      document.documentElement.classList.toggle("keyboard", window.innerHeight - vv.height > 120);
      if (list && atEnd) list.scrollTop = list.scrollHeight;
    };
    fit();
    vv.addEventListener("resize", fit);
    vv.addEventListener("scroll", fit);
    return () => {
      vv.removeEventListener("resize", fit);
      vv.removeEventListener("scroll", fit);
    };
  }, []);
}

/** The settings: read as the page starts, when it is looked at again, and after a stretch away. */
function useConfig(): ConfigInfo | null {
  const [config, setConfig] = useState<ConfigInfo | null>(null);
  useEffect(() => {
    const load = () =>
      void api.config().then(
        (c) => {
          setRepoLabels(c.config.repos);
          setConfig(c);
        },
        () => {},
      );
    const onSeen = () => document.visibilityState === "visible" && load();
    load();
    document.addEventListener("visibilitychange", onSeen);
    // Away for long (the phone slept, the app restarted): what was loaded once loads again.
    const off = api.onRemoteReset(() => {
      load();
      instanceSwitched();
    });
    return () => {
      document.removeEventListener("visibilitychange", onSeen);
      off();
    };
  }, []);
  return config;
}

export function PhoneApp() {
  useKeyboard();
  const config = useConfig();
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const off = api.onStateChanged((s) => {
      setAppState(s);
      setLoaded(true);
    });
    const load = () =>
      void api.getState().then(
        (s) => {
          setAppState(s);
          setLoaded(true);
        },
        () => setTimeout(load, 3000),
      );
    load();
    return off;
  }, []);
  const state = useAppState((s) => ({ features: s.features, chats: s.chats, sidebar: s.sidebar, wishRuns: s.wishRuns }), shallowEqual);
  useActivityVersion();
  const place = usePlace();
  const offstage = useOffstage();
  const todo = useTodoList();
  const auditions = useAuditions(true);
  const [picked, setPicked] = useState(() => kept(TAB));
  /** Being archived or deleted: out of every list at once. */
  const [ending, setEnding] = useState<string[]>([]);
  const [retiring, setRetiring] = useState<Feature | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [wishing, setWishing] = useState(false);
  const [again, setAgain] = useState<{ failed: FailedWish<never> | null; n: number }>({ failed: null, n: 0 });
  const [wishesAdded, setWishesAdded] = useState(0);
  const wishOpen = useRef(false);
  const wishQueue = useRef<FailedWish<never>[]>([]);

  const wishesTab = config ? anyAutoHandled(config.config.repos ?? [], config.config.lines) : false;
  const lists = useMemo(() => phoneLists({ ...state, features: state.features.filter((f) => !ending.includes(f.id)) }, wishesTab), [state, wishesTab, ending]);
  const n = needsYou(lists, (id) => activityOf([id]).waiting > 0);

  const say = (text: string) => {
    setNotice(text);
    setTimeout(() => setNotice((was) => (was === text ? null : was)), 10_000);
  };
  /** Archives or deletes (already confirmed) in the background, as the desktop does; it comes back if that fails. */
  const retire = (f: Feature, mode: RetireMode) => {
    setEnding((ids) => [...ids, f.id]);
    const show = async (outcome: Parameters<typeof retireReport>[2]) => {
      const report = retireReport(nameLabel(f.name), mode, outcome);
      if (!report.unhide) await api.getState().then(setAppState, () => undefined);
      setEnding((ids) => ids.filter((x) => x !== f.id));
      if (report.error) void tell(report.error);
      if (report.notice) say(report.notice);
    };
    api.retireFeature(f.id, mode).then(show, (thrown) => show({ thrown }));
  };
  const closeChat = async (f: Feature) => {
    const pick = await askChoice({
      title: `Close the chat ${labelOf(f)}?`,
      body: "Archive moves its folder and transcript to the archive (the Repertoire). Delete throws them away.",
      buttons: [
        { id: "archive", label: "Archive", primary: true },
        { id: "delete", label: "Delete" },
        { id: "cancel", label: "Cancel" },
      ],
    });
    if (pick?.id === "archive" || pick?.id === "delete") retire(f, pick.id);
  };
  const openWish = (failed: FailedWish<never> | null) => {
    wishOpen.current = true;
    setAgain((w) => ({ failed, n: w.n + 1 }));
    setWishing(true);
  };
  const closeWish = () => {
    wishOpen.current = false;
    setWishing(false);
    const next = wishClosed(wishQueue.current);
    wishQueue.current = next.queue;
    if (next.reopen) openWish(next.reopen);
  };
  /** The issue is made in the background, as on the desktop: a notice, or the form again with why not. */
  const submitWish = (w: WishForm) => {
    const done = (outcome: Parameters<typeof afterWish>[2]) => {
      const after = afterWish<never>(w, null, outcome, repoLabel(w.repo));
      if (after.kind === "added") {
        setWishesAdded((x) => x + 1);
        return say(after.notice);
      }
      const next = wishFailed(wishOpen.current, wishQueue.current, after.failed);
      wishQueue.current = next.queue;
      if (next.reopen) openWish(next.reopen);
    };
    api.createWish(w.repo, w.title, w.body, w.agents, w.needs, w.by).then(done, (thrown) => done({ thrown }));
  };
  // What the shared components ask for by name (Turns' new branch, say).
  useCommand((c) => {
    if (c.startsWith("openFeature:")) showFeature(c.slice("openFeature:".length));
    if (c.startsWith("openChat:")) openChat(c.slice("openChat:".length));
    if (c.startsWith("mainChat:")) {
      const chat = appState().chats.filter((x) => x.featureId === c.slice("mainChat:".length) && !x.repo).at(-1);
      if (chat) openChat(chat.id);
    }
  });
  /** A feature's page, or a standalone chat's only chat. */
  const showFeature = (id: string) => {
    const s = appState();
    const f = s.features.find((x) => x.id === id);
    const chat = f && isChat(f) ? s.chats.find((c) => c.featureId === id) : undefined;
    chat ? openChat(chat.id) : openFeature(id);
  };

  const live = (id: string) => state.features.find((f) => f.id === id && !f.archived && !ending.includes(f.id));
  const feature = place.at === "feature" ? live(place.id) : undefined;
  const chat = place.at === "chat" ? state.chats.find((c) => c.id === place.id) : undefined;
  const chatFeature = chat && live(chat.featureId);
  const wish = place.at === "wish" ? lists.waitingWishes.find((r) => r.key === place.key) : undefined;
  // It ended, moved to another hall, or was answered: home instead.
  const gone = loaded && ((place.at === "feature" && !feature) || (place.at === "chat" && !chatFeature) || (place.at === "wish" && Boolean(config) && !wish));
  useEffect(() => {
    if (gone) goInstead({ at: "home" });
  }, [gone]);

  const title = place.at === "feature" && feature ? labelOf(feature) : chat && chatFeature ? labelOf(chatFeature) : phoneTitle(n, offstage?.host ?? "");
  useEffect(() => void (document.title = title), [title]);

  const screen = () => {
    if (!loaded || !config) return <p className="ph-loading muted">Offstage…</p>;
    if (feature)
      return <PhoneFeature key={feature.id} f={feature} chats={state.chats.filter((c) => c.featureId === feature.id)} wishes={lists.waitingWishes.filter((r) => r.featureId === feature.id)} config={config.config} onRetire={setRetiring} />;
    if (chat && chatFeature)
      return (
        <>
          <PhoneBar title={isChat(chatFeature) ? labelOf(chatFeature) : [chat.title, chat.repo && repoLabel(chat.repo)].filter(Boolean).join(" · ")} sub={isChat(chatFeature) ? undefined : labelOf(chatFeature)}>
            {isChat(chatFeature) ? (
              <>
                {chatFeature.offstageMuted && <MuteButton f={chatFeature} />}
                <button className="ph-icon" title="Archive or delete" aria-label="Archive or delete this chat" onClick={() => void closeChat(chatFeature)}>
                  ✕
                </button>
              </>
            ) : (
              <button title="Its PRs, and what can be done with them" onClick={() => openFeature(chatFeature.id)}>
                PRs ›
              </button>
            )}
          </PhoneBar>
          <div className="ph-chatbox">
            <SingleChat key={chat.id} chat={chat} ws={chatFeature} />
          </div>
        </>
      );
    if (wish) return <Answer key={wish.key} r={wish} />;
    if (place.at === "newFeature") return <PhoneNewFeature config={config.config} />;
    if (place.at === "wishlist")
      return (
        <>
          <PhoneBar title="Wishlist" />
          <main className="ph-main">
            <WishlistView
              repos={config.config.repos ?? []}
              onOpenFeature={showFeature}
              onAdd={() => openWish(null)}
              reload={wishesAdded}
              featureOf={(w) => runOfWish(state.wishRuns ?? [], w)?.featureId}
              runOf={(w) => runOfWish(state.wishRuns ?? [], w)}
            />
          </main>
        </>
      );
    const setTab = (t: PhoneTab) => {
      setPicked(t);
      keep(TAB, t);
    };
    return (
      <PhoneHome
        lists={lists}
        mutedChats={state.chats}
        tab={phoneTab(picked, wishesTab)}
        setTab={setTab}
        wishesTab={wishesTab}
        config={config.config}
        todo={todo}
        auditions={auditions}
        onWish={() => openWish(null)}
        onRetire={setRetiring}
        onCloseChat={(f) => void closeChat(f)}
      />
    );
  };

  return (
    <div className="ph-app">
      {screen()}
      {notice && (
        <button className="ph-notice" onClick={() => setNotice(null)}>
          {notice}
        </button>
      )}
      {retiring && (
        <RetireDialog
          f={retiring}
          onCancel={() => setRetiring(null)}
          onRetire={(mode) => {
            setRetiring(null);
            retire(retiring, mode);
          }}
        />
      )}
      {wishing && config && (
        <AddWish
          key={again.n}
          repos={config.config.repos ?? []}
          {...(feature ? { prefer: feature.repos.map((r) => r.name) } : {})}
          {...(again.failed ? { initial: again.failed.form, initialError: again.failed.error } : {})}
          onClose={closeWish}
          onSubmit={submitWish}
        />
      )}
      <DialogHost />
    </div>
  );
}

/** Answers a wish that waits for the user: the 🔁 card, with what its issue says since it asked. */
function Answer({ r }: { r: Parameters<typeof WishNeedsYou>[0]["r"] }) {
  const [said, setSaid] = useState<{ author: string; body: string }[]>([]);
  useEffect(() => {
    let alive = true;
    void wishAnswers(r.key).then((a) => alive && setSaid(a));
    return () => {
      alive = false;
    };
  }, [r.key]);
  return (
    <>
      <PhoneBar title={`Wish #${r.number}`} sub={repoLabel(r.repo)} />
      <main className="ph-main ph-form">
        <WishNeedsYou r={r} phone={{ said }} onOpenFeature={openFeature} onOpenChat={(_f, id) => openChat(id)} close={() => {}} />
      </main>
    </>
  );
}

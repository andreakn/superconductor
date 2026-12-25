// What a feature costs, beside its title: FeatureView's header, and the phone layout's headings (phone/).
import { useEffect, useState } from "react";
import { usageText } from "../../shared/linernotes.ts";

const api = window.superconductor;

/** What all the feature's chats used so far (Claude's cost, else tokens), by its title; fetched when shown and every 15 s. */
export function FeatureCost({ featureId }: { featureId: string }) {
  const [text, setText] = useState("");
  useEffect(() => {
    let gone = false;
    const load = () => void api.featureUsage(featureId).then((u) => !gone && setText(usageText(u)));
    load();
    const t = setInterval(load, 15_000);
    return () => {
      gone = true;
      clearInterval(t);
    };
  }, [featureId]);
  return text ? <span className="feature-cost" title="What this feature's chats used so far: Claude's cost, or Copilot's tokens (it reports no money)">{text}</span> : null;
}

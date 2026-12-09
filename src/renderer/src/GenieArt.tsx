// The drawings of the New feature dialog's wish (GenieWish.tsx): a gold oil lamp with a red jewel, and
// the genie in it: blue, in a red turban, vest and sash, with a wisp of smoke for legs. Inline SVG, so
// they scale and need no image files.
import { useId } from "react";

/** An id for SVG gradients, unique on the page (useId's own characters do not all work in url(#…)). */
const useSvgId = (name: string) => `${name}-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

/** The lamp. `smoke`: wisps over the spout, as strong as the CSS variable --rub (0 to 1) says. */
export function LampArt({ className, smoke }: { className?: string; smoke?: boolean }) {
  const gold = useSvgId("lamp-gold");
  const shine = useSvgId("lamp-shine");
  const jewel = useSvgId("lamp-jewel");
  return (
    <svg className={className} viewBox="0 -50 220 165" aria-hidden focusable="false">
      <defs>
        <linearGradient id={gold} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe9a3" />
          <stop offset="0.45" stopColor="#e9b440" />
          <stop offset="1" stopColor="#9c6514" />
        </linearGradient>
        <radialGradient id={shine} cx="0.35" cy="0.3" r="0.7">
          <stop offset="0" stopColor="#fffbe6" stopOpacity="0.9" />
          <stop offset="1" stopColor="#fffbe6" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={jewel} cx="0.35" cy="0.35" r="0.75">
          <stop offset="0" stopColor="#ff9aa2" />
          <stop offset="0.45" stopColor="#e0283a" />
          <stop offset="1" stopColor="#7d0d1b" />
        </radialGradient>
      </defs>
      {smoke && (
        <g className="lamp-smoke" fill="none" strokeLinecap="round">
          <path d="M190 40 C178 22 204 12 192 -6 C184 -18 200 -28 196 -42" strokeWidth="7" />
          <path d="M194 38 C210 26 196 12 210 0 C218 -8 212 -20 216 -30" strokeWidth="5" />
          <path d="M186 40 C170 30 182 16 170 6 C162 -2 170 -14 164 -24" strokeWidth="4" />
        </g>
      )}
      <g stroke="#6e430c" strokeWidth="2.2" strokeLinejoin="round">
        {/* The handle, a loop on the left. */}
        <path d="M46 70 C16 58 10 96 48 86" fill="none" stroke={`url(#${gold})`} strokeWidth="9" />
        <path d="M46 70 C16 58 10 96 48 86" fill="none" strokeWidth="1.2" opacity="0.6" />
        {/* The foot. */}
        <path d="M78 94 L72 106 Q98 113 124 106 L118 94 Z" fill={`url(#${gold})`} />
        {/* The body and spout. */}
        <path
          d="M40 66 C40 86 62 97 96 97 C122 97 140 89 152 77 C164 66 178 56 196 46 L198 41 C180 44 162 50 148 57 C132 63 114 63 96 63 C72 63 52 61 40 66 Z"
          fill={`url(#${gold})`}
        />
        {/* The lid and its knob. */}
        <path d="M66 63 C68 44 124 44 126 63 Z" fill={`url(#${gold})`} />
        <path d="M92 44 L94 36 L98 36 L100 44 Z" fill={`url(#${gold})`} />
        <circle cx="96" cy="32" r="6" fill={`url(#${gold})`} />
        <ellipse cx="96" cy="63" rx="32" ry="4.5" fill={`url(#${gold})`} />
      </g>
      {/* Shine and the red jewel. */}
      <ellipse cx="76" cy="74" rx="22" ry="9" fill={`url(#${shine})`} />
      <ellipse cx="98" cy="80" rx="8" ry="7" fill={`url(#${jewel})`} stroke="#6e430c" strokeWidth="1.6" />
      <circle cx="95.5" cy="77.5" r="2" fill="#fff" opacity="0.85" />
    </svg>
  );
}

/** The genie, arms folded, rising from a wisp of smoke. */
export function GenieArt({ className }: { className?: string }) {
  const body = useSvgId("genie-body");
  const tail = useSvgId("genie-tail");
  const red = useSvgId("genie-red");
  const ink = "#14204a";
  return (
    <svg className={className} viewBox="0 0 120 175" aria-hidden focusable="false">
      <defs>
        <linearGradient id={body} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6fa8ff" />
          <stop offset="1" stopColor="#2f5fc9" />
        </linearGradient>
        <linearGradient id={tail} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4f86ea" />
          <stop offset="1" stopColor="#9cc2ff" stopOpacity="0.15" />
        </linearGradient>
        <linearGradient id={red} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ef4a55" />
          <stop offset="1" stopColor="#a8172a" />
        </linearGradient>
      </defs>
      {/* The wisp of smoke for legs, curling down to the lamp. */}
      <path
        d="M42 104 C36 126 74 126 72 146 C70 160 58 162 66 175 C50 166 52 152 60 144 C68 134 40 132 44 104 Z M78 104 C84 118 70 126 74 136 C64 126 76 118 70 104 Z"
        fill={`url(#${tail})`}
      />
      <g stroke={ink} strokeWidth="1.6" strokeLinejoin="round">
        {/* Torso and upper arms. */}
        <path d="M36 72 C30 88 38 100 44 106 L76 106 C82 100 90 88 84 72 C76 64 44 64 36 72 Z" fill={`url(#${body})`} />
        <path d="M36 72 C26 76 24 90 32 96 L42 92 C38 86 38 80 40 74 Z" fill={`url(#${body})`} />
        <path d="M84 72 C94 76 96 90 88 96 L78 92 C82 86 82 80 80 74 Z" fill={`url(#${body})`} />
        {/* The red vest, open over the chest. */}
        <path d="M38 72 C36 86 40 98 46 106 L54 106 C52 92 52 80 52 67 C46 67 41 69 38 72 Z" fill={`url(#${red})`} />
        <path d="M82 72 C84 86 80 98 74 106 L66 106 C68 92 68 80 68 67 C74 67 79 69 82 72 Z" fill={`url(#${red})`} />
        {/* Folded forearms. */}
        <rect x="30" y="86" width="60" height="12" rx="6" fill={`url(#${body})`} />
        <path d="M60 87 L60 97" fill="none" strokeWidth="1.2" />
        {/* The sash and its knot. */}
        <path d="M42 102 L78 102 L80 111 L40 111 Z" fill={`url(#${red})`} />
        <path d="M74 106 L82 122 L76 121 Z M76 106 L88 118 L82 120 Z" fill={`url(#${red})`} />
        <circle cx="76" cy="106.5" r="3.5" fill="#f2c14e" />
        {/* Neck, ears, head. */}
        <path d="M53 58 L67 58 L68 68 L52 68 Z" fill={`url(#${body})`} />
        <path d="M42 42 L30 34 L41 52 Z M78 42 L90 34 L79 52 Z" fill={`url(#${body})`} />
        <circle cx="60" cy="45" r="19" fill={`url(#${body})`} />
        {/* The turban, with a gold jewel and a plume. */}
        <path d="M68 25 C66 12 74 4 84 2 C78 10 76 18 70 26 Z" fill="#dfe9ff" />
        <path d="M40 38 C38 16 82 16 80 38 C72 32 48 32 40 38 Z" fill={`url(#${red})`} />
        <path d="M46 30 C54 26 66 26 74 30" fill="none" strokeWidth="1.1" opacity="0.6" />
        <circle cx="60" cy="27" r="4" fill="#f2c14e" />
      </g>
      {/* The face. */}
      <g fill={ink}>
        <ellipse cx="52.5" cy="45" rx="2.7" ry="3.5" />
        <ellipse cx="67.5" cy="45" rx="2.7" ry="3.5" />
        <circle cx="53.4" cy="43.8" r="0.9" fill="#fff" />
        <circle cx="68.4" cy="43.8" r="0.9" fill="#fff" />
      </g>
      <g fill="none" stroke={ink} strokeWidth="1.6" strokeLinecap="round">
        <path d="M48 39.5 Q52 37 56 39" />
        <path d="M64 39 Q68 37 72 39.5" />
        <path d="M51 53 Q60 60 69 53" />
      </g>
      <circle cx="47" cy="51" r="3" fill="#ff6b7a" opacity="0.35" />
      <circle cx="73" cy="51" r="3" fill="#ff6b7a" opacity="0.35" />
    </svg>
  );
}

/** A four-pointed sparkle. */
export function SparkleArt({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden focusable="false">
      <path d="M12 0 C13 8 16 11 24 12 C16 13 13 16 12 24 C11 16 8 13 0 12 C8 11 11 8 12 0 Z" />
    </svg>
  );
}

/** A small one-colour lamp for buttons, in the text's colour. */
export function LampIcon() {
  return (
    <svg className="lamp-icon" viewBox="0 0 24 16" aria-hidden focusable="false">
      <g fill="currentColor">
        <path d="M4 9 Q4 13.5 11 13.5 Q15 13.5 17 11 L23 6 Q18 7.2 16 8.6 Q11 9.4 4 9 Z" />
        <path d="M7 8.9 Q8 5 11.5 5 Q15 5 16 8.6 Z" />
        <circle cx="11.5" cy="3.6" r="1.3" />
        <path d="M9 13.4 L8 15.5 L15 15.5 L14 13.4 Z" />
      </g>
      <path d="M4.6 9.6 C0.8 8.4 0.6 13.2 5.2 12" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

import Link from "next/link";
import { getActiveSocials, getSocialLabel } from "../../lib/socials";

type SocialLinksProps = {
  brandKey?: string;
  mode?: "minimal" | "footer" | "feature";
  theme?: "auto" | "dcc" | "parr" | "wta" | "sots";
  showLabels?: boolean;
  showPrimaryAccent?: boolean;
  className?: string;
};

function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

type SocialThemeKey = "dcc" | "parr" | "wta" | "sots";

const SOCIAL_THEME: Record<
  SocialThemeKey,
  {
    outer: string;
    badge: string;
    hover: string;
    primary: string;
  }
> = {
  dcc: {
    outer: "border-cyan-400/20 bg-cyan-400/10 text-cyan-50 shadow-[0_0_0_1px_rgba(34,211,238,0.04)]",
    badge: "border-cyan-300/25 bg-cyan-300/15 text-cyan-100",
    hover: "hover:-translate-y-[1px] hover:border-cyan-300/35 hover:bg-cyan-400/15 hover:shadow-[0_14px_30px_rgba(34,211,238,0.12)]",
    primary: "border-cyan-300/40 bg-cyan-300/14 shadow-[0_18px_40px_rgba(34,211,238,0.16)]",
  },
  parr: {
    outer: "border-fuchsia-400/20 bg-white/5 text-white shadow-[0_0_0_1px_rgba(217,70,239,0.04)]",
    badge: "border-fuchsia-300/25 bg-fuchsia-400/15 text-fuchsia-100",
    hover: "hover:-translate-y-[1px] hover:border-fuchsia-300/35 hover:bg-fuchsia-400/15 hover:shadow-[0_18px_34px_rgba(217,70,239,0.16)]",
    primary: "border-fuchsia-300/40 bg-fuchsia-400/18 shadow-[0_22px_44px_rgba(217,70,239,0.2)]",
  },
  wta: {
    outer: "border-sky-300/20 bg-sky-300/10 text-slate-50 shadow-[0_0_0_1px_rgba(125,211,252,0.04)]",
    badge: "border-sky-200/25 bg-sky-200/15 text-sky-50",
    hover: "hover:-translate-y-[1px] hover:border-sky-200/35 hover:bg-sky-300/15 hover:shadow-[0_14px_30px_rgba(125,211,252,0.14)]",
    primary: "border-sky-200/40 bg-sky-300/16 shadow-[0_18px_36px_rgba(125,211,252,0.18)]",
  },
  sots: {
    outer: "border-amber-300/20 bg-amber-300/10 text-white shadow-[0_0_0_1px_rgba(252,211,77,0.04)]",
    badge: "border-amber-200/25 bg-amber-200/15 text-amber-50",
    hover: "hover:-translate-y-[1px] hover:border-amber-200/35 hover:bg-amber-300/15 hover:shadow-[0_14px_28px_rgba(252,211,77,0.16)]",
    primary: "border-amber-200/40 bg-amber-300/18 shadow-[0_18px_38px_rgba(252,211,77,0.18)]",
  },
};

function inferTheme(brandKey: string): SocialThemeKey {
  if (brandKey === "partyatredrocks") return "parr";
  if (brandKey === "wta") return "wta";
  if (brandKey === "saveonthestrip") return "sots";
  return "dcc";
}

function platformIcon(platform: string) {
  const svgProps = {
    "aria-hidden": true as const,
    viewBox: "0 0 24 24",
    className: "h-4 w-4",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  switch (platform) {
    case "instagram":
      return <svg {...svgProps}><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="18" cy="6" r="0.8" fill="currentColor" stroke="none" /></svg>;
    case "facebook":
      return <svg {...svgProps} fill="currentColor" stroke="none"><path d="M13.4 21v-8h2.7l.4-3h-3.1V8.1c0-.9.3-1.5 1.6-1.5h1.7V3.9c-.3 0-1.4-.1-2.6-.1-2.6 0-4.4 1.6-4.4 4.5V10H7v3h2.7v8h3.7z" /></svg>;
    case "tiktok":
      return <svg {...svgProps}><path d="M14 4v10.3a4 4 0 1 1-3-3.9" /><path d="M14 4c.5 2.7 2.1 4.2 5 4.4" /></svg>;
    case "x":
      return <svg {...svgProps}><path d="M4 4l16 16M20 4L4 20" /></svg>;
    case "youtube":
      return <svg {...svgProps}><rect x="3" y="5" width="18" height="14" rx="4" /><path d="M10 9l5 3-5 3z" fill="currentColor" stroke="none" /></svg>;
    case "linkedin":
      return <svg {...svgProps}><circle cx="6" cy="7" r="1" fill="currentColor" stroke="none" /><path d="M5 10v9M10 19v-9m0 4a4 4 0 0 1 8 0v5" /></svg>;
    case "threads":
      return <svg {...svgProps}><path d="M19 12.5c-.2 4-2.7 6.5-6.7 6.5-4.6 0-7.4-3.3-7.4-8s2.8-8 7.4-8c3.4 0 5.9 1.8 6.6 4.8" /><path d="M18.8 12.3c-2.7-2-8.7-1.2-8.7 2.2 0 2.5 4.2 3.2 5.9 1.4 1.7-1.9 1.5-5.6-.6-7.3" /></svg>;
    case "spotify":
      return <svg {...svgProps}><circle cx="12" cy="12" r="9" /><path d="M7 10c3.8-1 7.4-.6 10.2 1M8 13c3-.7 5.8-.4 8.2.9M9 16c2.2-.4 4.1-.1 5.8.8" /></svg>;
    default:
      return <svg {...svgProps}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" /></svg>;
  }
}

export default function SocialLinks({
  brandKey = "dcc",
  mode = "footer",
  theme = "auto",
  showLabels = true,
  showPrimaryAccent = true,
  className,
}: SocialLinksProps) {
  const socials = getActiveSocials(brandKey);

  if (!socials.length) return null;

  const resolvedTheme = theme === "auto" ? inferTheme(brandKey) : theme;
  const themeStyles = SOCIAL_THEME[resolvedTheme];
  const wrapperClasses =
    mode === "feature"
      ? "grid gap-3 sm:grid-cols-2"
      : "flex flex-row flex-wrap items-center gap-3";

  return (
    <nav
      aria-label="Social links"
      className={cx(wrapperClasses, className)}
    >
      {socials.map((item) => {
        const label = getSocialLabel(item.platform);
        const text = item.handle || label;
        const isPrimary = showPrimaryAccent && item.primary;

        return (
          <Link
            key={`${brandKey}-${item.platform}-${item.url}`}
            href={item.url}
            target="_blank"
            rel="noreferrer noopener"
            aria-label={showLabels ? `${text} (${label})` : label}
            className={cx(
              "group rounded-full border backdrop-blur-[10px] transition duration-200",
              mode === "minimal" && "inline-flex items-center gap-2 px-2.5 py-1.5 text-xs font-semibold",
              mode === "footer" && "inline-flex items-center gap-2.5 px-3.5 py-2 text-sm font-semibold",
              mode === "feature" && "flex items-center justify-between gap-3 rounded-[1.15rem] px-4 py-3 text-sm font-semibold",
              themeStyles.outer,
              themeStyles.hover,
              isPrimary && themeStyles.primary,
            )}
          >
            <span
              className={cx(
                "inline-flex items-center justify-center rounded-full border font-bold uppercase tracking-[0.12em]",
                mode === "minimal" ? "min-w-[1.4rem] px-1.5 py-1 text-[10px]" : "min-w-[1.75rem] px-2 py-1 text-[10px]",
                themeStyles.badge,
              )}
            >
              {platformIcon(item.platform)}
            </span>
            {showLabels ? <span className={cx("leading-none", mode === "feature" && "flex-1")}>{text}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}

export { SocialLinks };

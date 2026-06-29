import { useEffect, useState } from "react";

type Theme = "light" | "dark";

function currentTheme(): Theme {
  if (typeof document === "undefined") return "dark";
  const attr = document.documentElement.getAttribute("data-theme");
  if (attr === "light" || attr === "dark") return attr;
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export default function ThemeToggle({ floating = false }: { floating?: boolean }) {
  // Start as "dark" on both server and first client render to avoid a
  // hydration mismatch; correct to the real theme right after mount.
  const [theme, setTheme] = useState<Theme>("dark");

  useEffect(() => {
    setTheme(currentTheme());

    // Keep following the OS while the user hasn't made an explicit choice.
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = () => {
      if (!localStorage.getItem("theme")) setTheme(mq.matches ? "light" : "dark");
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const toggle = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("theme", next);
    } catch {
      /* private mode — best effort */
    }
  };

  const isLight = theme === "light";

  return (
    <button
      type="button"
      className={`theme-toggle ${floating ? "is-floating" : ""}`}
      onClick={toggle}
      aria-label={isLight ? "切换到暗色模式" : "切换到亮色模式"}
      title={isLight ? "切换到暗色模式" : "切换到亮色模式"}
    >
      {isLight ? (
        // Sun — light mode is on
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
          <circle cx="12" cy="12" r="4.2" />
          <path
            d="M12 2.5v2.4M12 19.1v2.4M21.5 12h-2.4M4.9 12H2.5M18.7 5.3l-1.7 1.7M7 17l-1.7 1.7M18.7 18.7L17 17M7 7L5.3 5.3"
            strokeLinecap="round"
          />
        </svg>
      ) : (
        // Moon — dark mode is on
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="M20 14.2A8 8 0 0 1 9.8 4a6.5 6.5 0 1 0 10.2 10.2z" strokeLinejoin="round" />
        </svg>
      )}
    </button>
  );
}

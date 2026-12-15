import Link from "next/link";
import styles from "./SiteHeader.module.css";
import { ThemeToggle } from "./ThemeToggle";

const NAV = [
  { href: "/watchlist", label: "Watchlist" },
  { href: "/wallet", label: "Wallet" },
  { href: "/methodology", label: "Methodology" },
  { href: "/validation", label: "Validation" },
  { href: "/docs/api", label: "API" },
];

export function SiteHeader() {
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link href="/" className={styles.mark} aria-label="Haircut, home">
          Haircut
        </Link>
        <div className={styles.right}>
          <nav aria-label="Main">
            <ul className={styles.nav}>
              {NAV.map((item) => (
                <li key={item.href}>
                  <Link href={item.href}>{item.label}</Link>
                </li>
              ))}
            </ul>
          </nav>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}

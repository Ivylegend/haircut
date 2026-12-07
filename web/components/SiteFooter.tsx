import { CoinGeckoCredit } from "./CoinGeckoCredit";
import styles from "./SiteFooter.module.css";

export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <CoinGeckoCredit />
        <p className={styles.note}>
          Haircuts, tiers, loan-to-value figures and confidence ratings are computed by Haircut&rsquo;s own model. They are not
          CoinGecko data, they are estimates rather than quotes, and they are not financial advice. Market and onchain data comes
          from CoinGecko; mint authority, supply and wallet holdings are read directly from Solana.
        </p>
        <p className={styles.note}>
          Built for the Long Tail hackathon, December 2026.{" "}
          <a href="https://github.com/Ivylegend/haircut">Source on GitHub</a>.
        </p>
      </div>
    </footer>
  );
}

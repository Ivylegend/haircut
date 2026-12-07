import styles from "./CoinGeckoCredit.module.css";

/**
 * Attribution required by CoinGecko's attribution guide
 * (brand.coingecko.com/resources/attribution-guide). Wording is one of the approved text attributions.
 * `onchain` uses the approved GeckoTerminal wording for DEX pool data.
 */
export function CoinGeckoCredit({ onchain = false, className }: { onchain?: boolean; className?: string }) {
  return (
    <p className={`${styles.credit} ${className ?? ""}`}>
      {onchain ? (
        <>
          On-chain data provided by{" "}
          <a href="https://www.geckoterminal.com?utm_source=haircut&utm_medium=referral">GeckoTerminal</a>
          {" "}via the CoinGecko API
        </>
      ) : (
        <>
          Data provided by <a href="https://www.coingecko.com?utm_source=haircut&utm_medium=referral">CoinGecko</a>
        </>
      )}
    </p>
  );
}

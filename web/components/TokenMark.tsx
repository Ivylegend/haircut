import styles from "./TokenMark.module.css";

/**
 * Token logo from CoinGecko's image URL. Without one, a typographic monogram: never a generic icon.
 */
export function TokenMark({ imageUrl, symbol, size = 40 }: { imageUrl: string | null; symbol: string | null; size?: number }) {
  const letters = (symbol ?? "?").replace(/^\$/, "").slice(0, 2);
  if (imageUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- CoinGecko serves sized images already
      <img className={styles.logo} src={imageUrl} alt="" width={size} height={size} loading="lazy" decoding="async" />
    );
  }
  return (
    <span className={styles.mono} style={{ width: size, height: size, fontSize: size * 0.42 }} aria-hidden="true">
      {letters}
    </span>
  );
}

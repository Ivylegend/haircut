import doc from "./Doc.module.css";
import styles from "./Skeleton.module.css";

/** Loading state: the page's shape in hairlines, plus a plain sentence saying what is being fetched. */
export function Skeleton({ label }: { label: string }) {
  return (
    <div className={doc.doc} aria-busy="true">
      <p className={styles.label} role="status">
        {label}
      </p>
      <div className={styles.block} style={{ width: "40%", height: "2.5rem" }} />
      <div className={styles.block} style={{ width: "70%", height: "5rem", marginTop: "2rem" }} />
      <div className={styles.block} style={{ width: "55%", height: "5rem" }} />
      <div className={styles.rule} />
      <div className={styles.block} style={{ width: "100%", height: "14rem" }} />
    </div>
  );
}

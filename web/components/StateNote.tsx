import styles from "./StateNote.module.css";

/**
 * The designed block for empty, error, insufficient-data and low-confidence states.
 * `tone` sets the rule colour: risk for failures, neutral for empty, safe never (nothing to celebrate).
 */
export function StateNote({
  title,
  children,
  tone = "neutral",
  action,
  role,
}: {
  title: string;
  children?: React.ReactNode;
  tone?: "neutral" | "risk";
  action?: React.ReactNode;
  role?: "alert" | "status";
}) {
  return (
    <div className={`${styles.note} ${tone === "risk" ? styles.risk : ""}`} role={role}>
      <h2 className={styles.title}>{title}</h2>
      {children ? <div className={styles.body}>{children}</div> : null}
      {action ? <div className={styles.action}>{action}</div> : null}
    </div>
  );
}

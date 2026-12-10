import styles from "./loading.module.css";

export default function AdminLoading() {
  return (
    <div className={styles.wrap} aria-busy="true" aria-label="Loading">
      <div className={styles.header}>
        <div className={`${styles.bone} ${styles.w20}`} />
        <div className={`${styles.bone} ${styles.title}`} />
        <div className={`${styles.bone} ${styles.w35}`} />
      </div>

      <div className={styles.grid}>
        <div className={`${styles.card} ${styles.tall}`}>
          <div className={`${styles.bone} ${styles.w25}`} />
          <div className={styles.row3}>
            <div className={styles.block} />
            <div className={styles.block} />
            <div className={styles.block} />
          </div>
          <div className={styles.chart} />
        </div>
        <div className={`${styles.card} ${styles.tall}`}>
          <div className={`${styles.bone} ${styles.w35}`} />
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={styles.listRow}>
              <div className={styles.circle} />
              <div className={styles.lines}>
                <div className={`${styles.bone} ${styles.w60}`} />
                <div className={`${styles.bone} ${styles.w80}`} />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className={styles.grid}>
        <div className={styles.card}>
          <div className={`${styles.bone} ${styles.w25}`} />
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className={styles.tableRow} />
          ))}
        </div>
        <div className={styles.card}>
          <div className={`${styles.bone} ${styles.w35}`} />
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className={styles.meterRow} />
          ))}
        </div>
      </div>
    </div>
  );
}

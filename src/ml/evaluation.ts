export function evaluate(labels: number[], probabilities: number[], threshold: number) {
  const ranked = probabilities.map((probability, i) => ({ probability, label: labels[i] }));
  const positives = labels.reduce((sum, label) => sum + label, 0);
  const negatives = labels.length - positives;
  let tp = 0;
  let fp = 0;
  let brier = 0;
  for (const { probability, label } of ranked) {
    brier += (probability - label) ** 2;
    if (probability >= threshold) {
      tp += label;
      fp += 1 - label;
    }
  }
  const fn = positives - tp;
  const tn = negatives - fp;
  const precision = tp + fp ? tp / (tp + fp) : 0;
  const recall = positives ? tp / positives : 0;
  const f1 = 2 * tp + fp + fn ? (2 * tp) / (2 * tp + fp + fn) : 0;

  ranked.sort((a, b) => b.probability - a.probability);
  const curve = [{ recall: 0, precision: 1 }];
  let rocAuc = 0;
  let averagePrecision = 0;
  let rankedTp = 0;
  let rankedFp = 0;
  let previousTpr = 0;
  let previousFpr = 0;
  for (let i = 0; i < ranked.length;) {
    // A threshold includes every session tied at its score.
    const score = ranked[i].probability;
    do {
      rankedTp += ranked[i].label;
      rankedFp += 1 - ranked[i].label;
      i++;
    } while (i < ranked.length && ranked[i].probability === score);
    const tpr = positives ? rankedTp / positives : 0;
    const fpr = negatives ? rankedFp / negatives : 0;
    const pointPrecision = rankedTp / i;
    rocAuc += ((fpr - previousFpr) * (tpr + previousTpr)) / 2;
    averagePrecision += (tpr - previousTpr) * pointPrecision;
    curve.push({ recall: tpr, precision: pointPrecision });
    previousTpr = tpr;
    previousFpr = fpr;
  }

  return {
    rocAuc: positives && negatives ? rocAuc : null,
    averagePrecision: positives ? averagePrecision : null,
    brier: labels.length ? brier / labels.length : null,
    precision,
    recall,
    f1,
    confusion: { tp, fp, tn, fn },
    curve,
  };
}

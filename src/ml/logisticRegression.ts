const L2 = 0.01;
const MAX_ITERATIONS = 600;
const GRADIENT_TOLERANCE = 1e-6;

export function sigmoid(value: number): number {
  if (value >= 0) {
    return 1 / (1 + Math.exp(-value));
  }
  const exponential = Math.exp(value);
  return exponential / (1 + exponential);
}

function dot(a: number[], b: number[]): number {
  return a.reduce((sum, value, i) => sum + value * b[i], 0);
}

export function fitLogisticRegression(rows: number[][], labels: number[]) {
  const prevalence = labels.reduce((sum, label) => sum + label, 0) / labels.length;
  if (!(prevalence > 0 && prevalence < 1)) {
    throw new Error('Logistic regression requires both purchase and non-purchase sessions.');
  }

  const priorLogOdds = Math.log(prevalence / (1 - prevalence));
  // Each class contributes half of the training objective.
  const weights = labels.map((label) => 0.5 / (label ? prevalence : 1 - prevalence));
  let coefficients = rows[0].map(() => 0);
  let intercept = 0;

  function objective(beta: number[], bias: number, gradient?: number[]) {
    let loss = (L2 * dot(beta, beta)) / 2;
    let biasGradient = 0;
    rows.forEach((row, i) => {
      const logit = bias + dot(beta, row);
      const signedError = labels[i] === 1 ? -logit : logit;
      const weight = weights[i] / rows.length;
      // Stable softplus computes the binary log loss without taking log(0).
      loss += weight * (Math.max(0, signedError) + Math.log1p(Math.exp(-Math.abs(signedError))));
      if (gradient) {
        const residual = weight * (labels[i] === 1 ? -sigmoid(-logit) : sigmoid(logit));
        biasGradient += residual;
        for (let j = 0; j < row.length; j++) {
          gradient[j] += residual * row[j];
        }
      }
    });
    return { loss, biasGradient };
  }

  let step = 1;
  let converged = false;
  for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
    const gradient = coefficients.map((value) => L2 * value);
    const { loss, biasGradient } = objective(coefficients, intercept, gradient);
    const squaredNorm = dot(gradient, gradient) + biasGradient ** 2;
    if (squaredNorm <= GRADIENT_TOLERANCE ** 2) {
      converged = true;
      break;
    }

    // Backtracking lets the full-batch optimizer accommodate rare, large features.
    step = Math.min(step * 1.5, 16);
    while (step > 1e-12) {
      const nextCoefficients = coefficients.map((value, i) => value - step * gradient[i]);
      const nextIntercept = intercept - step * biasGradient;
      if (objective(nextCoefficients, nextIntercept).loss <= loss - 0.0001 * step * squaredNorm) {
        coefficients = nextCoefficients;
        intercept = nextIntercept;
        break;
      }
      step /= 2;
    }
    if (step <= 1e-12) {
      break;
    }
  }

  return { coefficients, intercept, priorLogOdds, converged };
}

export function predictProbability(model: ReturnType<typeof fitLogisticRegression>, features: number[]) {
  // Undo the artificial 50/50 training prior on the log-odds scale.
  return sigmoid(model.intercept + dot(model.coefficients, features) + model.priorLogOdds);
}

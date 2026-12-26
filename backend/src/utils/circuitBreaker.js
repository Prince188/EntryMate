const logger = require('./logger');

class CircuitBreaker {
  constructor(name, {
    failureThreshold = 5,
    resetTimeoutMs = 30000,
    callTimeoutMs = 10000,
    onStateChange = null,
  } = {}) {
    this.name = name;
    this.failureThreshold = failureThreshold;
    this.resetTimeoutMs = resetTimeoutMs;
    this.callTimeoutMs = callTimeoutMs;
    this.onStateChange = onStateChange;
    this.state = 'CLOSED'; // CLOSED | OPEN | HALF_OPEN
    this.failures = 0;
    this.nextAttemptAt = 0;
    this.lastError = '';
  }

  transition(nextState, reason = '') {
    if (this.state === nextState) return;
    const prev = this.state;
    this.state = nextState;
    logger.warn('circuit_breaker.state_change', {
      breaker: this.name,
      from: prev,
      to: nextState,
      reason,
      failures: this.failures,
    });
    if (typeof this.onStateChange === 'function') {
      try {
        this.onStateChange({ breaker: this.name, from: prev, to: nextState, reason, failures: this.failures });
      } catch {}
    }
  }

  async exec(fn, { timeoutMs = this.callTimeoutMs, isFailure = null } = {}) {
    if (this.state === 'OPEN') {
      if (Date.now() < this.nextAttemptAt) {
        const err = new Error(`Circuit breaker "${this.name}" is OPEN`);
        err.code = 'CIRCUIT_OPEN';
        err.status = 503;
        throw err;
      }
      this.transition('HALF_OPEN', 'cooldown_elapsed');
    }

    let timer;
    try {
      const result = await Promise.race([
        Promise.resolve().then(() => fn()),
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            const timeoutErr = new Error(`${this.name} timed out after ${timeoutMs}ms`);
            timeoutErr.code = 'UPSTREAM_TIMEOUT';
            timeoutErr.status = 504;
            reject(timeoutErr);
          }, timeoutMs);
          if (typeof timer.unref === 'function') timer.unref();
        }),
      ]);
      clearTimeout(timer);
      this.failures = 0;
      this.lastError = '';
      if (this.state !== 'CLOSED') this.transition('CLOSED', 'probe_succeeded');
      return result;
    } catch (err) {
      clearTimeout(timer);
      const countAsFailure = typeof isFailure === 'function' ? isFailure(err) : true;
      if (countAsFailure) {
        this.failures += 1;
        this.lastError = err?.message || 'unknown error';
        if (this.state === 'HALF_OPEN' || this.failures >= this.failureThreshold) {
          this.nextAttemptAt = Date.now() + this.resetTimeoutMs;
          this.transition('OPEN', this.lastError);
        }
      }
      throw err;
    }
  }

  snapshot() {
    return {
      name: this.name,
      state: this.state,
      failures: this.failures,
      failureThreshold: this.failureThreshold,
      nextAttemptAt: this.nextAttemptAt ? new Date(this.nextAttemptAt).toISOString() : null,
      lastError: this.lastError,
    };
  }
}

module.exports = { CircuitBreaker };

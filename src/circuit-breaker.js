/**
 * CircuitBreaker - Protects transport from overwhelming the backend
 * Implements circuit breaker pattern with exponential backoff
 */

class CircuitBreaker {
    constructor(config = {}) {
        this.failureThreshold = config.failureThreshold || 5; // Failures before opening
        this.successThreshold = config.successThreshold || 2; // Successes to close
        this.timeout = config.timeout || 60000; // Time before trying again (60s)
        this.halfOpenTimeout = config.halfOpenTimeout || 30000; // Time in half-open state
        this.debug = config.debug || false;
        
        // Circuit states: 'CLOSED' (normal), 'OPEN' (failing), 'HALF_OPEN' (testing)
        this.state = 'CLOSED';
        this.failureCount = 0;
        this.successCount = 0;
        this.nextAttempt = Date.now();
        this.stateChangedAt = Date.now();
        
        // Statistics
        this.stats = {
            totalRequests: 0,
            totalFailures: 0,
            totalSuccesses: 0,
            totalRejections: 0,
            stateChanges: {
                closed: 0,
                open: 0,
                halfOpen: 0
            }
        };
    }
    
    /**
     * Execute an async function with circuit breaker protection
     */
    async execute(fn) {
        this.stats.totalRequests++;
        
        // Check if circuit is open
        if (this.state === 'OPEN') {
            if (Date.now() < this.nextAttempt) {
                this.stats.totalRejections++;
                const waitTime = Math.round((this.nextAttempt - Date.now()) / 1000);
                throw new Error(`Circuit breaker is OPEN. Retry in ${waitTime}s`);
            }
            
            // Move to half-open state
            this._transitionTo('HALF_OPEN');
        }
        
        try {
            const result = await fn();
            this._onSuccess();
            return result;
        } catch (error) {
            this._onFailure(error);
            throw error;
        }
    }
    
    /**
     * Handle successful execution
     */
    _onSuccess() {
        this.stats.totalSuccesses++;
        this.failureCount = 0;
        
        if (this.state === 'HALF_OPEN') {
            this.successCount++;
            
            if (this.successCount >= this.successThreshold) {
                this._transitionTo('CLOSED');
            }
        }
    }
    
    /**
     * Handle failed execution
     */
    _onFailure(error) {
        this.stats.totalFailures++;
        this.failureCount++;
        this.successCount = 0;
        
        if (this.debug) {
            console.error(`[CircuitBreaker] Failure ${this.failureCount}/${this.failureThreshold}:`, error.message);
        }
        
        if (this.state === 'HALF_OPEN' || this.failureCount >= this.failureThreshold) {
            this._transitionTo('OPEN');
        }
    }
    
    /**
     * Transition to a new state
     */
    _transitionTo(newState) {
        const oldState = this.state;
        this.state = newState;
        this.stateChangedAt = Date.now();
        this.stats.stateChanges[newState.toLowerCase()]++;
        
        if (newState === 'OPEN') {
            this.nextAttempt = Date.now() + this.timeout;
            this.failureCount = 0;
            
            if (this.debug) {
                console.warn(`[CircuitBreaker] ${oldState} → OPEN (next attempt in ${this.timeout / 1000}s)`);
            }
        } else if (newState === 'HALF_OPEN') {
            this.successCount = 0;
            
            if (this.debug) {
                console.log(`[CircuitBreaker] ${oldState} → HALF_OPEN (testing)`);
            }
        } else if (newState === 'CLOSED') {
            this.failureCount = 0;
            this.successCount = 0;
            
            if (this.debug) {
                console.log(`[CircuitBreaker] ${oldState} → CLOSED (normal operation)`);
            }
        }
    }
    
    /**
     * Check if circuit allows requests
     */
    isOpen() {
        return this.state === 'OPEN' && Date.now() < this.nextAttempt;
    }
    
    /**
     * Get circuit state
     */
    getState() {
        return {
            state: this.state,
            failureCount: this.failureCount,
            successCount: this.successCount,
            nextAttempt: this.state === 'OPEN' ? new Date(this.nextAttempt).toISOString() : null,
            stateChangedAt: new Date(this.stateChangedAt).toISOString(),
            stats: this.stats
        };
    }
    
    /**
     * Manually reset circuit to closed
     */
    reset() {
        this._transitionTo('CLOSED');
        this.failureCount = 0;
        this.successCount = 0;
    }
    
    /**
     * Force open the circuit
     */
    forceOpen() {
        this._transitionTo('OPEN');
    }
}

module.exports = CircuitBreaker;

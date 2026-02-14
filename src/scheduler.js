/**
 * Scheduler - Time-based flushing engine
 * Manages periodic metric flushing with lifecycle control
 */

class Scheduler {
    constructor(config = {}) {
        this.interval = config.interval || 30000; // Default 30 seconds
        this.debug = config.debug || false;
        this.timerId = null;
        this.isRunning = false;
        this.onFlush = null; // Callback function
        this.flushCount = 0;
        this.errorCount = 0;
    }

    /**
     * Starts the scheduler
     * @param {Function} onFlush - Callback function to execute on each flush
     */
    start(onFlush) {
        if (this.isRunning) {
            if (this.debug) {
                console.warn('[ApiLogger Scheduler] Already running');
            }
            return;
        }

        if (typeof onFlush !== 'function') {
            throw new TypeError('onFlush callback must be a function');
        }

        this.onFlush = onFlush;
        this.isRunning = true;
        this.flushCount = 0;
        this.errorCount = 0;

        // Start periodic flushing
        this.timerId = setInterval(() => {
            this._executeFlush();
        }, this.interval);

        // Prevent Node.js from waiting for the timer to complete before exiting
        if (this.timerId.unref) {
            this.timerId.unref();
        }

        if (this.debug) {
            console.log(`[ApiLogger Scheduler] Started with ${this.interval}ms interval`);
        }
    }

    /**
     * Stops the scheduler
     */
    stop() {
        if (!this.isRunning) {
            return;
        }

        if (this.timerId) {
            clearInterval(this.timerId);
            this.timerId = null;
        }

        this.isRunning = false;

        if (this.debug) {
            console.log(`[ApiLogger Scheduler] Stopped after ${this.flushCount} flushes (${this.errorCount} errors)`);
        }
    }

    /**
     * Immediately triggers a flush (in addition to scheduled flushes)
     * @returns {Promise<void>}
     */
    async flushNow() {
        if (!this.onFlush) {
            throw new Error('Scheduler not started - no flush callback registered');
        }

        return this._executeFlush();
    }

    /**
     * Internal method to execute flush
     */
    async _executeFlush() {
        if (!this.onFlush) {
            return;
        }

        try {
            this.flushCount++;
            
            if (this.debug) {
                console.log(`[ApiLogger Scheduler] Executing flush #${this.flushCount}`);
            }

            await this.onFlush();
        } catch (error) {
            this.errorCount++;
            
            if (this.debug) {
                console.error(`[ApiLogger Scheduler] Flush error #${this.errorCount}:`, error.message);
            }
            
            // Don't throw - we don't want to stop the scheduler on errors
            // Errors should be handled by the onFlush callback itself
        }
    }

    /**
     * Gets scheduler statistics
     */
    getStats() {
        return {
            isRunning: this.isRunning,
            interval: this.interval,
            flushCount: this.flushCount,
            errorCount: this.errorCount,
            nextFlushIn: this.isRunning ? this.interval : null
        };
    }

    /**
     * Updates the flush interval (requires restart)
     */
    setInterval(newInterval) {
        const wasRunning = this.isRunning;
        const callback = this.onFlush;

        if (wasRunning) {
            this.stop();
        }

        this.interval = newInterval;

        if (wasRunning && callback) {
            this.start(callback);
        }

        if (this.debug) {
            console.log(`[ApiLogger Scheduler] Interval updated to ${newInterval}ms`);
        }
    }
}

module.exports = Scheduler;

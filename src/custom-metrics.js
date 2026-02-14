/**
 * CustomMetrics - API for tracking custom application metrics
 * Allows developers to track business metrics, counters, gauges, histograms
 */

class CustomMetrics {
    constructor(config = {}) {
        this.maxMetrics = config.maxMetrics || 500;
        this.debug = config.debug || false;
        
        // Metric storage by type
        this.counters = new Map(); // Simple counters
        this.gauges = new Map();   // Current value metrics
        this.histograms = new Map(); // Distribution metrics
        this.timers = new Map();   // Timing metrics
        
        // Active timers (for timing operations)
        this.activeTimers = new Map();
        
        // Statistics
        this.stats = {
            totalMetrics: 0,
            droppedMetrics: 0
        };
    }
    
    /**
     * Increment a counter
     */
    increment(name, value = 1, tags = {}) {
        const key = this._createKey(name, tags);
        
        if (!this.counters.has(key)) {
            if (this._checkLimit()) {
                this.counters.set(key, {
                    name,
                    type: 'counter',
                    value: 0,
                    tags
                });
            } else {
                return;
            }
        }
        
        const counter = this.counters.get(key);
        counter.value += value;
        counter.lastUpdated = new Date().toISOString();
    }
    
    /**
     * Decrement a counter
     */
    decrement(name, value = 1, tags = {}) {
        this.increment(name, -value, tags);
    }
    
    /**
     * Set a gauge value
     */
    gauge(name, value, tags = {}) {
        const key = this._createKey(name, tags);
        
        if (!this.gauges.has(key)) {
            if (!this._checkLimit()) return;
        }
        
        this.gauges.set(key, {
            name,
            type: 'gauge',
            value,
            tags,
            lastUpdated: new Date().toISOString()
        });
    }
    
    /**
     * Record a histogram value
     */
    histogram(name, value, tags = {}) {
        const key = this._createKey(name, tags);
        
        if (!this.histograms.has(key)) {
            if (!this._checkLimit()) {
                return;
            }
            
            this.histograms.set(key, {
                name,
                type: 'histogram',
                tags,
                values: [],
                count: 0,
                sum: 0,
                min: Infinity,
                max: -Infinity,
                avg: 0,
                p50: 0,
                p95: 0,
                p99: 0
            });
        }
        
        const histogram = this.histograms.get(key);
        histogram.values.push(value);
        histogram.count++;
        histogram.sum += value;
        histogram.min = Math.min(histogram.min, value);
        histogram.max = Math.max(histogram.max, value);
        histogram.avg = histogram.sum / histogram.count;
        histogram.lastUpdated = new Date().toISOString();
        
        // Limit stored values (keep last 1000)
        if (histogram.values.length > 1000) {
            histogram.values = histogram.values.slice(-1000);
        }
        
        // Calculate percentiles
        this._calculatePercentiles(histogram);
    }
    
    /**
     * Start a timer
     */
    startTimer(name, tags = {}) {
        const timerId = `${name}::${Date.now()}::${Math.random()}`;
        
        this.activeTimers.set(timerId, {
            name,
            tags,
            startTime: Date.now(),
            startHrTime: process.hrtime()
        });
        
        return timerId;
    }
    
    /**
     * Stop a timer and record the duration
     */
    stopTimer(timerId) {
        const timer = this.activeTimers.get(timerId);
        
        if (!timer) {
            if (this.debug) {
                console.warn(`[CustomMetrics] Timer not found: ${timerId}`);
            }
            return;
        }
        
        const [seconds, nanoseconds] = process.hrtime(timer.startHrTime);
        const duration = seconds * 1000 + nanoseconds / 1000000; // Convert to ms
        
        this.histogram(timer.name, duration, timer.tags);
        this.activeTimers.delete(timerId);
        
        return duration;
    }
    
    /**
     * Time an async function
     */
    async time(name, fn, tags = {}) {
        const timerId = this.startTimer(name, tags);
        
        try {
            const result = await fn();
            this.stopTimer(timerId);
            return result;
        } catch (error) {
            this.stopTimer(timerId);
            throw error;
        }
    }
    
    /**
     * Calculate percentiles for histogram
     */
    _calculatePercentiles(histogram) {
        const sorted = [...histogram.values].sort((a, b) => a - b);
        const count = sorted.length;
        
        if (count === 0) return;
        
        histogram.p50 = this._percentile(sorted, 0.50);
        histogram.p95 = this._percentile(sorted, 0.95);
        histogram.p99 = this._percentile(sorted, 0.99);
    }
    
    /**
     * Get percentile value
     */
    _percentile(sorted, p) {
        const index = Math.ceil(sorted.length * p) - 1;
        return sorted[Math.max(0, index)];
    }
    
    /**
     * Create unique key for metric
     */
    _createKey(name, tags) {
        if (Object.keys(tags).length === 0) {
            return name;
        }
        
        const tagString = Object.entries(tags)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([k, v]) => `${k}=${v}`)
            .join(',');
        
        return `${name}{${tagString}}`;
    }
    
    /**
     * Check if we can add more metrics
     */
    _checkLimit() {
        const totalMetrics = this.counters.size + this.gauges.size + 
                           this.histograms.size + this.timers.size;
        
        if (totalMetrics >= this.maxMetrics) {
            this.stats.droppedMetrics++;
            
            if (this.debug) {
                console.warn(`[CustomMetrics] Max metrics limit reached (${this.maxMetrics})`);
            }
            
            return false;
        }
        
        return true;
    }
    
    /**
     * Get all metrics
     */
    getMetrics() {
        const metrics = {
            counters: Array.from(this.counters.values()),
            gauges: Array.from(this.gauges.values()),
            histograms: Array.from(this.histograms.values()).map(h => ({
                ...h,
                values: undefined, // Don't include raw values in output
                p50: Math.round(h.p50 * 100) / 100,
                p95: Math.round(h.p95 * 100) / 100,
                p99: Math.round(h.p99 * 100) / 100,
                avg: Math.round(h.avg * 100) / 100,
                min: Math.round(h.min * 100) / 100,
                max: Math.round(h.max * 100) / 100
            }))
        };
        
        return metrics;
    }
    
    /**
     * Flush metrics (returns and clears)
     */
    flush() {
        const metrics = this.getMetrics();
        this.clear();
        return metrics;
    }
    
    /**
     * Clear all metrics
     */
    clear() {
        this.counters.clear();
        this.gauges.clear();
        this.histograms.clear();
        this.timers.clear();
    }
    
    /**
     * Get statistics
     */
    getStats() {
        return {
            ...this.stats,
            totalMetrics: this.counters.size + this.gauges.size + 
                         this.histograms.size + this.timers.size,
            counters: this.counters.size,
            gauges: this.gauges.size,
            histograms: this.histograms.size,
            activeTimers: this.activeTimers.size
        };
    }
}

module.exports = CustomMetrics;

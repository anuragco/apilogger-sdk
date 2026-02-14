/**
 * AdaptiveSampler - Intelligent request sampling based on load
 * Automatically adjusts sampling rate to prevent server overload
 */

class AdaptiveSampler {
    constructor(config = {}) {
        this.minSampleRate = config.minSampleRate || 0.01; // 1% minimum
        this.maxSampleRate = config.maxSampleRate || 1.0;  // 100% maximum
        this.targetLatency = config.targetLatency || 100; // Target avg latency in ms
        this.adjustInterval = config.adjustInterval || 30000; // Adjust every 30s
        this.debug = config.debug || false;
        
        // Current sampling rate
        this.currentRate = this.maxSampleRate;
        
        // Metrics for adaptive decision
        this.windowMetrics = {
            totalRequests: 0,
            sampledRequests: 0,
            avgLatency: 0,
            errorRate: 0,
            memoryUsage: 0
        };
        
        // History for trend analysis
        this.history = [];
        this.maxHistorySize = 10;
        
        // Last adjustment time
        this.lastAdjustment = Date.now();
        
        // Statistics
        this.stats = {
            adjustments: 0,
            totalRequests: 0,
            totalSampled: 0,
            totalDropped: 0
        };
    }
    
    /**
     * Decide whether to sample this request
     */
    shouldSample() {
        this.stats.totalRequests++;
        this.windowMetrics.totalRequests++;
        
        // Always sample if we're at max rate
        if (this.currentRate >= this.maxSampleRate) {
            this.stats.totalSampled++;
            this.windowMetrics.sampledRequests++;
            return true;
        }
        
        // Probabilistic sampling
        const sample = Math.random() < this.currentRate;
        
        if (sample) {
            this.stats.totalSampled++;
            this.windowMetrics.sampledRequests++;
        } else {
            this.stats.totalDropped++;
        }
        
        return sample;
    }
    
    /**
     * Update metrics for adaptive adjustment
     */
    recordMetric(metric) {
        const { latency, error, memoryUsagePercent } = metric;
        
        // Update running averages
        const n = this.windowMetrics.sampledRequests;
        
        if (latency !== undefined) {
            this.windowMetrics.avgLatency = 
                (this.windowMetrics.avgLatency * (n - 1) + latency) / n;
        }
        
        if (error !== undefined) {
            const errorCount = error ? 1 : 0;
            this.windowMetrics.errorRate = 
                (this.windowMetrics.errorRate * (n - 1) + errorCount) / n;
        }
        
        if (memoryUsagePercent !== undefined) {
            this.windowMetrics.memoryUsage = memoryUsagePercent;
        }
    }
    
    /**
     * Adjust sampling rate based on current metrics
     */
    adjust() {
        const now = Date.now();
        
        // Only adjust at specified intervals
        if (now - this.lastAdjustment < this.adjustInterval) {
            return;
        }
        
        const metrics = this.windowMetrics;
        
        // Don't adjust if no data
        if (metrics.sampledRequests === 0) {
            this._resetWindow();
            return;
        }
        
        // Calculate new rate based on multiple factors
        let newRate = this.currentRate;
        
        // Factor 1: Latency (50% weight)
        if (metrics.avgLatency > this.targetLatency * 1.5) {
            // High latency - reduce sampling
            newRate *= 0.7;
        } else if (metrics.avgLatency < this.targetLatency * 0.5) {
            // Low latency - can increase sampling
            newRate *= 1.3;
        }
        
        // Factor 2: Error rate (30% weight)
        if (metrics.errorRate > 0.1) {
            // High error rate - reduce sampling
            newRate *= 0.8;
        }
        
        // Factor 3: Memory usage (20% weight)
        if (metrics.memoryUsage > 80) {
            // High memory - reduce sampling
            newRate *= 0.6;
        } else if (metrics.memoryUsage < 50) {
            // Low memory - can increase sampling
            newRate *= 1.2;
        }
        
        // Clamp to min/max
        newRate = Math.max(this.minSampleRate, Math.min(this.maxSampleRate, newRate));
        
        // Apply change if significant (>5% difference)
        if (Math.abs(newRate - this.currentRate) > 0.05) {
            const oldRate = this.currentRate;
            this.currentRate = Math.round(newRate * 100) / 100;
            this.stats.adjustments++;
            
            if (this.debug) {
                console.log(`[AdaptiveSampler] Rate adjusted: ${(oldRate * 100).toFixed(1)}% → ${(this.currentRate * 100).toFixed(1)}%`, {
                    avgLatency: Math.round(metrics.avgLatency),
                    errorRate: (metrics.errorRate * 100).toFixed(1) + '%',
                    memoryUsage: metrics.memoryUsage.toFixed(1) + '%'
                });
            }
        }
        
        // Store in history
        this.history.push({
            timestamp: new Date().toISOString(),
            rate: this.currentRate,
            metrics: { ...metrics }
        });
        
        // Limit history size
        if (this.history.length > this.maxHistorySize) {
            this.history.shift();
        }
        
        // Reset window
        this._resetWindow();
        this.lastAdjustment = now;
    }
    
    /**
     * Reset window metrics
     */
    _resetWindow() {
        this.windowMetrics = {
            totalRequests: 0,
            sampledRequests: 0,
            avgLatency: 0,
            errorRate: 0,
            memoryUsage: 0
        };
    }
    
    /**
     * Get current sampling rate
     */
    getRate() {
        return this.currentRate;
    }
    
    /**
     * Get statistics
     */
    getStats() {
        const samplingEfficiency = this.stats.totalRequests > 0
            ? (this.stats.totalSampled / this.stats.totalRequests) * 100
            : 100;
        
        return {
            currentRate: this.currentRate,
            currentRatePercent: (this.currentRate * 100).toFixed(1) + '%',
            totalRequests: this.stats.totalRequests,
            totalSampled: this.stats.totalSampled,
            totalDropped: this.stats.totalDropped,
            samplingEfficiency: samplingEfficiency.toFixed(1) + '%',
            adjustments: this.stats.adjustments,
            history: this.history.slice(-5) // Last 5 adjustments
        };
    }
    
    /**
     * Manually set sampling rate
     */
    setRate(rate) {
        rate = Math.max(this.minSampleRate, Math.min(this.maxSampleRate, rate));
        
        if (this.debug) {
            console.log(`[AdaptiveSampler] Rate manually set to ${(rate * 100).toFixed(1)}%`);
        }
        
        this.currentRate = rate;
    }
    
    /**
     * Reset sampler
     */
    reset() {
        this.currentRate = this.maxSampleRate;
        this._resetWindow();
        this.history = [];
        this.stats = {
            adjustments: 0,
            totalRequests: 0,
            totalSampled: 0,
            totalDropped: 0
        };
    }
}

module.exports = AdaptiveSampler;

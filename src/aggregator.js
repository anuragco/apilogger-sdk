/**
 * Aggregator - In-memory metric aggregation engine
 * Aggregates metrics by method:path over time windows
 */

const { createMetricKey, getStatusCategory, isErrorStatus } = require('./utils');
const { collectMetadata } = require('./meta');

class Aggregator {
    constructor(config = {}) {
        this.maxRoutes = config.maxRoutes || 1000; // Prevent memory explosion
        this.maxErrorSamples = config.maxErrorSamples || 10; // Limit error samples per route
        this.reset();
    }

    /**
     * Resets aggregation state for a new window
     */
    reset() {
        this.windowStart = Date.now();
        this.metrics = {}; // { "GET:/api/users": { count, errors, latency, status, errorSamples } }
        this.totalRequests = 0;
        this.droppedRoutes = 0; // Track if we hit the route limit
    }

    /**
     * Collects a single request metric
     * @param {Object} data - { method, path, statusCode, latency, error }
     */
    collect(data) {
        const { method, path, statusCode, latency, error } = data;
        
        if (!method || !path) {
            return; // Invalid data
        }

        this.totalRequests++;

        const key = createMetricKey(method, path);
        
        // Check if we've hit the route limit
        if (!this.metrics[key] && Object.keys(this.metrics).length >= this.maxRoutes) {
            this.droppedRoutes++;
            return; // Don't create new routes if limit reached
        }

        // Initialize metric entry if it doesn't exist
        if (!this.metrics[key]) {
            this.metrics[key] = {
                method: method.toUpperCase(),
                path,
                count: 0,
                errors: 0,
                status: {
                    '2xx': 0,
                    '3xx': 0,
                    '4xx': 0,
                    '5xx': 0
                },
                latency: {
                    sum: 0,
                    count: 0,
                    min: Infinity,
                    max: 0,
                    avg: 0
                },
                errorSamples: [] // Limited collection of error details
            };
        }

        const metric = this.metrics[key];

        // Update counters
        metric.count++;

        // Update status buckets
        const category = getStatusCategory(statusCode);
        if (metric.status[category] !== undefined) {
            metric.status[category]++;
        }

        // Track errors
        if (isErrorStatus(statusCode)) {
            metric.errors++;
            
            // Store limited error samples
            if (metric.errorSamples.length < this.maxErrorSamples) {
                metric.errorSamples.push({
                    statusCode,
                    timestamp: new Date().toISOString(),
                    error: error ? error.message || String(error) : undefined,
                    latency
                });
            }
        }

        // Update latency stats
        if (typeof latency === 'number' && latency >= 0) {
            metric.latency.sum += latency;
            metric.latency.count++;
            metric.latency.min = Math.min(metric.latency.min, latency);
            metric.latency.max = Math.max(metric.latency.max, latency);
            metric.latency.avg = Math.round(metric.latency.sum / metric.latency.count);
        }
    }

    /**
     * Flushes aggregated metrics and returns payload
     * @returns {Object} Complete payload with metadata and metrics
     */
    flush() {
        const windowEnd = Date.now();
        const windowDuration = windowEnd - this.windowStart;

        // Convert metrics object to array for easier consumption
        const metricsArray = Object.entries(this.metrics).map(([key, metric]) => {
            // Clean up Infinity values
            if (metric.latency.min === Infinity) {
                metric.latency.min = 0;
            }
            return metric;
        });

        const payload = {
            metadata: collectMetadata(),
            window: {
                start: new Date(this.windowStart).toISOString(),
                end: new Date(windowEnd).toISOString(),
                durationMs: windowDuration
            },
            summary: {
                totalRequests: this.totalRequests,
                uniqueRoutes: Object.keys(this.metrics).length,
                droppedRoutes: this.droppedRoutes
            },
            metrics: metricsArray
        };

        // Reset for next window
        this.reset();

        return payload;
    }

    /**
     * Gets current aggregation stats without flushing
     */
    getStats() {
        return {
            totalRequests: this.totalRequests,
            uniqueRoutes: Object.keys(this.metrics).length,
            droppedRoutes: this.droppedRoutes,
            windowStarted: new Date(this.windowStart).toISOString()
        };
    }
}

module.exports = Aggregator;

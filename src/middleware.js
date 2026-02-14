/**
 * Middleware - Express middleware factory
 * Captures request metrics with adaptive sampling and error tracking
 */

const { normalizeRoute } = require('./utils');
const { getHighResTime, calculateLatency } = require('./meta');

/**
 * Creates Express middleware function
 * @param {Object} aggregator - Aggregator instance
 * @param {Object} errorTracker - ErrorTracker instance
 * @param {Object} sampler - AdaptiveSampler instance
 * @param {Object} config - Configuration options
 * @returns {Function} Express middleware
 */
function createMiddleware(aggregator, errorTracker, sampler, config = {}) {
    const debug = config.debug || false;

    return function apiLoggerMiddleware(req, res, next) {
        // Check if we should sample this request
        const shouldSample = sampler ? sampler.shouldSample() : true;
        
        if (!shouldSample) {
            // Skip this request for monitoring
            return next();
        }
        
        // Capture high-resolution start time
        const startTime = getHighResTime();
        
        // Store original properties
        const method = req.method;
        
        // Track if response has finished
        let finished = false;

        // Function to collect metrics
        const collectMetrics = () => {
            if (finished) return; // Prevent duplicate collection
            finished = true;

            try {
                const latency = calculateLatency(startTime);
                const statusCode = res.statusCode;
                
                // Normalize route to template format
                const path = normalizeRoute(req.path || req.url, req.route);
                
                // Check for error
                const error = res.locals.error || null;
                const isError = statusCode >= 400;
                
                // Track error if present
                if (isError && errorTracker) {
                    errorTracker.track(
                        error || new Error(`HTTP ${statusCode}`),
                        {
                            method,
                            path,
                            statusCode,
                            latency,
                            url: req.originalUrl || req.url,
                            userAgent: req.headers['user-agent']
                        }
                    );
                }
                
                // Collect metric data
                const metricData = {
                    method,
                    path,
                    statusCode,
                    latency,
                    error: error || null
                };

                if (debug) {
                    console.log('[ApiLogger Middleware] Collected:', metricData);
                }

                aggregator.collect(metricData);
                
                // Update sampler with metrics for adaptive adjustment
                if (sampler) {
                    const mem = process.memoryUsage();
                    sampler.recordMetric({
                        latency,
                        error: isError,
                        memoryUsagePercent: (mem.heapUsed / mem.heapTotal) * 100
                    });
                }
            } catch (error) {
                // Silently fail - don't break the request
                if (debug) {
                    console.error('[ApiLogger Middleware] Error collecting metrics:', error);
                }
            }
        };

        // Listen for response finish event
        res.on('finish', collectMetrics);

        // Also listen for close event (for aborted requests)
        res.on('close', () => {
            if (!finished) {
                collectMetrics();
            }
        });

        // Continue to next middleware
        next();
    };
}

module.exports = createMiddleware;

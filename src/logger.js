/**
 * ApiLogger - Main orchestrator class
 * Enterprise-grade monitoring with adaptive sampling, system metrics, error tracking
 */

const Aggregator = require('./aggregator');
const Scheduler = require('./scheduler');
const Transport = require('./transport');
const SystemMetrics = require('./system-metrics');
const CustomMetrics = require('./custom-metrics');
const ErrorTracker = require('./error-tracker');
const AdaptiveSampler = require('./adaptive-sampler');
const createMiddleware = require('./middleware');

class ApiLogger {
    constructor(config = {}) {
        // Validate required configuration
        if (!config.apiKey) {
            throw new Error('API Key is required for ApiLogger');
        }

        // Store configuration
        this.config = {
            apiKey: config.apiKey,
            endpoint: config.endpoint || 'http://localhost:5000/api/ingest',
            interval: config.interval || 30000, // 30 seconds
            maxRoutes: config.maxRoutes || 1000,
            maxErrorSamples: config.maxErrorSamples || 10,
            timeout: config.timeout || 10000,
            retries: config.retries || 2,
            debug: config.debug || false,
            autoStart: config.autoStart !== false, // true by default
            gracefulShutdown: config.gracefulShutdown !== false, // true by default
            
            // Advanced features
            enableSystemMetrics: config.enableSystemMetrics !== false,
            enableAdaptiveSampling: config.enableAdaptiveSampling !== false,
            enableErrorTracking: config.enableErrorTracking !== false,
            enableCompression: config.enableCompression !== false,
            
            // Adaptive sampling config
            minSampleRate: config.minSampleRate || 0.01,
            maxSampleRate: config.maxSampleRate || 1.0,
            targetLatency: config.targetLatency || 100,
            
            // Circuit breaker config
            circuitBreakerThreshold: config.circuitBreakerThreshold || 5,
            circuitBreakerTimeout: config.circuitBreakerTimeout || 60000
        };

        // Initialize core components
        this.aggregator = new Aggregator({
            maxRoutes: this.config.maxRoutes,
            maxErrorSamples: this.config.maxErrorSamples
        });

        this.transport = new Transport({
            apiKey: this.config.apiKey,
            endpoint: this.config.endpoint,
            timeout: this.config.timeout,
            retries: this.config.retries,
            debug: this.config.debug,
            compression: this.config.enableCompression,
            circuitBreakerThreshold: this.config.circuitBreakerThreshold,
            circuitBreakerTimeout: this.config.circuitBreakerTimeout
        });

        this.scheduler = new Scheduler({
            interval: this.config.interval,
            debug: this.config.debug
        });

        // Initialize advanced components
        this.systemMetrics = this.config.enableSystemMetrics
            ? new SystemMetrics({ debug: this.config.debug })
            : null;

        this.customMetrics = new CustomMetrics({
            debug: this.config.debug
        });

        this.errorTracker = this.config.enableErrorTracking
            ? new ErrorTracker({ debug: this.config.debug })
            : null;

        this.adaptiveSampler = this.config.enableAdaptiveSampling
            ? new AdaptiveSampler({
                minSampleRate: this.config.minSampleRate,
                maxSampleRate: this.config.maxSampleRate,
                targetLatency: this.config.targetLatency,
                debug: this.config.debug
              })
            : null;

        // State tracking
        this.isStarted = false;
        this.middleware = null;

        // Setup graceful shutdown handlers
        if (this.config.gracefulShutdown) {
            this._setupShutdownHandlers();
        }

        if (this.config.debug) {
            console.log('[ApiLogger] Initialized with advanced features:', {
                endpoint: this.config.endpoint,
                interval: this.config.interval,
                systemMetrics: !!this.systemMetrics,
                adaptiveSampling: !!this.adaptiveSampler,
                errorTracking: !!this.errorTracker,
                compression: this.config.enableCompression
            });
        }
    }

    /**
     * Starts the logger (scheduler begins flushing)
     */
    start() {
        if (this.isStarted) {
            if (this.config.debug) {
                console.warn('[ApiLogger] Already started');
            }
            return this;
        }

        // Start the scheduler with flush callback
        this.scheduler.start(async () => {
            await this._handleFlush();
        });

        this.isStarted = true;

        if (this.config.debug) {
            console.log('[ApiLogger] Started');
        }

        return this;
    }

    /**
     * Stops the logger
     */
    stop() {
        if (!this.isStarted) {
            return this;
        }

        this.scheduler.stop();
        this.isStarted = false;

        if (this.config.debug) {
            console.log('[ApiLogger] Stopped');
        }

        return this;
    }

    /**
     * Returns the Express middleware function
     * @returns {Function} Express middleware
     */
    getMiddleware() {
        if (!this.middleware) {
            this.middleware = createMiddleware(
                this.aggregator,
                this.errorTracker,
                this.adaptiveSampler,
                { debug: this.config.debug }
            );
        }

        // Auto-start if enabled
        if (this.config.autoStart && !this.isStarted) {
            this.start();
        }

        return this.middleware;
    }

    /**
     * Manually triggers a flush
     * @returns {Promise<void>}
     */
    async flush() {
        return this._handleFlush();
    }

    /**
     * Internal flush handler - Enhanced with all metrics
     */
    async _handleFlush() {
        try {
            // Adjust adaptive sampler
            if (this.adaptiveSampler) {
                this.adaptiveSampler.adjust();
            }
            
            // Collect system metrics
            const systemMetrics = this.systemMetrics 
                ? this.systemMetrics.collect() 
                : null;
            
            // Get aggregated API payload
            const payload = this.aggregator.flush();

            // Get custom metrics
            const customMetrics = this.customMetrics.flush();
            
            // Get errors
            const errors = this.errorTracker 
                ? this.errorTracker.flush() 
                : [];

            // Check if we have any data to send
            const hasData = payload.summary.totalRequests > 0 ||
                          customMetrics.counters.length > 0 ||
                          customMetrics.gauges.length > 0 ||
                          customMetrics.histograms.length > 0 ||
                          errors.length > 0;
            
            if (!hasData) {
                if (this.config.debug) {
                    console.log('[ApiLogger] Skipping flush - no data in window');
                }
                return;
            }

            // Enhance payload with additional metrics
            const enhancedPayload = {
                ...payload,
                systemMetrics,
                customMetrics,
                errors: errors.length > 0 ? errors : undefined,
                sampling: this.adaptiveSampler 
                    ? {
                        currentRate: this.adaptiveSampler.getRate(),
                        stats: this.adaptiveSampler.getStats()
                      }
                    : undefined
            };

            if (this.config.debug) {
                console.log('[ApiLogger] Flushing enhanced metrics:', {
                    apiRequests: payload.summary.totalRequests,
                    uniqueRoutes: payload.summary.uniqueRoutes,
                    customMetrics: customMetrics.counters.length + 
                                  customMetrics.gauges.length + 
                                  customMetrics.histograms.length,
                    errors: errors.length,
                    samplingRate: this.adaptiveSampler?.getRate()
                });
            }

            // Send to ingest endpoint
            const response = await this.transport.send(enhancedPayload);

            if (this.config.debug) {
                console.log('[ApiLogger] Flush successful:', response.statusCode);
            }
        } catch (error) {
            // Log error but don't throw - we don't want to crash the app
            if (this.config.debug) {
                console.error('[ApiLogger] Flush failed:', error.message);
            }
            
            // You could implement a callback here for error handling
            if (this.config.onError && typeof this.config.onError === 'function') {
                this.config.onError(error);
            }
        }
    }

    /**
     * Gets comprehensive statistics
     */
    getStats() {
        const stats = {
            isStarted: this.isStarted,
            aggregator: this.aggregator.getStats(),
            scheduler: this.scheduler.getStats(),
            transport: this.transport.getStats(),
            customMetrics: this.customMetrics.getStats()
        };
        
        if (this.systemMetrics) {
            stats.systemMetrics = this.systemMetrics.getHealthStatus();
        }
        
        if (this.errorTracker) {
            stats.errorTracker = this.errorTracker.getStats();
        }
        
        if (this.adaptiveSampler) {
            stats.sampling = this.adaptiveSampler.getStats();
        }
        
        return stats;
    }

    // ============================================
    // Custom Metrics API
    // ============================================

    /**
     * Increment a custom counter
     */
    increment(name, value = 1, tags = {}) {
        return this.customMetrics.increment(name, value, tags);
    }

    /**
     * Decrement a custom counter
     */
    decrement(name, value = 1, tags = {}) {
        return this.customMetrics.decrement(name, value, tags);
    }

    /**
     * Set a gauge value
     */
    gauge(name, value, tags = {}) {
        return this.customMetrics.gauge(name, value, tags);
    }

    /**
     * Record a histogram value
     */
    histogram(name, value, tags = {}) {
        return this.customMetrics.histogram(name, value, tags);
    }

    /**
     * Start a timer
     */
    startTimer(name, tags = {}) {
        return this.customMetrics.startTimer(name, tags);
    }

    /**
     * Stop a timer
     */
    stopTimer(timerId) {
        return this.customMetrics.stopTimer(timerId);
    }

    /**
     * Time an async function
     */
    async time(name, fn, tags = {}) {
        return this.customMetrics.time(name, fn, tags);
    }

    /**
     * Track a custom error
     */
    trackError(error, context = {}) {
        if (this.errorTracker) {
            return this.errorTracker.track(error, context);
        }
    }

    /**
     * Get system health status
     */
    getHealth() {
        if (!this.systemMetrics) {
            return { status: 'unknown', message: 'System metrics not enabled' };
        }
        
        return this.systemMetrics.getHealthStatus();
    }

    /**
     * Check if system is healthy
     */
    isHealthy() {
        if (!this.systemMetrics) {
            return true;
        }
        
        return this.systemMetrics.isHealthy();
    }

    /**
     * Get current sampling rate
     */
    getSamplingRate() {
        if (!this.adaptiveSampler) {
            return 1.0;
        }
        
        return this.adaptiveSampler.getRate();
    }

    /**
     * Manually set sampling rate
     */
    setSamplingRate(rate) {
        if (this.adaptiveSampler) {
            return this.adaptiveSampler.setRate(rate);
        }
    }

    /**
     * Setup graceful shutdown handlers
     */
    _setupShutdownHandlers() {
        const gracefulShutdown = async (signal) => {
            if (this.config.debug) {
                console.log(`[ApiLogger] Received ${signal}, flushing metrics...`);
            }

            try {
                // Stop scheduler to prevent new flushes
                this.stop();

                // Flush remaining metrics
                await this._handleFlush();

                if (this.config.debug) {
                    console.log('[ApiLogger] Graceful shutdown complete');
                }
            } catch (error) {
                if (this.config.debug) {
                    console.error('[ApiLogger] Error during graceful shutdown:', error);
                }
            }

            // Note: We don't call process.exit() here - let the app handle that
        };

        // Register handlers
        process.once('SIGTERM', () => gracefulShutdown('SIGTERM'));
        process.once('SIGINT', () => gracefulShutdown('SIGINT'));
    }
}

module.exports = ApiLogger;

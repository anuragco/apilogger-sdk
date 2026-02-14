/**
 * ApiLogger SDK - Entry Point
 * Production-ready telemetry SDK for Express applications
 * 
 * Usage:
 * const apiLogger = require('apilogger-sdk');
 * 
 * const logger = apiLogger({
 *   apiKey: 'your-api-key',
 *   endpoint: 'http://your-api.com/api/ingest',
 *   interval: 30000  // 30 seconds
 * });
 * 
 * app.use(logger.getMiddleware());
 */

const ApiLogger = require('./src/logger');

/**
 * Factory function to create and configure ApiLogger instance
 * @param {Object} config - Configuration options
 * @param {string} config.apiKey - Required API key for authentication
 * @param {string} [config.endpoint] - Ingest endpoint URL
 * @param {number} [config.interval=30000] - Flush interval in milliseconds
 * @param {number} [config.maxRoutes=1000] - Maximum unique routes to track
 * @param {number} [config.maxErrorSamples=10] - Max error samples per route
 * @param {number} [config.timeout=10000] - HTTP request timeout
 * @param {number} [config.retries=0] - Number of retry attempts
 * @param {boolean} [config.debug=false] - Enable debug logging
 * @param {boolean} [config.autoStart=true] - Auto-start scheduler on first use
 * @param {boolean} [config.gracefulShutdown=true] - Flush on SIGTERM/SIGINT
 * @param {Function} [config.onError] - Error callback
 * @returns {ApiLogger} Configured logger instance
 */
function createApiLogger(config) {
    if (!config || typeof config !== 'object') {
        throw new Error('Configuration object is required');
    }

    return new ApiLogger(config);
}

// Export factory function as default
module.exports = createApiLogger;

// Also export the class for advanced usage
module.exports.ApiLogger = ApiLogger;

// Export version
module.exports.version = require('./package.json').version;

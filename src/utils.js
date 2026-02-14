/**
 * Utility functions for the SDK
 */

const os = require('node:os');

/**
 * Normalizes Express routes to template format
 * /user/123 -> /user/:id
 * /api/posts/456/comments -> /api/posts/:id/comments
 */
function normalizeRoute(path, route) {
    // If route has a path property (from Express), use it
    if (route && route.path) {
        return route.path;
    }

    // Fallback: Replace numeric IDs and UUIDs with placeholders
    return path
        .replace(/\/\d+/g, '/:id')  // Replace /123 with /:id
        .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '/:uuid')  // UUID
        .replace(/\/[0-9a-f]{24}/gi, '/:objectId');  // MongoDB ObjectId
}

/**
 * Extracts status code category
 */
function getStatusCategory(statusCode) {
    if (statusCode >= 200 && statusCode < 300) return '2xx';
    if (statusCode >= 300 && statusCode < 400) return '3xx';
    if (statusCode >= 400 && statusCode < 500) return '4xx';
    if (statusCode >= 500) return '5xx';
    return '1xx';
}

/**
 * Checks if a status code is an error
 */
function isErrorStatus(statusCode) {
    return statusCode >= 400;
}

/**
 * Creates a unique key for metric grouping
 */
function createMetricKey(method, path) {
    return `${method.toUpperCase()}:${path}`;
}

/**
 * Safely limits object size to prevent memory leaks
 */
function safeAdd(obj, key, value, maxKeys = 1000) {
    if (Object.keys(obj).length >= maxKeys && !(key in obj)) {
        // Don't add new keys if limit reached
        return false;
    }
    obj[key] = value;
    return true;
}

/**
 * Get memory usage stats
 */
function getMemoryUsage() {
    const usage = process.memoryUsage();
    return {
        heapUsed: Math.round(usage.heapUsed / 1024 / 1024), // MB
        heapTotal: Math.round(usage.heapTotal / 1024 / 1024),
        external: Math.round(usage.external / 1024 / 1024),
        rss: Math.round(usage.rss / 1024 / 1024)
    };
}

module.exports = {
    normalizeRoute,
    getStatusCategory,
    isErrorStatus,
    createMetricKey,
    safeAdd,
    getMemoryUsage
};

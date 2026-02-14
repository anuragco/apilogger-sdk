/**
 * System metadata collector
 */

const os = require('node:os');
const { version: sdkVersion } = require('../package.json');

/**
 * Collects system and runtime metadata
 */
function collectMetadata() {
    return {
        sdk: {
            name: 'apilogger-sdk',
            version: sdkVersion
        },
        runtime: {
            name: 'node',
            version: process.version,
            platform: process.platform,
            arch: process.arch
        },
        host: {
            hostname: os.hostname(),
            pid: process.pid,
            uptime: Math.floor(process.uptime())
        },
        timestamp: new Date().toISOString()
    };
}

/**
 * Gets current timestamp in ISO format
 */
function getTimestamp() {
    return new Date().toISOString();
}

/**
 * Gets high-resolution time for latency calculation
 */
function getHighResTime() {
    const [seconds, nanoseconds] = process.hrtime();
    return seconds * 1000 + nanoseconds / 1000000; // Convert to milliseconds
}

/**
 * Calculates latency from start time
 */
function calculateLatency(startTime) {
    const [seconds, nanoseconds] = process.hrtime();
    const currentTime = seconds * 1000 + nanoseconds / 1000000;
    return Math.round(currentTime - startTime); // Round to nearest ms
}

module.exports = {
    collectMetadata,
    getTimestamp,
    getHighResTime,
    calculateLatency
};

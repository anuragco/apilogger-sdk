/**
 * Transport - HTTP client for sending metrics to ingest endpoint
 * Handles retries, timeouts, circuit breaker, and compression
 */

const https = require('node:https');
const http = require('node:http');
const zlib = require('node:zlib');
const CircuitBreaker = require('./circuit-breaker');

class Transport {
    constructor(config = {}) {
        this.apiKey = config.apiKey;
        this.endpoint = config.endpoint || 'http://localhost:5000/api/ingest';
        this.timeout = config.timeout || 10000; // 10 seconds
        this.retries = config.retries || 0; // Number of retries on failure
        this.debug = config.debug || false;
        this.compression = config.compression !== false; // Enable compression by default
        this.compressionThreshold = config.compressionThreshold || 1024; // Compress if >1KB
        
        // Circuit breaker for protection
        this.circuitBreaker = new CircuitBreaker({
            failureThreshold: config.circuitBreakerThreshold || 5,
            timeout: config.circuitBreakerTimeout || 60000,
            debug: this.debug
        });
        
        // Statistics
        this.stats = {
            totalRequests: 0,
            successfulRequests: 0,
            failedRequests: 0,
            totalBytesRaw: 0,
            totalBytesCompressed: 0,
            avgCompressionRatio: 0
        };
    }

    /**
     * Sends payload to ingest endpoint with circuit breaker protection
     * @param {Object} payload - Aggregated metrics payload
     * @returns {Promise<Object>} Response from server
     */
    async send(payload) {
        if (!this.apiKey) {
            throw new Error('API Key is required for transport');
        }

        this.stats.totalRequests++;

        try {
            // Use circuit breaker
            const result = await this.circuitBreaker.execute(async () => {
                return await this._sendWithRetry(payload);
            });
            
            this.stats.successfulRequests++;
            return result;
        } catch (error) {
            this.stats.failedRequests++;
            throw error;
        }
    }

    /**
     * Send with retry logic
     */
    async _sendWithRetry(payload) {
        let lastError;
        let attempts = 0;
        const maxAttempts = this.retries + 1;

        while (attempts < maxAttempts) {
            attempts++;
            
            try {
                const result = await this._sendRequest(payload);
                
                if (this.debug) {
                    console.log(`[ApiLogger Transport] Successfully sent metrics (attempt ${attempts}/${maxAttempts})`);
                }
                
                return result;
            } catch (error) {
                lastError = error;
                
                if (this.debug) {
                    console.error(`[ApiLogger Transport] Failed to send metrics (attempt ${attempts}/${maxAttempts}):`, error.message);
                }
                
                // Don't retry on client errors (4xx)
                if (error.statusCode && error.statusCode >= 400 && error.statusCode < 500) {
                    break;
                }
                
                // Wait before retry (exponential backoff)
                if (attempts < maxAttempts) {
                    await this._wait(Math.min(1000 * Math.pow(2, attempts - 1), 5000));
                }
            }
        }

        // All attempts failed
        if (this.debug) {
            console.error('[ApiLogger Transport] All retry attempts failed:', lastError.message);
        }
        
        throw lastError;
    }

    /**
     * Internal method to send HTTP request with optional compression
     */
    async _sendRequest(payload) {
        const url = new URL(this.endpoint);
        const isHttps = url.protocol === 'https:';
        const client = isHttps ? https : http;

        // Wrap payload in the format expected by the backend
        const requestBody = {
            apiKey: this.apiKey,
            logs: payload // Send the entire aggregated payload as logs
        };

        const postData = JSON.stringify(requestBody);
        const rawSize = Buffer.byteLength(postData);
        this.stats.totalBytesRaw += rawSize;
        
        // Determine if we should compress
        const shouldCompress = this.compression && rawSize > this.compressionThreshold;
        
        let finalData;
        let headers = {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${this.apiKey}`,
            'User-Agent': 'apilogger-sdk/1.0.0'
        };
        
        if (shouldCompress) {
            // Compress with gzip
            finalData = await new Promise((resolve, reject) => {
                zlib.gzip(postData, (err, compressed) => {
                    if (err) reject(err);
                    else resolve(compressed);
                });
            });
            
            headers['Content-Encoding'] = 'gzip';
            headers['Content-Length'] = finalData.length;
            
            this.stats.totalBytesCompressed += finalData.length;
            this.stats.avgCompressionRatio = 
                (this.stats.totalBytesRaw / this.stats.totalBytesCompressed).toFixed(2);
            
            if (this.debug) {
                const ratio = ((1 - finalData.length / rawSize) * 100).toFixed(1);
                console.log(`[Transport] Compressed ${rawSize}B → ${finalData.length}B (${ratio}% reduction)`);
            }
        } else {
            finalData = postData;
            headers['Content-Length'] = Buffer.byteLength(finalData);
        }

        return new Promise((resolve, reject) => {
            const options = {
                hostname: url.hostname,
                port: url.port || (isHttps ? 443 : 80),
                path: url.pathname + url.search,
                method: 'POST',
                headers,
                timeout: this.timeout
            };

            const req = client.request(options, (res) => {
                let data = '';

                res.on('data', (chunk) => {
                    data += chunk;
                });

                res.on('end', () => {
                    if (res.statusCode >= 200 && res.statusCode < 300) {
                        try {
                            const response = data ? JSON.parse(data) : {};
                            resolve({ statusCode: res.statusCode, data: response });
                        } catch (err) {
                            resolve({ statusCode: res.statusCode, data });
                        }
                    } else {
                        const error = new Error(`HTTP ${res.statusCode}: ${data || res.statusMessage}`);
                        error.statusCode = res.statusCode;
                        reject(error);
                    }
                });
            });

            req.on('error', (err) => {
                reject(err);
            });

            req.on('timeout', () => {
                req.destroy();
                reject(new Error(`Request timeout after ${this.timeout}ms`));
            });

            req.write(finalData);
            req.end();
        });
    }

    /**
     * Get statistics
     */
    getStats() {
        return {
            ...this.stats,
            circuitBreaker: this.circuitBreaker.getState()
        };
    }

    /**
     * Helper to wait/sleep
     */
    _wait(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    /**
     * Update API key
     */
    setApiKey(apiKey) {
        this.apiKey = apiKey;
    }

    /**
     * Update endpoint
     */
    setEndpoint(endpoint) {
        this.endpoint = endpoint;
    }
}

module.exports = Transport;

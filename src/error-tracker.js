/**
 * ErrorTracker - Advanced error tracking with stack traces and grouping
 * Similar to Sentry but integrated into the SDK
 */

const crypto = require('node:crypto');

class ErrorTracker {
    constructor(config = {}) {
        this.maxErrors = config.maxErrors || 100; // Max unique errors to track
        this.maxStackFrames = config.maxStackFrames || 10;
        this.captureStackTrace = config.captureStackTrace !== false;
        this.groupByFingerprint = config.groupByFingerprint !== false;
        this.debug = config.debug || false;
        
        // Error storage
        this.errors = new Map(); // fingerprint -> error details
        this.errorCount = 0;
        
        // Statistics
        this.stats = {
            totalErrors: 0,
            uniqueErrors: 0,
            droppedErrors: 0
        };
    }
    
    /**
     * Track an error
     */
    track(error, context = {}) {
        this.stats.totalErrors++;
        
        // Extract error information
        const errorInfo = this._extractErrorInfo(error, context);
        
        // Generate fingerprint for grouping
        const fingerprint = this._generateFingerprint(errorInfo);
        
        if (this.errors.has(fingerprint)) {
            // Update existing error
            const existing = this.errors.get(fingerprint);
            existing.count++;
            existing.lastSeen = new Date().toISOString();
            existing.contexts.push(this._sanitizeContext(context));
            
            // Limit context history
            if (existing.contexts.length > 10) {
                existing.contexts = existing.contexts.slice(-10);
            }
        } else {
            // Check if we've hit the limit
            if (this.errors.size >= this.maxErrors) {
                this.stats.droppedErrors++;
                
                if (this.debug) {
                    console.warn('[ErrorTracker] Max errors reached, dropping oldest');
                }
                
                // Remove oldest error
                const oldestKey = this.errors.keys().next().value;
                this.errors.delete(oldestKey);
            }
            
            // Add new error
            this.errors.set(fingerprint, {
                fingerprint,
                type: errorInfo.type,
                message: errorInfo.message,
                stack: errorInfo.stack,
                firstSeen: new Date().toISOString(),
                lastSeen: new Date().toISOString(),
                count: 1,
                contexts: [this._sanitizeContext(context)]
            });
            
            this.stats.uniqueErrors++;
        }
        
        this.errorCount++;
    }
    
    /**
     * Extract error information
     */
    _extractErrorInfo(error, context) {
        let type, message, stack;
        
        if (error instanceof Error) {
            type = error.name || 'Error';
            message = error.message || 'Unknown error';
            stack = this.captureStackTrace ? this._parseStack(error.stack) : null;
        } else if (typeof error === 'string') {
            type = 'Error';
            message = error;
            stack = this.captureStackTrace ? this._captureStack() : null;
        } else if (typeof error === 'object') {
            type = error.type || error.name || 'Error';
            message = error.message || error.error || JSON.stringify(error);
            stack = this.captureStackTrace && error.stack 
                ? this._parseStack(error.stack) 
                : this._captureStack();
        } else {
            type = 'Error';
            message = String(error);
            stack = this.captureStackTrace ? this._captureStack() : null;
        }
        
        return { type, message, stack };
    }
    
    /**
     * Parse stack trace
     */
    _parseStack(stackString) {
        if (!stackString) return null;
        
        const lines = stackString.split('\n')
            .slice(1) // Remove first line (error message)
            .filter(line => line.trim().startsWith('at '))
            .slice(0, this.maxStackFrames)
            .map(line => {
                const match = line.match(/at\s+(.+?)\s+\((.+?):(\d+):(\d+)\)|at\s+(.+?):(\d+):(\d+)/);
                
                if (match) {
                    if (match[1]) {
                        return {
                            function: match[1],
                            file: match[2],
                            line: parseInt(match[3]),
                            column: parseInt(match[4])
                        };
                    } else {
                        return {
                            function: '<anonymous>',
                            file: match[5],
                            line: parseInt(match[6]),
                            column: parseInt(match[7])
                        };
                    }
                }
                
                return { raw: line.trim() };
            });
        
        return lines.length > 0 ? lines : null;
    }
    
    /**
     * Capture current stack trace
     */
    _captureStack() {
        const obj = {};
        Error.captureStackTrace(obj, this._captureStack);
        return this._parseStack(obj.stack);
    }
    
    /**
     * Generate error fingerprint for grouping
     */
    _generateFingerprint(errorInfo) {
        if (!this.groupByFingerprint) {
            // Each error is unique
            return crypto.randomBytes(8).toString('hex');
        }
        
        // Create fingerprint from type, message, and top stack frames
        const parts = [
            errorInfo.type,
            errorInfo.message
        ];
        
        if (errorInfo.stack && errorInfo.stack.length > 0) {
            // Use top 3 stack frames for fingerprint
            const topFrames = errorInfo.stack.slice(0, 3)
                .map(frame => `${frame.file}:${frame.line}`)
                .join('|');
            parts.push(topFrames);
        }
        
        const fingerprintString = parts.join('::');
        return crypto.createHash('md5').update(fingerprintString).digest('hex');
    }
    
    /**
     * Sanitize context to prevent large objects
     */
    _sanitizeContext(context) {
        const sanitized = {
            timestamp: new Date().toISOString()
        };
        
        // Copy simple properties
        for (const [key, value] of Object.entries(context)) {
            if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
                sanitized[key] = value;
            } else if (typeof value === 'object' && value !== null) {
                // Stringify complex objects but limit size
                const str = JSON.stringify(value);
                sanitized[key] = str.length > 200 ? str.substring(0, 200) + '...' : str;
            }
        }
        
        return sanitized;
    }
    
    /**
     * Get all tracked errors
     */
    getErrors() {
        return Array.from(this.errors.values())
            .sort((a, b) => b.count - a.count); // Sort by count
    }
    
    /**
     * Get top errors
     */
    getTopErrors(limit = 10) {
        return this.getErrors().slice(0, limit);
    }
    
    /**
     * Get error by fingerprint
     */
    getError(fingerprint) {
        return this.errors.get(fingerprint);
    }
    
    /**
     * Clear all errors
     */
    clear() {
        this.errors.clear();
        this.errorCount = 0;
    }
    
    /**
     * Get statistics
     */
    getStats() {
        return {
            ...this.stats,
            currentErrors: this.errors.size,
            errorCount: this.errorCount
        };
    }
    
    /**
     * Flush errors (returns and clears)
     */
    flush() {
        const errors = this.getErrors();
        this.clear();
        return errors;
    }
}

module.exports = ErrorTracker;

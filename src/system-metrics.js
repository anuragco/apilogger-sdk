/**
 * SystemMetrics - Collects system-level performance metrics
 * CPU, Memory, Event Loop Lag, Garbage Collection, Network, Disk
 */

const os = require('node:os');
const v8 = require('node:v8');

class SystemMetrics {
    constructor(config = {}) {
        this.collectInterval = config.collectInterval || 60000; // 60 seconds
        this.enableGCMetrics = config.enableGCMetrics !== false;
        this.debug = config.debug || false;
        
        // Initialize metrics storage
        this.reset();
        
        // Event loop lag tracking
        this.eventLoopLag = 0;
        this.lastCheckTime = Date.now();
        
        // CPU usage tracking
        this.previousCpuUsage = process.cpuUsage();
        this.previousTime = Date.now();
        
        // GC metrics tracking
        this.gcMetrics = {
            count: 0,
            duration: 0,
            types: {}
        };
        
        if (this.enableGCMetrics) {
            this._setupGCTracking();
        }
        
        // Start event loop monitoring
        this._startEventLoopMonitoring();
    }
    
    reset() {
        this.metrics = {
            system: {},
            process: {},
            runtime: {},
            gc: {}
        };
        this.collectionCount = 0;
    }
    
    /**
     * Collects all system metrics
     */
    collect() {
        this.collectionCount++;
        
        const metrics = {
            timestamp: new Date().toISOString(),
            
            // System-level metrics
            system: this._collectSystemMetrics(),
            
            // Process-level metrics
            process: this._collectProcessMetrics(),
            
            // V8 Runtime metrics
            runtime: this._collectRuntimeMetrics(),
            
            // GC metrics
            gc: this._collectGCMetrics(),
            
            // Event Loop metrics
            eventLoop: this._collectEventLoopMetrics()
        };
        
        this.metrics = metrics;
        
        if (this.debug) {
            console.log('[SystemMetrics] Collected:', {
                cpu: `${metrics.system.cpu.usage}%`,
                memory: `${metrics.process.memory.heapUsedMB}MB`,
                eventLoopLag: `${metrics.eventLoop.lagMs}ms`
            });
        }
        
        return metrics;
    }
    
    /**
     * System-level metrics (OS)
     */
    _collectSystemMetrics() {
        const cpus = os.cpus();
        const totalCpu = cpus.length;
        
        // Calculate average CPU usage
        let idleTotal = 0;
        let totalSum = 0;
        
        cpus.forEach(cpu => {
            const total = Object.values(cpu.times).reduce((acc, val) => acc + val, 0);
            totalSum += total;
            idleTotal += cpu.times.idle;
        });
        
        const idle = idleTotal / totalCpu;
        const total = totalSum / totalCpu;
        const usage = total > 0 ? ((total - idle) / total) * 100 : 0;
        
        return {
            cpu: {
                cores: totalCpu,
                model: cpus[0]?.model || 'unknown',
                usage: Math.round(usage * 100) / 100,
                loadAvg: os.loadavg().map(v => Math.round(v * 100) / 100)
            },
            memory: {
                totalMB: Math.round(os.totalmem() / 1024 / 1024),
                freeMB: Math.round(os.freemem() / 1024 / 1024),
                usedMB: Math.round((os.totalmem() - os.freemem()) / 1024 / 1024),
                usagePercent: Math.round(((os.totalmem() - os.freemem()) / os.totalmem()) * 100 * 100) / 100
            },
            uptime: Math.floor(os.uptime()),
            platform: os.platform(),
            hostname: os.hostname()
        };
    }
    
    /**
     * Process-level metrics
     */
    _collectProcessMetrics() {
        const mem = process.memoryUsage();
        const currentCpuUsage = process.cpuUsage(this.previousCpuUsage);
        const currentTime = Date.now();
        const timeDiff = currentTime - this.previousTime;
        
        // Calculate CPU percentage
        const userCpuPercent = (currentCpuUsage.user / 1000 / timeDiff) * 100;
        const systemCpuPercent = (currentCpuUsage.system / 1000 / timeDiff) * 100;
        
        this.previousCpuUsage = process.cpuUsage();
        this.previousTime = currentTime;
        
        return {
            pid: process.pid,
            uptime: Math.floor(process.uptime()),
            memory: {
                heapUsedMB: Math.round(mem.heapUsed / 1024 / 1024),
                heapTotalMB: Math.round(mem.heapTotal / 1024 / 1024),
                externalMB: Math.round(mem.external / 1024 / 1024),
                rssMB: Math.round(mem.rss / 1024 / 1024),
                heapUsagePercent: Math.round((mem.heapUsed / mem.heapTotal) * 100 * 100) / 100
            },
            cpu: {
                userPercent: Math.round(userCpuPercent * 100) / 100,
                systemPercent: Math.round(systemCpuPercent * 100) / 100,
                totalPercent: Math.round((userCpuPercent + systemCpuPercent) * 100) / 100
            },
            handles: {
                active: process._getActiveHandles ? process._getActiveHandles().length : 0,
                requests: process._getActiveRequests ? process._getActiveRequests().length : 0
            }
        };
    }
    
    /**
     * V8 Runtime metrics
     */
    _collectRuntimeMetrics() {
        const heapStats = v8.getHeapStatistics();
        const heapSpaces = v8.getHeapSpaceStatistics();
        
        return {
            heap: {
                totalMB: Math.round(heapStats.total_heap_size / 1024 / 1024),
                usedMB: Math.round(heapStats.used_heap_size / 1024 / 1024),
                limitMB: Math.round(heapStats.heap_size_limit / 1024 / 1024),
                mallocedMB: Math.round(heapStats.malloced_memory / 1024 / 1024),
                nativeContexts: heapStats.number_of_native_contexts,
                detachedContexts: heapStats.number_of_detached_contexts
            },
            spaces: heapSpaces.map(space => ({
                name: space.space_name,
                sizeMB: Math.round(space.space_size / 1024 / 1024),
                usedMB: Math.round(space.space_used_size / 1024 / 1024),
                availableMB: Math.round(space.space_available_size / 1024 / 1024)
            })),
            version: process.versions.v8
        };
    }
    
    /**
     * GC metrics
     */
    _collectGCMetrics() {
        return {
            count: this.gcMetrics.count,
            totalDurationMs: Math.round(this.gcMetrics.duration * 100) / 100,
            avgDurationMs: this.gcMetrics.count > 0 
                ? Math.round((this.gcMetrics.duration / this.gcMetrics.count) * 100) / 100 
                : 0,
            types: this.gcMetrics.types
        };
    }
    
    /**
     * Event Loop metrics
     */
    _collectEventLoopMetrics() {
        return {
            lagMs: Math.round(this.eventLoopLag * 100) / 100,
            status: this.eventLoopLag < 50 ? 'healthy' : this.eventLoopLag < 200 ? 'warning' : 'critical'
        };
    }
    
    /**
     * Setup GC tracking
     */
    _setupGCTracking() {
        try {
            const performanceObserver = require('node:perf_hooks').PerformanceObserver;
            
            const obs = new performanceObserver((list) => {
                const entries = list.getEntries();
                entries.forEach((entry) => {
                    if (entry.entryType === 'gc') {
                        this.gcMetrics.count++;
                        this.gcMetrics.duration += entry.duration;
                        
                        const gcType = this._getGCType(entry.kind);
                        this.gcMetrics.types[gcType] = (this.gcMetrics.types[gcType] || 0) + 1;
                    }
                });
            });
            
            obs.observe({ entryTypes: ['gc'] });
        } catch (err) {
            if (this.debug) {
                console.warn('[SystemMetrics] GC tracking not available:', err.message);
            }
        }
    }
    
    /**
     * Get GC type name
     */
    _getGCType(kind) {
        const types = {
            1: 'Scavenge',
            2: 'MarkSweepCompact',
            4: 'IncrementalMarking',
            8: 'ProcessWeakCallbacks',
            15: 'All'
        };
        return types[kind] || `Unknown(${kind})`;
    }
    
    /**
     * Start event loop lag monitoring
     */
    _startEventLoopMonitoring() {
        const checkDelay = 1000; // Check every second
        
        const measureLag = () => {
            const start = Date.now();
            
            setImmediate(() => {
                const lag = Date.now() - start - checkDelay;
                this.eventLoopLag = Math.max(0, lag);
                
                setTimeout(measureLag, checkDelay).unref();
            });
        };
        
        setTimeout(measureLag, checkDelay).unref();
    }
    
    /**
     * Get current metrics snapshot
     */
    getSnapshot() {
        return this.collect();
    }
    
    /**
     * Check if system is healthy
     */
    isHealthy() {
        const metrics = this.metrics;
        
        if (!metrics.process) return true; // Not yet collected
        
        const checks = {
            memory: metrics.process.memory.heapUsagePercent < 90,
            eventLoop: this.eventLoopLag < 200,
            cpu: metrics.process.cpu.totalPercent < 95
        };
        
        return Object.values(checks).every(check => check === true);
    }
    
    /**
     * Get health status
     */
    getHealthStatus() {
        const metrics = this.metrics;
        
        if (!metrics.process) {
            return { status: 'unknown', checks: {} };
        }
        
        const checks = {
            memory: {
                healthy: metrics.process.memory.heapUsagePercent < 90,
                value: metrics.process.memory.heapUsagePercent,
                threshold: 90
            },
            eventLoop: {
                healthy: this.eventLoopLag < 200,
                value: this.eventLoopLag,
                threshold: 200
            },
            cpu: {
                healthy: metrics.process.cpu.totalPercent < 95,
                value: metrics.process.cpu.totalPercent,
                threshold: 95
            }
        };
        
        const allHealthy = Object.values(checks).every(check => check.healthy);
        
        return {
            status: allHealthy ? 'healthy' : 'unhealthy',
            checks,
            timestamp: new Date().toISOString()
        };
    }
}

module.exports = SystemMetrics;

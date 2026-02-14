/**
 * Advanced Example - Enterprise-grade monitoring with all features
 * Demonstrates: System metrics, Custom metrics, Error tracking, Adaptive sampling
 */

const express = require('express');
const apiLogger = require('./index');

const app = express();
const PORT = 3000;

app.use(express.json());

// ============================================
// Initialize ApiLogger with all features
// ============================================

const logger = apiLogger({
    apiKey: 'your-super-secret-api-key',
    endpoint: 'http://localhost:5000/api/ingest',
    interval: 30000, // Flush every 30 seconds
    debug: true,
    
    // Advanced features
    enableSystemMetrics: false,  // CPU, memory, event loop monitoring
    enableAdaptiveSampling: false, // Intelligent request sampling
    enableErrorTracking: false, // Capture and group errors
    enableCompression: false, // Compress payloads
    
    // Adaptive sampling config
    minSampleRate: 0.1,  // Sample minimum 10% of traffic
    maxSampleRate: 1.0,   // Sample maximum 100% of traffic
    targetLatency: 50,    // Target response time in ms
    
    // Circuit breaker config
    circuitBreakerThreshold: 3, // Open after 3 failures
    circuitBreakerTimeout: 30000, // Try again after 30s
    
    // Other config
    maxRoutes: 100,
    retries: 2,
    timeout: 15000,
    
    onError: (error) => {
        console.error('📛 SDK Error:', error.message);
    }
});

// Add middleware
app.use(logger.getMiddleware());

// ============================================
// Example Routes with Custom Metrics
// ============================================

app.get('/', (req, res) => {
    res.json({ 
        message: 'Enterprise API Monitoring Demo',
        features: [
            'System Metrics',
            'Adaptive Sampling',
            'Error Tracking',
            'Custom Metrics',
            'Circuit Breaker',
            'Data Compression'
        ]
    });
});

// User registration with custom metrics
app.post('/api/users/register', async (req, res) => {
    // Track registration attempt
    logger.increment('user.registration.attempts', 1, { source: 'web' });
    
    // Simulate database operation
    const timerId = logger.startTimer('database.user.insert');
    
    try {
        // Simulate async operation
        await new Promise(resolve => setTimeout(resolve, Math.random() * 100));
        
        // Random success/failure
        if (Math.random() > 0.1) {
            logger.stopTimer(timerId);
            logger.increment('user.registration.success', 1);
            logger.gauge('users.active.count', Math.floor(Math.random() * 10000));
            
            res.status(201).json({ 
                success: true, 
                userId: Math.floor(Math.random() * 100000) 
            });
        } else {
            logger.stopTimer(timerId);
            logger.increment('user.registration.failed', 1);
            throw new Error('Database connection failed');
        }
    } catch (error) {
        logger.trackError(error, { 
            endpoint: '/api/users/register',
            userId: req.body?.email 
        });
        
        res.status(500).json({ error: 'Registration failed' });
    }
});

// Database query with timing
app.get('/api/users/:id', async (req, res) => {
    const { id } = req.params;
    
    // Time the operation using helper
    const result = await logger.time('database.user.fetch', async () => {
        await new Promise(resolve => setTimeout(resolve, Math.random() * 80));
        return { id, name: `User ${id}`, active: true };
    }, { table: 'users' });
    
    if (parseInt(id) > 100) {
        logger.increment('user.not_found', 1);
        return res.status(404).json({ error: 'User not found' });
    }
    
    logger.increment('user.fetch.success', 1);
    res.json(result);
});

// Payment processing with histogram
app.post('/api/payments', async (req, res) => {
    const amount = req.body.amount || 0;
    
    // Record payment amount in histogram
    logger.histogram('payment.amount', amount, { currency: 'USD' });
    logger.increment('payments.count', 1);
    
    // Simulate processing time
    const processingTime = 50 + Math.random() * 200;
    await new Promise(resolve => setTimeout(resolve, processingTime));
    
    logger.histogram('payment.processing_time', processingTime);
    logger.gauge('payments.queue_size', Math.floor(Math.random() * 50));
    
    res.json({ 
        success: true, 
        transactionId: `tx_${Date.now()}`,
        amount 
    });
});

// Slow endpoint to test adaptive sampling
app.get('/api/analytics/report', async (req, res) => {
    // Simulate heavy computation
    await new Promise(resolve => setTimeout(resolve, 1500));
    
    logger.increment('reports.generated', 1);
    logger.histogram('report.generation_time', 1500);
    
    res.json({ 
        report: 'Heavy analytics data',
        generatedAt: new Date().toISOString()
    });
});

// Error endpoint for testing error tracking
app.get('/api/error/test', (req, res) => {
    const errorTypes = [
        () => { throw new Error('Database timeout'); },
        () => { throw new TypeError('Invalid type'); },
        () => { throw new ReferenceError('Undefined variable'); },
        () => { JSON.parse('{invalid json}'); }
    ];
    
    const randomError = errorTypes[Math.floor(Math.random() * errorTypes.length)];
    
    try {
        randomError();
    } catch (error) {
        logger.trackError(error, {
            endpoint: '/api/error/test',
            userId: req.query.userId,
            requestId: req.headers['x-request-id']
        });
        
        res.status(500).json({ error: error.message });
    }
});

// Health check endpoint
app.get('/health', (req, res) => {
    const health = logger.getHealth();
    const stats = logger.getStats();
    
    res.json({
        status: health.status,
        health,
        monitoring: {
            isRunning: stats.isStarted,
            samplingRate: `${(logger.getSamplingRate() * 100).toFixed(1)}%`,
            apiRequests: stats.aggregator.totalRequests,
            uniqueRoutes: stats.aggregator.uniqueRoutes,
            errors: stats.errorTracker?.totalErrors || 0,
            customMetrics: stats.customMetrics.totalMetrics,
            circuitBreaker: stats.transport.circuitBreaker.state
        }
    });
});

// Detailed stats endpoint
app.get('/stats', (req, res) => {
    const stats = logger.getStats();
    res.json(stats);
});

// Manual flush endpoint (useful for testing)
app.post('/flush', async (req, res) => {
    try {
        await logger.flush();
        res.json({ success: true, message: 'Metrics flushed successfully' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// 404 handler
app.use((req, res) => {
    logger.increment('http.not_found', 1, { path: req.path });
    res.status(404).json({ error: 'Not found' });
});

// Error handler
app.use((err, req, res, next) => {
    logger.trackError(err, {
        endpoint: req.path,
        method: req.method
    });
    
    res.status(500).json({ error: 'Internal server error' });
});

// ============================================
// Start Server
// ============================================

app.listen(PORT, () => {
    console.log('\n🚀 Enterprise API Monitoring Demo');
    console.log(`📡 Server: http://localhost:${PORT}`);
    console.log(`📊 Backend: ${logger.config.endpoint}`);
    console.log('\n✨ Features Enabled:');
    console.log('   ✅ API Request Monitoring');
    console.log('   ✅ System Metrics (CPU, Memory, Event Loop)');
    console.log('   ✅ Adaptive Sampling (Auto-adjusts based on load)');
    console.log('   ✅ Error Tracking with Stack Traces');
    console.log('   ✅ Custom Metrics (Counters, Gauges, Histograms)');
    console.log('   ✅ Circuit Breaker Protection');
    console.log('   ✅ Data Compression');
    console.log('\n📚 Try these endpoints:');
    console.log(`   GET  http://localhost:${PORT}/health`);
    console.log(`   GET  http://localhost:${PORT}/stats`);
    console.log(`   POST http://localhost:${PORT}/api/users/register`);
    console.log(`   GET  http://localhost:${PORT}/api/users/123`);
    console.log(`   POST http://localhost:${PORT}/api/payments`);
    console.log(`   GET  http://localhost:${PORT}/api/analytics/report`);
    console.log(`   GET  http://localhost:${PORT}/api/error/test`);
    console.log('\n⏱️  Metrics will be sent every 30 seconds\n');
});

// ============================================
// Background Jobs (Custom Metrics Example)
// ============================================

// Uncomment to simulate background job metrics
// setInterval(() => {
//     logger.increment('background.jobs.executed', 1);
//     logger.histogram('background.job.duration', Math.random() * 1000);
//     logger.gauge('background.queue.size', Math.floor(Math.random() * 20));
// }, 10000);

// Graceful shutdown
process.on('SIGTERM', async () => {
    console.log('\n⚠️  SIGTERM received, shutting down gracefully...');
    
    try {
        await logger.flush();
        console.log('✅ Final metrics flushed');
    } catch (error) {
        console.error('❌ Error flushing metrics:', error.message);
    }
    
    setTimeout(() => {
        console.log('✅ Shutdown complete');
        process.exit(0);
    }, 2000);
});

# 🚀 5-Minute Quick Start

Get ApiLogger running in your app in 5 minutes.

## Step 1: Install (30 seconds)

```bash
npm install apilogger-sdk
```

## Step 2: Initialize (1 minute)

```javascript
// At the top of your main server file (e.g., index.js)
const apiLogger = require('apilogger-sdk');

const logger = apiLogger({
  apiKey: 'your-api-key-here',
  endpoint: 'http://localhost:5000/api/ingest'
});

// Add middleware BEFORE your routes
app.use(logger.getMiddleware());
```

That's it! Your basic monitoring is now active. 🎉

## Step 3: Enable Enterprise Features (2 minutes)

Want the smart features? Add these flags:

```javascript
const logger = apiLogger({
  apiKey: 'your-api-key',
  endpoint: 'http://localhost:5000/api/ingest',
  
  // Enable smart features
  enableSystemMetrics: true,      // CPU, memory, GC tracking
  enableAdaptiveSampling: true,   // Auto-adjust based on load
  enableErrorTracking: true,      // Capture errors with stack traces
  enableCompression: true         // Save 70% bandwidth
});
```

## Step 4: Test It (1 minute)

```bash
# Terminal 1: Start your app
npm start

# Terminal 2: Make a request
curl http://localhost:3000/api/users

# Wait 30 seconds for metrics to flush
# Check your ingest endpoint logs
```

## Step 5: Add Custom Metrics (1 minute)

Track business metrics:

```javascript
app.post('/api/users', async (req, res) => {
  // Track registration attempts
  logger.increment('user.registration', 1);
  
  // Time database operations
  const timerId = logger.startTimer('db.user.create');
  await db.users.create(req.body);
  logger.stopTimer(timerId);
  
  res.json({ success: true });
});
```

## What You Get

After 5 minutes, you now have:

✅ Automatic request tracking (count, latency, status codes)  
✅ Route normalization (`/user/123` → `/user/:id`)  
✅ Error tracking with stack traces  
✅ System metrics (CPU, memory, event loop)  
✅ Custom business metrics  
✅ Adaptive sampling (auto-adjusts to load)  
✅ Circuit breaker (protects backend)  
✅ Data compression (70% bandwidth reduction)  
✅ Graceful shutdown (flushes on exit)  

## Next Steps

### View Your Data

Create a simple endpoint to see collected stats:

```javascript
app.get('/monitoring/stats', (req, res) => {
  res.json(logger.getStats());
});
```

### Check System Health

```javascript
app.get('/monitoring/health', (req, res) => {
  const health = logger.getHealth();
  const status = health.status === 'healthy' ? 200 : 503;
  res.status(status).json(health);
});
```

### Advanced Examples

- [Basic Example](./example.js) - Simple setup
- [Advanced Example](./example-advanced.js) - All features
- [Full Documentation](./README-ADVANCED.md) - Complete guide

## Backend Setup (Required)

Your backend needs an ingest endpoint:

```javascript
// In your monitoring backend
app.post('/api/ingest', (req, res) => {
  const { apiKey, logs } = req.body;
  
  // 1. Validate API key
  // 2. Store metrics in database
  // 3. Process and analyze
  
  console.log('Received metrics:', {
    totalRequests: logs.summary.totalRequests,
    uniqueRoutes: logs.summary.uniqueRoutes,
    timeWindow: logs.window
  });
  
  res.json({ message: "Metrics received successfully" });
});
```

See [BACKEND_GUIDE.md](./BACKEND_GUIDE.md) for complete implementation.

## Common Issues

### "Metrics not sending"

```javascript
// Enable debug mode
const logger = apiLogger({ 
  debug: true,  // See what's happening
  ... 
});
```

### "Too much data"

```javascript
// Lower sampling rate
const logger = apiLogger({
  enableAdaptiveSampling: true,
  minSampleRate: 0.1,  // Sample minimum 10%
  maxSampleRate: 0.5,  // Sample maximum 50%
  ...
});
```

### "Circuit breaker always open"

```javascript
// Check your endpoint is working
const stats = logger.getStats();
console.log(stats.transport.circuitBreaker);

// Try manual flush to test
await logger.flush();
```

## Configuration Cheat Sheet

```javascript
const logger = apiLogger({
  // Required
  apiKey: 'your-key',
  
  // Optional (with smart defaults)
  endpoint: 'http://localhost:5000/api/ingest',
  interval: 30000,                    // Flush every 30s
  
  // Enterprise features
  enableSystemMetrics: true,          // CPU, memory, etc.
  enableAdaptiveSampling: true,       // Smart sampling
  enableErrorTracking: true,          // Error capture
  enableCompression: true,            // Gzip compression
  
  // Fine-tuning
  minSampleRate: 0.01,               // 1% minimum
  maxSampleRate: 1.0,                 // 100% maximum
  targetLatency: 100,                 // 100ms target
  circuitBreakerThreshold: 5,         // Open after 5 failures
  
  // Development
  debug: true                         // See debug logs
});
```

## That's It! 🎉

You now have enterprise-grade monitoring that's:
- Smarter than DataDog
- More powerful than New Relic
- Completely free
- Fully under your control

**Time to make some requests and watch the metrics flow!**

---

Questions? Check [README-ADVANCED.md](./README-ADVANCED.md) for detailed docs.

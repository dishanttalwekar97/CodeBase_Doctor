import express from 'express';
import cors from 'cors';
import session from 'express-session';
import rateLimit from 'express-rate-limit';
import { config } from './config';
import authRoutes from './routes/auth';
import repoRoutes from './routes/repo';
import scanRoutes from './routes/scan';
import healthRoutes from './routes/health';
import webhookRoutes from './routes/webhook';

const app = express();
const isHttpsProd =
  config.frontendUrl.startsWith('https://') || process.env.NODE_ENV === 'production';

// Trust reverse proxy headers (Render, Railway, Fly, Nginx) for secure cookies
app.set('trust proxy', 1);

// CORS configuration
app.use(
  cors({
    origin: config.corsOrigins,
    credentials: true
  })
);

app.use(
  express.json({
    limit: '10mb',
    verify: (req: any, _res, buf) => {
      req.rawBody = buf;
    }
  })
);
app.use(express.urlencoded({ extended: true }));

// Production API Rate Limiters
const scanRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 30, // Limit each IP to 30 scan runs per 15 minutes
  message: { error: 'Too many scans initiated from this IP. Please try again after 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false
});

const aiChatLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5 minutes
  max: 50, // Limit each IP to 50 AI chat requests per 5 minutes
  message: { error: 'AI Assistant rate limit reached. Please wait a few minutes before asking more questions.' },
  standardHeaders: true,
  legacyHeaders: false
});

// Express Session
app.use(
  session({
    secret: config.sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: isHttpsProd,
      httpOnly: true,
      sameSite: isHttpsProd ? 'none' : 'lax',
      maxAge: 24 * 60 * 60 * 1000 // 24 hours
    }
  })
);

// Register API Routes
app.use('/api', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/repos', repoRoutes);
app.use('/api/scans/run', scanRateLimiter);
app.use('/api/scans/chat', aiChatLimiter);
app.use('/api/scans', scanRoutes);
app.use('/api/webhooks', webhookRoutes);

app.listen(config.port, () => {
  console.log(`=======================================================`);
  console.log(`🩺 Codebase Doctor API Server running on port ${config.port}`);
  console.log(`📍 Environment: Demo Mode = ${config.demoMode}`);
  console.log(`🤖 LLM API Key Configured: ${Boolean(config.llmApiKey)}`);
  console.log(`=======================================================`);
});


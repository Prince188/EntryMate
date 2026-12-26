const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const routes = require('./routes');
const { corsOriginCheck } = require('./config/cors');
const { requestContext } = require('./middleware/requestContext');
const { sanitizeNoSqlInjection, apiTimeoutMiddleware, brotliCompression } = require('./middleware/security');
const { notFound, errorHandler } = require('./middleware/error');

const app = express();
app.set('trust proxy', 1);
app.use(requestContext);
app.use(apiTimeoutMiddleware());
app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(cors({
  origin: corsOriginCheck,
  credentials: true,
}));
app.use(brotliCompression);
app.use(express.json({
  limit: '2mb',
  verify: (req, _res, buf) => { req.rawBody = buf; },
}));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(sanitizeNoSqlInjection);

app.get('/', (req, res) => res.json({ success: true, service: 'EntryMate API', version: 'v1', traceId: req.traceId, docs: 'See README.md — base URL /api/v1' }));
app.use('/api/v1', routes);
app.use(notFound);
app.use(errorHandler);
module.exports = app;

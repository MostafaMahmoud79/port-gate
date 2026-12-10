/* Vercel entry: the Express app is the request handler, so the API, the
   server render and the per-route meta all run in one serverless function. */
import app from '../server/index.js';

export default app;

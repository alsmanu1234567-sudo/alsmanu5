// A 6 MiB image becomes approximately 8 MiB after base64 encoding in JSON.
// Keep the larger limit restricted to the two existing authenticated card routes.
export function registerCardJsonParsers(app, express) {
  app.use('/api/ai/card', express.json({ limit: '9mb' }));
  app.use('/api/fw/groups/guard/card', express.json({ limit: '9mb' }));
}

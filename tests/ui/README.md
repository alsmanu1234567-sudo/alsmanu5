# Auto-reply editor tests

From the repository root:

```sh
npm ci --prefix tests/ui
npm test --prefix tests/ui
```

The separate test-only dependency does not change the bot's runtime dependencies. The tests run the real editor in a simulated DOM with mocked upload and save APIs; they do not send WhatsApp messages. The related server-side tests are `tests/unit/auto-reply-album-batch.test.mjs` and `tests/unit/reply-video-preview-route.test.mjs`.

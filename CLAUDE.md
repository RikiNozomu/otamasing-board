# Notes for Claude

- NestJS constructors inject with an explicit `@Inject(Token)`: vitest (esbuild) emits no decorator metadata, so implicit injection works in the build but breaks in tests.
- Everything the api serves lives under `/api` (see `API_PREFIX`); socket.io under `/socket.io`. Other paths fall back to the web app.
- UI text is Thai; horse and jockey names stay English. Colours and fonts come from the สนทนาม้าซิ่ง design system (no red except the G1 badge).
- Every screenshot taken for a PR goes in its `## Screenshots` section (skill pr-screenshots).

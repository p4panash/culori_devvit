/*
 * Starts /api/init the moment the page has parsed, before the game bundle
 * has downloaded, so the server round trip overlaps it (PLAN §9.27).
 * `api.init` takes this response once; later calls fetch as usual.
 *
 * A plain deferred script, not a module: Vite would fold a module into the
 * game bundle and it would run no earlier. Deferred scripts run in order, so
 * this runs before the game. Devvit's web view script (injected into <head>
 * as a classic script, so it has run by now) patches fetch to add the auth
 * token; without it, as in a plain browser, nothing starts early.
 */
if ('devvit' in globalThis) {
  var early = fetch('/api/init');
  // Handled when taken; this only stops an "unhandled rejection" before that.
  early.catch(function () {});
  globalThis.culoriInit = early;
}

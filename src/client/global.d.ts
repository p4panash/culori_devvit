declare module '*.css';

/** `/api/init` started by `public/early.js`, until `api.init` takes it. A global
    property needs `var`. */
// eslint-disable-next-line no-var
declare var culoriInit: Promise<Response> | undefined;

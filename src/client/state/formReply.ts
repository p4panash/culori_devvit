/**
 * The raw reply to `showForm`, read beside Devvit's own listener (PLAN
 * §9.88). `showForm` keeps a field only when its `fieldType` is one it
 * knows; a reply whose type arrives missing or spelled differently loses
 * the text, and the name sheet saw an empty name. Here the text is read
 * from `stringValue` whatever the type says, and the reply's shape (never
 * the text) can be sent to the server log.
 */

const get = (v: unknown, key: string): unknown =>
  typeof v === 'object' && v !== null ? Reflect.get(v, key) : undefined;

/** `results` of a `devvit-message` that answers a form, else undefined. */
export const formResultsOf = (data: unknown): unknown => {
  if (get(data, 'type') !== 'devvit-message') return undefined;
  const results = get(get(get(data, 'data'), 'formSubmitted'), 'results');
  return typeof results === 'object' && results !== null ? results : undefined;
};

/** A field's text from the raw results, whatever its `fieldType`. */
export const rawText = (results: unknown, name: string): string | null => {
  const v = get(get(results, name), 'stringValue');
  return typeof v === 'string' ? v : null;
};

const kind = (v: unknown): string =>
  typeof v === 'string' ? `"${v.slice(0, 24)}"` : v === undefined ? 'missing' : `${typeof v} ${String(v).slice(0, 12)}`;

/**
 * The reply's shape for the log: each field's keys, `fieldType`, and the
 * type and length of `stringValue`. No field text.
 */
export const describeResults = (results: unknown): string => {
  if (results === undefined) return 'no reply seen';
  if (typeof results !== 'object' || results === null) return `results ${typeof results}`;
  const parts = Object.keys(results).map((name) => {
    const field: unknown = Reflect.get(results, name);
    if (typeof field !== 'object' || field === null) return `${name}: ${typeof field}`;
    const sv: unknown = Reflect.get(field, 'stringValue');
    const text = typeof sv === 'string' ? `string ${sv.length}` : kind(sv);
    return `${name}: keys ${Object.keys(field).join(',')} fieldType ${kind(Reflect.get(field, 'fieldType'))} stringValue ${text}`;
  });
  return parts.length === 0 ? 'results empty' : parts.join('; ');
};

/** Keeps the last form reply until `stop`. */
export const watchFormReplies = (): { results: () => unknown; stop: () => void } => {
  let last: unknown = undefined;
  const on = (e: MessageEvent) => {
    const r = formResultsOf(e.data);
    if (r !== undefined) last = r;
  };
  try {
    addEventListener('message', on);
  } catch {
    // No window (tests): nothing to watch.
  }
  return {
    results: () => last,
    stop: () => {
      try {
        removeEventListener('message', on);
      } catch {
        // As above.
      }
    },
  };
};

/** One line in `devvit logs`; never throws. */
export const reportFormShape = (form: string, shape: string): void => {
  void fetch('/api/telemetry/form-shape', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ form, shape }),
  }).catch(() => undefined);
};

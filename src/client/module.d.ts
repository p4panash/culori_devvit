/** Lets components set CSS custom properties (`--c`) in `style`. */
import 'react';

declare module 'react' {
  interface CSSProperties {
    [key: `--${string}`]: string | number | undefined;
  }
}

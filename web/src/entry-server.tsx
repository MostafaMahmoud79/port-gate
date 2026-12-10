import React from 'react';
import { renderToString } from 'react-dom/server';
import App from './App';
import { setBoot, Boot } from './boot';

export function render(boot: Boot): string {
  setBoot(boot);
  return renderToString(<App boot={boot} />);
}

import React from 'react';
import { renderToString } from 'react-dom/server';
import App from './App';
import { Boot } from './boot';

export function render(boot: Boot): string {
  return renderToString(<App boot={boot} />);
}

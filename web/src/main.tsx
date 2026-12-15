import '@fontsource-variable/inter';
import './styles.css';
import { render } from 'preact';
import { App } from './app.tsx';
import { setupTelegram } from './lib/telegram.ts';

setupTelegram();
render(<App />, document.getElementById('app')!);

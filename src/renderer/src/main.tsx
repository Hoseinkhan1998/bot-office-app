import '@fontsource-variable/vazirmatn';
import { createRoot } from 'react-dom/client';
import { boot } from './store';
import { startOwnChrome } from './chrome';
import { startColumns } from './columns';
import { startUpdates } from './updates';
import { startWeb } from './web';
import './styles.css';
import './ui/colors.css';
import './ui/ui.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');
const app = createRoot(root);
try {
  await startUpdates();
  await boot();
  startColumns();
  await startWeb();
  await startOwnChrome();
  // the office reads who works here as it is loaded
  const { App } = await import('./App');
  app.render(<App />);
} catch (error) {
  app.render(<div className="status">{(error as Error).message}</div>);
}

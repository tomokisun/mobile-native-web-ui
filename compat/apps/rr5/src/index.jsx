import { createRoot } from 'react-dom/client';
import { Router } from 'react-router-dom';
import App from './App';
import { history } from './history';

createRoot(document.getElementById('root')).render(
  <Router history={history}>
    <App />
  </Router>,
);

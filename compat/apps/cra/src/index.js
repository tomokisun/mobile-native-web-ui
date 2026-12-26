import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import Home from './Home';
import reportWebVitals from './reportWebVitals';

const router = createBrowserRouter([
  { path: '/', element: <Home /> },
  { path: '/about', loader: () => 'about loaded', element: <p>about page</p> },
]);
const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <RouterProvider router={router} />
  </React.StrictMode>
);

// If you want to start measuring performance in your app
reportWebVitals();

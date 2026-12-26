import { ScreenRouter } from '@mnwui/adapters/react-router';
import { defineScreen } from '@mnwui/react';
import { useState } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router';

function Login() {
  const navigate = useNavigate();
  const [isIn, setIn] = useState(false);
  // The handler and the guard both go.
  if (isIn) return <Navigate to="/twice/app" replace />;
  return (
    <>
      <button onClick={() => { setIn(true); navigate('/twice/app', { replace: true }); }}>login</button>
      <button onClick={() => { navigate('/twice/app'); setTimeout(() => navigate('/twice/late'), 1000); }}>open</button>
      <button onClick={() => { navigate('/twice/app'); navigate('/twice/app'); }}>double</button>
    </>
  );
}

function App() {
  const navigate = useNavigate();
  return <><p>app</p><button onClick={() => navigate(-1)}>back</button></>;
}

export default defineScreen({
  route: '/twice/*',
  component: () => (
    <ScreenRouter>
      <Routes>
        <Route path="/twice/login" element={<Login />} />
        <Route path="/twice/app" element={<App />} />
        <Route path="/twice/late" element={<p>late</p>} />
      </Routes>
    </ScreenRouter>
  ),
});

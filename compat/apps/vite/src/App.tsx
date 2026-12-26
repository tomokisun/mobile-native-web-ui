import { useQuery } from '@tanstack/react-query';
import { Link, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { useCart } from '@/cart';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/items/:id" element={<Item />} />
    </Routes>
  );
}

function Home() {
  const count = useCart((state) => state.count);
  return (
    <div>
      <p>{`shop ${import.meta.env.VITE_SHOP}`}</p>
      <p>{`cart ${count}`}</p>
      <Link to="/items/3">item</Link>
    </div>
  );
}

function Item() {
  const { id } = useParams();
  const { data } = useQuery({ queryKey: ['item', id], queryFn: async () => `loaded ${id}` });
  const { count, add } = useCart();
  const navigate = useNavigate();
  return (
    <div>
      <p>{data}</p>
      <button className="bg-blue-600 text-white" onClick={add}>{`add ${count}`}</button>
      <button onClick={() => navigate(-1)}>back</button>
    </div>
  );
}

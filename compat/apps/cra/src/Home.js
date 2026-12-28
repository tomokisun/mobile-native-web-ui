import { Link } from 'react-router-dom';

export default function Home() {
  return (
    <div>
      <p>{`home ${process.env.REACT_APP_NAME}${process.env.REACT_APP_UNSET ?? ''}`}</p>
      <Link to="/about" className="font-bold underline">about</Link>
    </div>
  );
}

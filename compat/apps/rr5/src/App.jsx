import { Link, Redirect, Route, Switch, useHistory, useLocation, useParams } from 'react-router-dom';
import { history } from './history';

export default function App() {
  return (
    <Switch>
      <Route exact path="/"><Home /></Route>
      <Route path="/items/:id"><Item /></Route>
      <Redirect from="/old" to="/items/9" />
    </Switch>
  );
}

function Home() {
  const { search } = useLocation();
  return (
    <div>
      <p>{`home ${global.CONFIG.name}${search}`}</p>
      <Link to="/items/3">item</Link>
      <Link to="?tab=two">tab</Link>
      {/* As a saga or an API client does, outside React. */}
      <button onClick={() => window.open(`${window.location.href.split('#')[0]}#/items/5`)}>window</button>
      <button onClick={() => history.push('/old')}>old</button>
    </div>
  );
}

function Item() {
  const { goBack } = useHistory();
  return <div><p>{`item ${useParams().id}`}</p><button onClick={goBack}>back</button></div>;
}

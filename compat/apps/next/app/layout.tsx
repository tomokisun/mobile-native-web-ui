import './globals.css';
import Providers from './providers';
export default function L({ children }: any) { return <html><body><header>web only</header><Providers>{children}</Providers></body></html>; }

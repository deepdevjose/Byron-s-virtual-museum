import { createRoot } from 'react-dom/client';
import { installMotion } from './motion';
import './motion.css';
import EditorialApp from './editorial/EditorialApp';

installMotion();
createRoot(document.getElementById('museum')!).render(<EditorialApp />);

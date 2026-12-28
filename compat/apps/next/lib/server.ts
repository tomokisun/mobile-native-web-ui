import { readFileSync } from 'node:fs';

// Stands for a database client: it does not load in a browser.
export const config = readFileSync('/etc/hostname', 'utf8');

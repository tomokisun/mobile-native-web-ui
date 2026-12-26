import { copyHead, edit } from './edit.mjs';

// The router sits in a module of its own.
edit('src/router/index.tsx',
  ['import { Route, Routes, HashRouter } from "react-router-dom";', 'import { Route, Routes } from "react-router-dom";\nimport { ScreenRouter } from "@mnwui/adapters/react-router";'],
  ['<HashRouter>', '<ScreenRouter>'], ['</HashRouter>', '</ScreenRouter>']);
// Libraries that index.html loads as globals.
copyHead('/lib/', 'vex.defaultOptions', 'pdfjsLib');

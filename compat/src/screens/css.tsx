import { defineScreen } from '@mnwui/react';
import styled from 'styled-components';
import estyled from '@emotion/styled';
import m from './css.module.css';
import s from './css.module.scss';
import { box } from './box.css.ts';
const Sc = styled.p`color: rgb(10, 11, 12);`;
const Em = estyled.p`color: rgb(13, 14, 15);`;
export default defineScreen({ route: '/css', component: () => <div>
  <p id="modules" className={m.a}>x</p><p id="sass" className={`${s.a} ${s.b}`}>x</p><p id="vanilla" className={box}>x</p>
  <Sc id="styled">x</Sc><Em id="emotion">x</Em><p id="tailwind" className="text-[rgb(16,17,18)] p-4 select-text">x</p></div> });

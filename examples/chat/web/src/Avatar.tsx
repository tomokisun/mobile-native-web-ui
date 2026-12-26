const hueOf = (name: string) => [...name].reduce((sum, char) => sum + char.codePointAt(0)! * 7, 0) % 360;

export function Avatar({ name, small }: { name: string; small?: boolean }) {
  return <span className={small ? 'avatar avatar-small' : 'avatar'} style={{ background: `hsl(${hueOf(name)} 45% 48%)` }} aria-hidden>{[...name][0]}</span>;
}

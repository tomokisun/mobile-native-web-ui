import { useState } from 'react';
import { defineScreen } from '@mnwui/react';

export default defineScreen({
  route: '/lab/form',
  presentation: 'push',
  options: { title: '入力フォーム' },
  component: LabForm,
});

function LabForm() {
  const [value, setValue] = useState('');
  return (
    <form className="page form" onSubmit={(e) => e.preventDefault()}>
      {['氏名', '郵便番号', '住所', '電話番号', '会社名', '部署'].map((label) => <input key={label} aria-label={label} placeholder={label} />)}
      <div className="spacer" />
      <input aria-label="下端の入力欄" placeholder="下端の入力欄" value={value} onChange={(e) => setValue(e.target.value)} />
      <p role="status">{`入力値 ${value}`}</p>
    </form>
  );
}

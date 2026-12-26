import { defineScreen } from '@mnwui/react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useState } from 'react';
const schema = z.object({ name: z.string().min(2, 'too short') });
export default defineScreen({ route: '/form', component: () => { const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(schema), defaultValues: { name: '' } }); const [done, setDone] = useState('');
  return <form onSubmit={handleSubmit((v) => setDone(v.name))}><input aria-label="name" {...register('name')} /><p>{errors.name?.message}</p><p>done {done}</p><button>save</button></form>; } });

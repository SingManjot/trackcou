import { supabase } from './supabase'

// Placeholder until the login screens are built. The target design is in design/demo.html.
export function App() {
  return (
    <main>
      <h1>Trackcou</h1>
      <p>
        {supabase
          ? 'Supabase settings found. Login comes next.'
          : 'Copy .env.example to .env.local and add your Supabase URL and publishable key.'}
      </p>
    </main>
  )
}

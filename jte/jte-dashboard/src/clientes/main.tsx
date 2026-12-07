import React from 'react'
import ReactDOM from 'react-dom/client'
import ClientesApp from './ClientesApp.tsx'
import 'bootstrap/dist/css/bootstrap.min.css'
import './clientes.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ClientesApp />
  </React.StrictMode>,
)

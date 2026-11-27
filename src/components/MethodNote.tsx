import { useState } from 'react';
import { ChevronDown } from './Icons';

const STORAGE_KEY = 'integra-scraping-test:nota-metodologica';

function readOpen(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'closed';
  } catch {
    return true;
  }
}

function writeOpen(open: boolean) {
  try {
    localStorage.setItem(STORAGE_KEY, open ? 'open' : 'closed');
  } catch {
    /* storage unavailable: the note still works, it just forgets its state */
  }
}

/** Collapsible methodological note; open on the first visit, then remembers the choice. */
export function MethodNote() {
  const [open, setOpen] = useState(readOpen);

  return (
    <details
      className="method-note"
      open={open}
      onToggle={(e) => {
        const next = e.currentTarget.open;
        if (next !== open) {
          setOpen(next);
          writeOpen(next);
        }
      }}
    >
      <summary>
        <ChevronDown className="chevron" />
        Nota metodológica
      </summary>
      <div className="method-body">
        <p>
          Submódulo de prueba de Integra para evaluar la extracción de ofertas y empresas en la investigación del mercado laboral de BSG
          Institute.
        </p>
        <p>
          Los datos vienen de TheirStack, que reúne ofertas de portales (LinkedIn, Indeed, Computrabajo, Glassdoor, entre otros) y de sitios de
          carrera de empresas (ATS como Greenhouse o Lever). Este módulo consulta su servicio de datos; no rastrea sitios directamente.
        </p>
        <ul>
          <li>
            <b>Plataforma:</b> TheirStack guarda cada oferta con la primera fuente donde la encontró; filtrar por plataforma puede dejar fuera
            ofertas vistas antes en otro sitio.
          </li>
          <li>
            <b>Costo:</b> cada registro devuelto consume 1 crédito; el medidor lo muestra antes de ejecutar.
          </li>
          <li>
            <b>Reproducibilidad:</b> cada bloque tiene su nota «Fuente» con la solicitud exacta y el JSON crudo.
          </li>
        </ul>
      </div>
    </details>
  );
}

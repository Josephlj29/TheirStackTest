import { useState, type ReactNode } from 'react';
import type { Company, CompanyRef, Job } from '../api/theirstack';
import {
  WORKPLACE_LABEL,
  countryLabel,
  formatDate,
  platformLabel,
  relativeDays,
  salaryRange,
  seniorityLabel,
  sourceDomain,
  workplaceOf,
} from '../lib/classify';
import { EMPLOYMENT, labelOf } from '../lib/options';
import { External } from './Icons';
import { JsonView } from './JsonView';
import { Magnitude } from './ResultsTable';
import { Sheet } from './Sheet';

type Item = { kind: 'job'; job: Job } | { kind: 'company'; company: Company };

const TABS = [
  { id: 'ficha', label: 'Clasificación' },
  { id: 'json', label: 'JSON del registro' },
];

function Fact({ label, children }: { label: string; children: ReactNode }) {
  const empty = children === null || children === undefined || children === '' || children === '—';
  return (
    <div className="fact">
      <dt>{label}</dt>
      <dd className={empty ? 'empty' : undefined}>{empty ? 'Sin dato' : children}</dd>
    </div>
  );
}

function Section({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="sheet-section">
      <h3>
        <span className="num">Cuadro {n}.</span> {title}
      </h3>
      {children}
    </section>
  );
}

function Tags({ strong, soft }: { strong?: string[] | null; soft?: string[] | null }) {
  const s = strong ?? [];
  const k = (soft ?? []).filter((x) => !s.includes(x));
  if (!s.length && !k.length) return <p className="cell-sub">El servicio no detectó tecnologías ni palabras clave.</p>;
  return (
    <div className="tags">
      {s.map((t) => (
        <span className="tag strong" key={`s-${t}`}>
          {t}
        </span>
      ))}
      {k.map((t) => (
        <span className="tag" key={`k-${t}`}>
          {t}
        </span>
      ))}
    </div>
  );
}

function CompanyBlock({ c }: { c: CompanyRef }) {
  return (
    <div className="panel">
      <div className="company-line">
        {c.logo ? <img src={c.logo} alt="" /> : <span className="initial">{c.name.slice(0, 1)}</span>}
        <div>
          <strong>{c.name}</strong>
          <span>
            {[c.industry, c.employee_count_range ?? (c.employee_count ? `${c.employee_count.toLocaleString('es-PE')} empleados` : null), countryLabel(c.country_code)]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </div>
      </div>
      <Links c={c} />
    </div>
  );
}

function Links({ c, extra }: { c: CompanyRef; extra?: { href: string; label: string }[] }) {
  const links = [
    ...(extra ?? []),
    c.url ? { href: c.url, label: 'Sitio web' } : null,
    c.linkedin_url ? { href: c.linkedin_url, label: 'LinkedIn' } : null,
  ].filter((l): l is { href: string; label: string } => Boolean(l));
  if (!links.length) return null;
  return (
    <div className="links">
      {links.map((l) => (
        <a key={l.href} href={l.href} target="_blank" rel="noreferrer noopener">
          {l.label}
          <External />
        </a>
      ))}
    </div>
  );
}

function JobSheet({ job }: { job: Job }) {
  const w = workplaceOf(job);
  const offer = job.final_url ?? job.url;
  const origin = sourceDomain(job);
  const originLabel = platformLabel(origin);
  return (
    <>
      <dl className="facts">
        <Fact label="Seniority">{job.seniority ? seniorityLabel(job.seniority) : null}</Fact>
        <Fact label="Modalidad">{w ? WORKPLACE_LABEL[w] : null}</Fact>
        <Fact label="Tipo de empleo">{(job.employment_statuses ?? []).map((e) => labelOf(EMPLOYMENT, e)).join(', ')}</Fact>
        <Fact label="País">{job.country_code ? countryLabel(job.country_code) : null}</Fact>
        <Fact label="Ubicación">{job.long_location ?? job.location}</Fact>
        <Fact label="Salario anual (USD)">{salaryRange(job) ?? job.salary_string}</Fact>
        <Fact label="Publicada">{`${formatDate(job.date_posted)} (${relativeDays(job.date_posted)})`}</Fact>
        <Fact label="Descubierta">{formatDate(job.discovered_at)}</Fact>
        <Fact label="Postulación">{job.easy_apply ? 'Postulación rápida' : job.easy_apply === false ? 'Formulario externo' : null}</Fact>
        <Fact label="Plataforma de origen">{originLabel && origin && originLabel !== origin ? `${originLabel} (${origin})` : originLabel}</Fact>
        <Fact label="Normalizado como">{job.normalized_title}</Fact>
        <Fact label="Reposteada">{job.reposted ? 'Sí' : job.reposted === false ? 'No' : null}</Fact>
      </dl>

      <Section n={1} title="Tecnologías y palabras clave">
        <Tags strong={job.technology_slugs} soft={job.keyword_slugs} />
      </Section>

      {job.company_object && (
        <Section n={2} title="Empresa que publica">
          <CompanyBlock c={job.company_object} />
        </Section>
      )}

      {job.hiring_team && job.hiring_team.length > 0 && (
        <Section n={3} title="Equipo de contratación">
          <div className="panel">
            {job.hiring_team.map((h, i) => (
              <div key={i} className="cell-sub">
                <strong>{h.full_name}</strong> {h.role ? `· ${h.role}` : ''}
              </div>
            ))}
          </div>
        </Section>
      )}

      <Section n={job.hiring_team?.length ? 4 : 3} title="Descripción del aviso">
        <div className="panel">
          <div className="description">{job.description?.trim() || 'El servicio no devolvió la descripción.'}</div>
          {(offer || job.source_url) && (
            <div className="links">
              {offer && (
                <a href={offer} target="_blank" rel="noreferrer noopener">
                  Ver aviso original
                  <External />
                </a>
              )}
              {job.source_url && job.source_url !== offer && (
                <a href={job.source_url} target="_blank" rel="noreferrer noopener">
                  Fuente original{originLabel ? ` (${originLabel})` : ''}
                  <External />
                </a>
              )}
            </div>
          )}
        </div>
      </Section>
    </>
  );
}

function CompanySheet({ company: c }: { company: Company }) {
  const techs = c.technology_names?.length ? c.technology_names : c.technology_slugs;
  return (
    <>
      <dl className="facts">
        <Fact label="Industria">{c.industry}</Fact>
        <Fact label="País">{[c.city, countryLabel(c.country_code)].filter(Boolean).join(', ')}</Fact>
        <Fact label="Empleados">{c.employee_count?.toLocaleString('es-PE') ?? c.employee_count_range}</Fact>
        <Fact label="Fundada">{c.founded_year}</Fact>
        <Fact label="Ingresos anuales">{c.annual_revenue_usd_readable}</Fact>
        <Fact label="Financiamiento">{c.funding_stage?.replace(/_/g, ' ')}</Fact>
        <Fact label="Ofertas en 30 días">
          <span className="company-cell">
            <Magnitude jobs={c.num_jobs_last_30_days} />
            {c.num_jobs_last_30_days ?? 0}
          </span>
        </Fact>
        <Fact label="Ofertas que coinciden">{c.num_jobs_found}</Fact>
        <Fact label="Tipo">{c.is_recruiting_agency ? 'Agencia de reclutamiento' : c.is_recruiting_agency === false ? 'Empleador directo' : null}</Fact>
      </dl>

      <Section n={1} title="Tecnologías que menciona">
        <Tags strong={techs} soft={c.company_keywords} />
      </Section>

      {c.jobs_found && c.jobs_found.length > 0 && (
        <Section n={2} title={`Ofertas que coinciden con la búsqueda (${c.jobs_found.length})`}>
          <div className="panel">
            {c.jobs_found.slice(0, 12).map((j) => (
              <div key={j.id} style={{ padding: '6px 0', borderBottom: '1px solid var(--p9)' }}>
                <div className="cell-title">{j.job_title}</div>
                <div className="cell-sub">
                  {[j.short_location ?? j.location, relativeDays(j.date_posted), j.seniority ? seniorityLabel(j.seniority) : null]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </div>
            ))}
          </div>
        </Section>
      )}

      <Section n={c.jobs_found?.length ? 3 : 2} title="Descripción">
        <div className="panel">
          <div className="description">{c.long_description?.trim() || c.seo_description || 'El servicio no devolvió una descripción.'}</div>
          <Links c={c} />
        </div>
      </Section>
    </>
  );
}

export function DetailSheet({ item, onClose }: { item: Item; onClose: () => void }) {
  const [tab, setTab] = useState('ficha');
  const isJob = item.kind === 'job';
  const title = isJob ? item.job.job_title : item.company.name;
  const subtitle = isJob
    ? [item.job.company, item.job.short_location ?? item.job.location].filter(Boolean).join(' · ')
    : [item.company.domain, item.company.industry].filter(Boolean).join(' · ');
  const record = isJob ? item.job : item.company;
  const id = isJob ? item.job.id : item.company.id ?? item.company.name;

  return (
    <Sheet title={title} subtitle={subtitle} tabs={TABS} activeTab={tab} onTab={setTab} onClose={onClose}>
      {tab === 'ficha' ? (
        isJob ? <JobSheet job={item.job} /> : <CompanySheet company={item.company} />
      ) : (
        <JsonView value={record} filename={`${isJob ? 'oferta' : 'empresa'}-${id}.json`} label="JSON del registro" />
      )}
    </Sheet>
  );
}

export type { Item as DetailItem };

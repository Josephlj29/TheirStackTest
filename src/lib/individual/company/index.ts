import type { LookupProviderId } from '../lookup';
import { crustdataCompany } from './crustdata';
import { enrichlayerCompany } from './enrichlayer';
import { lushaCompany } from './lusha';
import { peopledatalabsCompany } from './peopledatalabs';
import { theirstackCompany } from './theirstack';
import type { CompanyAdapter } from './types';

/** In the order of the screen. */
export const COMPANY_ADAPTERS: CompanyAdapter[] = [enrichlayerCompany, crustdataCompany, theirstackCompany, peopledatalabsCompany, lushaCompany];

export const companyAdapterOf = (id: LookupProviderId): CompanyAdapter => COMPANY_ADAPTERS.find((a) => a.id === id)!;

// Stand-in for the network in the simulated mode. It answers with what a scenario says, after a
// short delay, in the same shape the real call layer reads (status, body, duration, headers), so
// everything downstream (errors, classification, tables, JSON, "Fuente") runs unchanged.

import type { MockScenario } from './scenarios';

export interface MockHttpResult {
  status: number;
  ok: boolean;
  body: unknown;
  /** Simulated duration in milliseconds. */
  ms: number;
  headers: Headers;
}

/** A call usually takes a few hundred milliseconds; the simulation does too, so the loading state is visible. */
function simulatedDuration(): number {
  return 300 + Math.round(Math.random() * 300);
}

export async function runMock(scenario: MockScenario): Promise<MockHttpResult> {
  const ms = simulatedDuration();
  await new Promise((resolve) => setTimeout(resolve, ms));
  return {
    status: scenario.status,
    ok: scenario.status >= 200 && scenario.status < 300,
    body: JSON.parse(JSON.stringify(scenario.body ?? null)),
    ms,
    // Nothing is charged while simulating. Both providers' cost headers are present with 0.
    headers: new Headers({ 'Content-Type': 'application/json', 'X-Credits-Charged': '0', 'X-Credits-Used': '0' }),
  };
}

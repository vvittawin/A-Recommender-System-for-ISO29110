// UI tests: the real App component with the API answered from fixtures.json (responses of the backend services
// computed on ontology/ISO29110V2_rev09.ttl and kb/inferred.nt; see fixtures._note).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import fixtures from './fixtures.json';

const calls = [];
vi.mock('../api', () => ({
  API_BASE_URL: 'test',
  api: {
    options: () => Promise.resolve(fixtures.options),
    search: (params) => { calls.push(['search', params]); return Promise.resolve(fixtures.search); },
    projects: () => Promise.resolve(fixtures.projects),
    assessment: (id) => { calls.push(['assessment', id]); return Promise.resolve(fixtures.assessments[id]); },
    reasoningReport: () => Promise.resolve(fixtures.reasoningReport),
  },
}));
import App from '../App';

beforeEach(() => { calls.length = 0; });
afterEach(cleanup);

describe('knowledge search by parameters', () => {
  it('offers the parameter values read from the ontology and no example questions', async () => {
    render(<App />);
    const role = await screen.findByLabelText('Role');
    expect(within(role).getAllByRole('option')).toHaveLength(1 + 7);
    expect(within(screen.getByLabelText('Activity')).getAllByRole('option')).toHaveLength(1 + 10);
    expect(within(screen.getByLabelText('Process')).getAllByRole('option')).toHaveLength(1 + 2);
    expect(within(screen.getByLabelText('Base Practice')).getAllByRole('option')).toHaveLength(1 + 50);
    expect(within(screen.getByLabelText('Process outcome')).getAllByRole('option')).toHaveLength(1 + 28);
    expect(within(screen.getByLabelText('Work product')).getAllByRole('option')).toHaveLength(1 + 23);
    expect(within(screen.getByLabelText('Work product state')).getAllByRole('option')).toHaveLength(1 + 24);
    expect(screen.queryByText('Example questions')).toBeNull();
    expect(screen.queryByRole('tab', { name: /T1/ })).toBeNull();
  });

  it('groups the parameters by query group: task (G1), work product (G2), Base Practice (G3), topic', async () => {
    render(<App />);
    await screen.findByLabelText('Role');
    const labels = (name) => within(screen.getByRole('group', { name })).getAllByRole('combobox', { hidden: true })
      .map((el) => el.id);
    expect(labels('Search by task (G1)')).toEqual(['p-role', 'p-activity']);
    expect(labels('Search by work product (G2)')).toEqual(['p-workProduct', 'p-state']);
    expect(labels('Search by Base Practice (G3)')).toEqual(['p-process', 'p-basePractice', 'p-outcome']);
    expect(within(screen.getByRole('group', { name: 'Topic (all groups)' })).getByLabelText('Topic: contains all of')).toBeTruthy();
  });

  it('limits Base Practices and outcomes to the chosen process', async () => {
    render(<App />);
    fireEvent.change(await screen.findByLabelText('Process'), { target: { value: 'SI' } });
    expect(within(screen.getByLabelText('Base Practice')).getAllByRole('option')).toHaveLength(1 + 23);
    expect(within(screen.getByLabelText('Process outcome')).getAllByRole('option')).toHaveLength(1 + 13);
  });

  it('sends only parameters and shows the results of every matched query together', async () => {
    render(<App />);
    fireEvent.change(await screen.findByLabelText('Role'), { target: { value: 'Technical leader' } });
    fireEvent.change(screen.getByLabelText('Work product'), { target: { value: 'Project Plan' } });
    fireEvent.change(screen.getByLabelText('Topic: contains all of'), { target: { value: 'verify' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await screen.findByText('3 queries matched the selected parameters; 9 rows in total.');
    expect(calls[0]).toEqual(['search', { role: 'Technical leader', activity: '', process: '', basePractice: '', outcome: '',
      workProduct: 'Project Plan', state: '', kwAll: ['verify'], kwAny: [] }]);
    expect(screen.getByRole('heading', { name: 'G1 Tasks (5 rows)' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'G2 Tasks and Base Practices that output the work product (3 rows)' })).toBeTruthy();
    const g3 = screen.getByRole('heading', { name: 'G3 Base Practices, process outcomes and work products (1 row)' }).parentElement;
    expect(within(g3).getByText('PM.BP13')).toBeTruthy();
    expect(within(g3).getByText('PM c)')).toBeTruthy();
    expect(screen.queryByText('SPARQL query')).toBeNull();
  });
});

const processScores = () => {
  const table = screen.getByRole('heading', { name: 'Process' }).nextElementSibling;
  return within(table).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell').map((c) => c.textContent));
};

describe('assessment results and recommendations', () => {
  const open = async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: 'Assessment results and recommendations' }));
    return screen.findByRole('complementary', { name: 'Companies' });
  };

  it('lists the companies of the fixture in the side bar and loads the first project', async () => {
    const side = await open();
    expect(within(side).getAllByRole('button')).toHaveLength(3);
    await screen.findByText('Recommendations (1 work product)');
    expect(calls).toContainEqual(['assessment', 'PJ.01']);
    expect(within(screen.getByLabelText('Project')).getAllByRole('option')).toHaveLength(1);
    expect(processScores()).toEqual([['PM', '0.40', '0.63'], ['SI', '0.02', '0.70']]);
  });

  it('marks mock data and shows the work products not delivered', async () => {
    const side = await open();
    await screen.findByText('Recommendations (1 work product)');
    fireEvent.click(within(side).getByText('Mock Company B (start-up, mock data)'));
    await screen.findByText('Recommendations (3 work products)');
    expect(screen.getByText(/It is not data of a real company/)).toBeTruthy();
    expect(screen.getByText('WP.08 Product Operation Guide; WP.18 Software User Documentation')).toBeTruthy();
    expect(processScores()).toEqual([['PM', '0.56', '0.62'], ['SI', '0.52', '0.55']]);
  });

  it('shows for WP.02 of the first fixture project the 7 tasks inferred by the reasoner and the reason', async () => {
    await open();
    await screen.findByText('Recommendations (1 work product)');
    fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));
    const rec = screen.getByRole('heading', { name: /WP\.02 Agreement/ }).closest('details');
    const tasks = within(rec).getAllByRole('table')[0];
    expect(within(tasks).getAllByRole('row')).toHaveLength(1 + 7);
    expect(within(rec).getByText(/0%, Not achieved/)).toBeTruthy();
    expect(within(tasks).getAllByText('Uses WP.02 as input')).toHaveLength(7);
    expect(within(rec).queryByText('Recommended role')).toBeNull();
  });

  it('shows the process outcomes linked to WP.02 of the first fixture project (RecommendOutcomeRule)', async () => {
    await open();
    await screen.findByText('Recommendations (1 work product)');
    fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));
    const rec = screen.getByRole('heading', { name: /WP\.02 Agreement/ }).closest('details');
    const outcomes = within(rec).getByRole('columnheader', { name: 'Process outcome' }).closest('table');
    const rows = within(outcomes).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell').map((c) => c.textContent));
    expect(rows.map((r) => [r[0], r[2]])).toEqual([['PM a)', 'PM.BP1'], ['PM b)', 'PM.BP3, PM.BP4, PM.BP5, PM.BP6, PM.BP7, PM.BP8']]);
  });

  it('shows the assessment coverage and both scores of each work product (two score modes)', async () => {
    await open();
    await screen.findByText('Recommendations (1 work product)');
    const cov = screen.getByLabelText('Assessment coverage');
    expect(within(cov).getByText('Assessed 2 of 23 work products (9 %)')).toBeTruthy();
    expect(within(cov).getByText(/Not assessed yet \(21; 0 in the overall score\): WP\.01 Acceptance Record; WP\.03 Change Request/)).toBeTruthy();
    expect(screen.getByText('Overall score', { selector: 'dt' })).toBeTruthy();
    expect(screen.getByText('Assessed-only score', { selector: 'dt' })).toBeTruthy();
    const wp = screen.getByRole('heading', { name: 'Work products' }).nextElementSibling.nextElementSibling;
    const row = (id) => within(wp).getAllByRole('row').map((r) => [...r.querySelectorAll('td')].map((c) => c.textContent)).find((c) => c[0] === id);
    expect(row('WP.02').slice(2, 3).concat(row('WP.02').slice(-2))).toEqual(['Assessed', '0.56', '0.56']);
    expect(row('WP.01').slice(2, 3).concat(row('WP.01').slice(-2))).toEqual(['Not assessed yet', '0.00', '']);
  });

  it('lists Not applicable work products in the coverage and copes with a backend without coverage', async () => {
    const side = await open();
    await screen.findByText('Recommendations (1 work product)');
    fireEvent.click(within(side).getByText('Mock Company B (start-up, mock data)'));
    await screen.findByText('Recommendations (3 work products)');
    expect(within(screen.getByLabelText('Assessment coverage'))
      .getByText(/Not applicable .*left out of both scores.*: WP\.08 Product Operation Guide; WP\.18 Software User Documentation/)).toBeTruthy();
    // D8 (17 Nov): a Not applicable work product has no overall score
    const wp = screen.getByRole('heading', { name: 'Work products' }).nextElementSibling.nextElementSibling;
    const wp08 = within(wp).getAllByRole('row').map((r) => [...r.querySelectorAll('td')].map((c) => c.textContent)).find((c) => c[0] === 'WP.08');
    expect([wp08[2], ...wp08.slice(-2)]).toEqual(['Not applicable', '', '']);
    fireEvent.click(within(side).getByText('Mock Company C (established VSE, mock data)'));
    await waitFor(() => expect(processScores()).toEqual([['PM', '0.96', ''], ['SI', '0.88', '']]));
    expect(screen.queryByLabelText('Assessment coverage')).toBeNull();
  });

  it('separates gaps rated Not achieved and Partially achieved', async () => {
    const side = await open();
    await screen.findByText('Recommendations (1 work product)');
    fireEvent.click(within(side).getByText('Mock Company B (start-up, mock data)'));
    await screen.findByText('Recommendations (3 work products)');
    expect(screen.getByText('Characteristics not achieved (18)')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Show gaps rated'), { target: { value: 'Partially_achieved' } });
    expect(screen.getByText('Characteristics partially achieved (63)')).toBeTruthy();
    expect(screen.getByText('Recommendations (11 work products)')).toBeTruthy();
    const sections = () => [...document.querySelectorAll('details.gaps, details.rec')];
    expect(sections()).toHaveLength(1 + 11);
    expect(sections().filter((d) => d.open)).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));
    expect(sections().filter((d) => d.open)).toHaveLength(1 + 11);
    fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }));
    expect(sections().filter((d) => d.open)).toHaveLength(0);
    fireEvent.change(screen.getByLabelText('Show gaps rated'), { target: { value: '' } });
    expect(screen.getByText('Recommendations (12 work products)')).toBeTruthy();
  });
});
